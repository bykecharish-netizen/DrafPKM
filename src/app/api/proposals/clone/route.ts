import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { cloneProposalSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import { NO_CACHE_HEADERS, PROPOSAL_DETAIL_INCLUDE } from '@/lib/rbac/proposalHelpers';
import { buildApplicantSnapshot } from '@/services/profileService';
import { createSanitizedProposalFile, generateDraftCoverPdf } from '@/services/documentService';
import { saveProposalFile } from '@/lib/security/storage';
import { logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';

/**
 * POST /api/proposals/clone
 * Menyalin metadata non-status (jenisKegiatan, skema, kelompokKeilmuan, lokasiMitra,
 * ringkasanDasar, dan susunan anggota tim) dari proposal MILIK SENDIRI ke draf baru di server.
 * - Anti-IDOR: wajib `where: { id: sourceProposalId, pemohonId: user.id }`.
 * - Reset penuh seluruh atribut alur SOP (status DRAFT, nomor null, izin prinsip false, 0 review).
 * - Snapshot identitas pengusul diambil segar dari database server (ASVS V2).
 */
export async function POST(request: NextRequest) {
  const authResult = await requireRole(request, [Role.PEMOHON], 'CLONE_PROPOSAL_DRAFT');
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, clientIp } = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = cloneProposalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'ID proposal sumber tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    // Anti-IDOR ketat: hanya boleh menyalin proposal milik pengguna sendiri
    const source = await prisma.proposal.findFirst({
      where: {
        id: parsed.data.sourceProposalId,
        pemohonId: user.id,
      },
      include: {
        members: {
          select: {
            userId: true,
            peranTim: true,
            user: {
              select: { isActive: true },
            },
          },
        },
      },
    });

    if (!source) {
      await logAuditEvent({
        actorId: user.id,
        activeRole: Role.PEMOHON,
        action: 'CLONE_PROPOSAL_IDOR_OR_MISSING',
        targetType: 'PROPOSAL',
        targetId: parsed.data.sourceProposalId,
        ipAddress: clientIp,
      });

      return NextResponse.json(
        { error: 'Proposal sumber tidak ditemukan atau bukan milik akun Anda.' },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    const snapshot = await buildApplicantSnapshot(user.id, source.kelompokKeilmuan);
    const clonedJudul = source.judul.startsWith('[Salinan] ')
      ? source.judul.slice(0, 500)
      : `[Salinan] ${source.judul}`.slice(0, 500);

    const validMembers = source.members.filter(
      (m) => m.userId !== user.id && m.user?.isActive === true
    );

    const draftPdfBuffer = await generateDraftCoverPdf({
      judul: clonedJudul,
      jenisKegiatan: source.jenisKegiatan,
      skema: source.skema,
      applicantName: snapshot.snapshotNama,
      applicantNip: snapshot.snapshotNip,
      prodi: snapshot.snapshotProdi,
      lokasiMitra: source.lokasiMitra,
      ringkasanDasar: source.ringkasanDasar,
    });
    const savedDraft = await saveProposalFile(
      draftPdfBuffer,
      'draft-salinan.pdf',
      'proposals',
      'application/pdf'
    );
    const savedSanitized = await createSanitizedProposalFile(
      draftPdfBuffer,
      'draft-salinan.pdf'
    );

    const cloned = await prisma.proposal.create({
      data: {
        judul: clonedJudul,
        jenisKegiatan: source.jenisKegiatan,
        skema: source.skema,
        tahunAnggaran: new Date().getFullYear(),
        fase: ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI,
        status: ProposalStatus.DRAFT,
        pemohonId: user.id,
        prodi: snapshot.snapshotProdi,
        kelompokKeilmuan: snapshot.snapshotKelompokKeilmuan,
        lokasiMitra: source.lokasiMitra,
        ringkasanDasar: source.ringkasanDasar,
        clonedFromProposalId: source.id,
        fileUrl: savedDraft.fileUrl,
        sanitizedFileUrl: savedSanitized.fileUrl,
        izinPrinsipAtasan: false,
        izinPrinsipNomor: null,
        nomorProposal: null,
        nomorNotaDinas: null,
        nomorDokumenAdministrasi: null,
        skorRataRata: null,
        ...snapshot,
        members:
          validMembers.length > 0
            ? {
                create: validMembers.map((m) => ({
                  userId: m.userId,
                  peranTim: m.peranTim,
                })),
              }
            : undefined,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole: Role.PEMOHON,
      action: 'SOP_PROPOSAL_CLONED',
      targetType: 'PROPOSAL',
      targetId: cloned.id,
      fromStatus: source.id,
      toStatus: ProposalStatus.DRAFT,
      metadata: {
        sourceProposalId: source.id,
        copiedMembersCount: validMembers.length,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message:
          'Metadata dan susunan tim berhasil disalin menjadi draf baru di server. Konfirmasi izin prinsip dan unggah naskah final sebelum diajukan.',
        data: sanitizeProposalDto(cloned, Role.PEMOHON, user.id),
      },
      { status: 201, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    console.error(
      '[PROPOSAL_CLONE_ERROR]',
      sanitizeLogInput(err instanceof Error ? err.message : 'Unknown clone error')
    );
    return NextResponse.json(
      { error: 'Gagal menyalin metadata proposal menjadi draf baru.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
