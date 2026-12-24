import { NextRequest, NextResponse } from 'next/server';
import {
  JenisKegiatan,
  ProposalPhase,
  ProposalStatus,
  Role,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireAuth, requireRole } from '@/lib/rbac/requireRole';
import { getProposalScopeFilter } from '@/lib/rbac/scopeFilter';
import {
  createProposalSchema,
  sanitizeProposalDto,
  sanitizeProposalListDto,
} from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
} from '@/lib/rbac/proposalHelpers';
import { saveProposalFile, FileValidationError } from '@/lib/security/storage';
import { createSanitizedProposalFile, generateDraftCoverPdf } from '@/services/documentService';
import { buildApplicantSnapshot } from '@/services/profileService';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';

function categorizeProposalForRole(status: ProposalStatus, activeRole: Role): 'PENDING' | 'IN_PROGRESS' | 'DONE' {
  if (status === ProposalStatus.DIARSIPKAN || status === ProposalStatus.DITOLAK) {
    return 'DONE';
  }

  const pendingByRole: Record<Role, Set<ProposalStatus>> = {
    [Role.PEMOHON]: new Set<ProposalStatus>([
      ProposalStatus.DRAFT,
      ProposalStatus.DIKEMBALIKAN_KAPRODI,
      ProposalStatus.DIKEMBALIKAN_KELENGKAPAN,
      ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK,
      ProposalStatus.REVISI_HASIL_REVIU,
      ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
      ProposalStatus.DALAM_PELAKSANAAN,
    ]),
    [Role.KAPRODI]: new Set<ProposalStatus>([ProposalStatus.MENUNGGU_VALIDASI_KAPRODI]),
    [Role.STAF_DATA_PPM]: new Set<ProposalStatus>([
      ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN,
      ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
    ]),
    [Role.SEKRETARIS_PPM]: new Set<ProposalStatus>([
      ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK,
      ProposalStatus.MENUNGGU_KOORDINASI_HASIL_REVIU,
    ]),
    [Role.KAPUS_PPM]: new Set<ProposalStatus>([
      ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER,
      ProposalStatus.MENUNGGU_TTE_NOTA_DINAS,
      ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
    ]),
    [Role.ADMIN_UMUM_PPM]: new Set<ProposalStatus>([
      ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS,
      ProposalStatus.DIKEMBALIKAN_NOTA_DINAS,
      ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN,
      ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
    ]),
    [Role.REVIEWER]: new Set<ProposalStatus>([
      ProposalStatus.DALAM_PROSES_REVIU,
      ProposalStatus.MENUNGGU_VERIFIKASI_REVISI,
    ]),
    [Role.DIREKTUR]: new Set<ProposalStatus>([
      ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
      ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
    ]),
  };

  if (pendingByRole[activeRole]?.has(status)) {
    return 'PENDING';
  }

  return activeRole === Role.KAPRODI || activeRole === Role.REVIEWER ? 'DONE' : 'IN_PROGRESS';
}

/**
 * GET /api/proposals
 * Mengembalikan daftar proposal yang disaring secara ketat di server berdasarkan activeRole.
 */
export async function GET(request: NextRequest) {
  const authResult = await requireAuth(request, 'LIST_PROPOSALS');
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole } = authResult;
  const { searchParams } = new URL(request.url);
  const jenisParam = searchParams.get('jenisKegiatan');
  const statusParam = searchParams.get('status');

  const extraWhere: Record<string, unknown> = {};
  if (
    jenisParam &&
    Object.values(JenisKegiatan).includes(jenisParam as JenisKegiatan)
  ) {
    extraWhere.jenisKegiatan = jenisParam as JenisKegiatan;
  }
  if (
    statusParam &&
    Object.values(ProposalStatus).includes(statusParam as ProposalStatus)
  ) {
    extraWhere.status = statusParam as ProposalStatus;
  }

  const whereClause = getProposalScopeFilter(session, extraWhere);

  const proposals = await prisma.proposal.findMany({
    where: whereClause,
    include: PROPOSAL_DETAIL_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });

  let countPending = 0;
  let countInProgress = 0;
  let countDone = 0;

  const categories = proposals.map((prop) => {
    const category = categorizeProposalForRole(prop.status, activeRole);
    if (category === 'PENDING') countPending++;
    else if (category === 'IN_PROGRESS') countInProgress++;
    else countDone++;
    return category;
  });

  const sanitized = sanitizeProposalListDto(proposals, activeRole, user.id);
  const data = sanitized.map((item, idx) => ({
    ...item,
    category: categories[idx],
  }));

  return NextResponse.json(
    {
      success: true,
      metrics: {
        countPending,
        countInProgress,
        countDone,
        total: data.length,
      },
      data,
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}

/**
 * POST /api/proposals
 * Pengajuan proposal baru oleh PEMOHON (wajib multipart/form-data PDF & izin prinsip atasan).
 */
export async function POST(request: NextRequest) {
  const authResult = await requireRole(request, [Role.PEMOHON], 'CREATE_PROPOSAL');
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, clientIp } = authResult;
  const contentType = (request.headers.get('content-type') || '').toLowerCase();

  if (!contentType.includes('multipart/form-data')) {
    return NextResponse.json(
      {
        error:
          'Pengajuan proposal wajib menggunakan multipart/form-data dengan unggahan berkas PDF resmi.',
      },
      { status: 415, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const isDraftFlag = String(formData.get('isDraft')) === 'true';
    if (!file && !isDraftFlag) {
      return NextResponse.json(
        { error: 'Berkas draft proposal PDF wajib diunggah sebelum diajukan ke Kaprodi.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    let parsedAnggota: unknown = [];
    const rawAnggota = formData.get('anggota');
    if (typeof rawAnggota === 'string' && rawAnggota.trim()) {
      try {
        parsedAnggota = JSON.parse(rawAnggota);
      } catch {
        return NextResponse.json(
          { error: 'Format JSON daftar anggota tim tidak valid' },
          { status: 400, headers: NO_CACHE_HEADERS }
        );
      }
    }

    // ASVS 5.0 V2 (Anti-Tampering): ownerId, pemohonId, nip, namaLengkap, prodi, jabatan
    // dari body client sengaja TIDAK diteruskan ke skema maupun penyimpanan.
    const payloadCandidate = {
      judul: String(formData.get('judul') ?? ''),
      jenisKegiatan: String(formData.get('jenisKegiatan') ?? ''),
      skema: formData.get('skema') ? String(formData.get('skema')) : undefined,
      kelompokKeilmuan: formData.get('kelompokKeilmuan')
        ? String(formData.get('kelompokKeilmuan'))
        : undefined,
      lokasiMitra: formData.get('lokasiMitra')
        ? String(formData.get('lokasiMitra'))
        : undefined,
      ringkasanDasar: formData.get('ringkasanDasar')
        ? String(formData.get('ringkasanDasar'))
        : undefined,
      clonedFromProposalId: formData.get('clonedFromProposalId')
        ? String(formData.get('clonedFromProposalId'))
        : undefined,
      izinPrinsipAtasan: String(formData.get('izinPrinsipAtasan')) === 'true',
      izinPrinsipNomor: formData.get('izinPrinsipNomor')
        ? String(formData.get('izinPrinsipNomor'))
        : undefined,
      isDraft: isDraftFlag,
      anggota: parsedAnggota,
    };

    const parsed = createProposalSchema.safeParse(payloadCandidate);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Data pengajuan proposal tidak valid',
        },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const cleanJudul = sanitizePlainText(parsed.data.judul);
    const cleanSkema = parsed.data.skema ? sanitizePlainText(parsed.data.skema) : null;
    const cleanKelompok = parsed.data.kelompokKeilmuan
      ? sanitizePlainText(parsed.data.kelompokKeilmuan)
      : user.kelompokKeilmuan ?? null;
    const cleanLokasi = parsed.data.lokasiMitra
      ? sanitizePlainText(parsed.data.lokasiMitra)
      : null;
    const cleanRingkasan = parsed.data.ringkasanDasar
      ? sanitizePlainText(parsed.data.ringkasanDasar)
      : null;
    const cleanIzinNomor = parsed.data.izinPrinsipNomor
      ? sanitizePlainText(parsed.data.izinPrinsipNomor)
      : null;

    if (cleanJudul.length < 5) {
      return NextResponse.json(
        { error: 'Judul proposal minimal 5 karakter setelah sanitasi' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    // Validasi kepemilikan jika menyertakan referensi clonedFromProposalId (Anti-IDOR)
    let verifiedClonedFromId: string | null = null;
    if (parsed.data.clonedFromProposalId) {
      const ownedSource = await prisma.proposal.findFirst({
        where: { id: parsed.data.clonedFromProposalId, pemohonId: user.id },
        select: { id: true },
      });
      if (!ownedSource) {
        return NextResponse.json(
          { error: 'Proposal sumber salinan tidak ditemukan atau bukan milik Anda.' },
          { status: 403, headers: NO_CACHE_HEADERS }
        );
      }
      verifiedClonedFromId = ownedSource.id;
    }

    // Snapshot identitas pengusul diambil 100% dari database server (User + MasterPegawai)
    const snapshot = await buildApplicantSnapshot(user.id, cleanKelompok);

    // Validasi & simpan berkas PDF asli (atau cover draf sementara jika Simpan Draf tanpa PDF)
    const fileBuffer = file
      ? Buffer.from(await file.arrayBuffer())
      : await generateDraftCoverPdf({
          judul: cleanJudul,
          jenisKegiatan: parsed.data.jenisKegiatan,
          skema: cleanSkema,
          applicantName: snapshot.snapshotNama,
          applicantNip: snapshot.snapshotNip,
          prodi: snapshot.snapshotProdi,
          lokasiMitra: cleanLokasi,
          ringkasanDasar: cleanRingkasan,
        });
    const savedOriginal = await saveProposalFile(
      fileBuffer,
      file ? file.name : 'draft-proposal.pdf',
      'proposals',
      file ? file.type : 'application/pdf'
    );
    const savedSanitized = await createSanitizedProposalFile(
      fileBuffer,
      file ? file.name : 'draft-proposal.pdf'
    );

    // Saring anggota agar tidak menduplikasi pemohon sendiri & pastikan unik + aktif di DB
    const dedupMembers = Array.from(
      new Map(
        parsed.data.anggota
          .filter((m) => m.userId !== user.id)
          .map((m) => [m.userId, m])
      ).values()
    );
    const uniqueMemberIds = dedupMembers.map((m) => m.userId);
    if (uniqueMemberIds.length > 0) {
      const foundUsers = await prisma.user.findMany({
        where: { id: { in: uniqueMemberIds }, isActive: true },
        select: { id: true },
      });
      if (foundUsers.length !== uniqueMemberIds.length) {
        return NextResponse.json(
          { error: 'Salah satu anggota tim yang dipilih tidak terdaftar atau tidak aktif' },
          { status: 400, headers: NO_CACHE_HEADERS }
        );
      }
    }

    const initialStatus = parsed.data.isDraft
      ? ProposalStatus.DRAFT
      : ProposalStatus.MENUNGGU_VALIDASI_KAPRODI;

    const created = await prisma.proposal.create({
      data: {
        judul: cleanJudul,
        jenisKegiatan: parsed.data.jenisKegiatan,
        skema: cleanSkema,
        tahunAnggaran: new Date().getFullYear(),
        fase: ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI,
        status: initialStatus,
        pemohonId: user.id,
        prodi: snapshot.snapshotProdi,
        kelompokKeilmuan: snapshot.snapshotKelompokKeilmuan,
        lokasiMitra: cleanLokasi,
        ringkasanDasar: cleanRingkasan,
        clonedFromProposalId: verifiedClonedFromId,
        fileUrl: savedOriginal.fileUrl,
        sanitizedFileUrl: savedSanitized.fileUrl,
        izinPrinsipAtasan: Boolean(parsed.data.izinPrinsipAtasan),
        izinPrinsipNomor: cleanIzinNomor,
        ...snapshot,
        members:
          dedupMembers.length > 0
            ? {
                create: dedupMembers.map((m) => ({
                  userId: m.userId,
                  peranTim: sanitizePlainText(m.peranTim),
                })),
              }
            : undefined,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole: Role.PEMOHON,
      action: 'SOP_PENCATATAN_PROPOSAL',
      targetType: 'PROPOSAL',
      targetId: created.id,
      fromStatus: null,
      toStatus: initialStatus,
      metadata: {
        jenisKegiatan: created.jenisKegiatan,
        prodi: created.prodi,
        izinPrinsipAtasan: created.izinPrinsipAtasan,
        clonedFromProposalId: verifiedClonedFromId,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: parsed.data.isDraft
          ? 'Draft proposal berhasil disimpan ke basis data server.'
          : 'Proposal berhasil diajukan untuk validasi RIP/RIPKM oleh Kaprodi.',
        data: sanitizeProposalDto(created, Role.PEMOHON, user.id),
      },
      { status: 201, headers: NO_CACHE_HEADERS }
    );
  } catch (error: unknown) {
    if (error instanceof FileValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode, headers: NO_CACHE_HEADERS }
      );
    }

    console.error(
      '[PROPOSAL_CREATE_ERROR]',
      sanitizeLogInput(error instanceof Error ? error.message : 'Unknown error')
    );
    return NextResponse.json(
      { error: 'Gagal memproses pengajuan proposal' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
