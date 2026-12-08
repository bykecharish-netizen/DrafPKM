import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, RevisionVerificationStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireAuth, requireRole } from '@/lib/rbac/requireRole';
import { sanitizeProposalDto, updateProposalSchema } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  addDays,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { saveProposalFile, FileValidationError } from '@/lib/security/storage';
import { createSanitizedProposalFile } from '@/services/documentService';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

const PEMOHON_EDITABLE_STATUSES = new Set<ProposalStatus>([
  ProposalStatus.DRAFT,
  ProposalStatus.DIKEMBALIKAN_KAPRODI,
  ProposalStatus.DIKEMBALIKAN_KELENGKAPAN,
  ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK,
  ProposalStatus.REVISI_HASIL_REVIU,
  ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
]);

/**
 * GET /api/proposals/[id]
 * Mengambil detail satu proposal menggunakan filter scope server-side (Anti-IDOR).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireAuth(request, `GET_PROPOSAL_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'GET_PROPOSAL_DETAIL', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  return NextResponse.json(
    {
      success: true,
      data: sanitizeProposalDto(scoped.proposal, activeRole, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}

/**
 * PATCH /api/proposals/[id]
 * Pembaruan atau pengajuan ulang proposal oleh PEMOHON saat DRAFT atau berstatus revisi/dikembalikan.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.PEMOHON], `UPDATE_PROPOSAL_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'UPDATE_PROPOSAL', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  // Wajib validasi kepemilikan eksplisit (hanya Pemohon/Ketua pemilik proposal)
  if (proposal.pemohonId !== user.id) {
    await logAuditEvent({
      actorId: user.id,
      activeRole: Role.PEMOHON,
      action: 'OWNERSHIP_VIOLATION_BLOCKED',
      targetType: 'PROPOSAL',
      targetId: proposal.id,
      metadata: { reason: 'NOT_PROPOSAL_OWNER' },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: 'Akses ditolak: Hanya Pemohon utama yang berhak mengubah atau mengirim ulang proposal ini.' },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  if (!PEMOHON_EDITABLE_STATUSES.has(proposal.status)) {
    await logAuditEvent({
      actorId: user.id,
      activeRole: Role.PEMOHON,
      action: 'WORKFLOW_STEP_SKIP_BLOCKED',
      targetType: 'PROPOSAL',
      targetId: proposal.id,
      fromStatus: proposal.status,
      metadata: { actionContext: 'UPDATE_OR_RESUBMIT' },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: `Proposal pada status '${proposal.status}' tidak dapat diedit atau diajukan ulang.` },
      { status: 409, headers: NO_CACHE_HEADERS }
    );
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  let newFileUrl: string | undefined;
  let newSanitizedUrl: string | undefined;
  let rawPayload: unknown;

  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (file) {
        const buffer = Buffer.from(await file.arrayBuffer());
        const saved = await saveProposalFile(buffer, file.name, 'revisions', file.type);
        const sanitizedCopy = await createSanitizedProposalFile(buffer, file.name);
        newFileUrl = saved.fileUrl;
        newSanitizedUrl = sanitizedCopy.fileUrl;
      }

      rawPayload = {
        ...(formData.get('judul') ? { judul: String(formData.get('judul')) } : {}),
        ...(formData.get('jenisKegiatan')
          ? { jenisKegiatan: String(formData.get('jenisKegiatan')) }
          : {}),
        ...(formData.get('skema') ? { skema: String(formData.get('skema')) } : {}),
        ...(formData.get('kelompokKeilmuan')
          ? { kelompokKeilmuan: String(formData.get('kelompokKeilmuan')) }
          : {}),
        ...(formData.get('izinPrinsipAtasan') !== null
          ? { izinPrinsipAtasan: String(formData.get('izinPrinsipAtasan')) === 'true' }
          : {}),
        ...(formData.get('izinPrinsipNomor')
          ? { izinPrinsipNomor: String(formData.get('izinPrinsipNomor')) }
          : {}),
        ...(formData.get('catatanRevisi')
          ? { catatanRevisi: String(formData.get('catatanRevisi')) }
          : {}),
        ...(formData.get('submit') !== null
          ? { submit: String(formData.get('submit')) === 'true' }
          : {}),
      };
    } else {
      rawPayload = await request.json();
    }
  } catch (error: unknown) {
    if (error instanceof FileValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode, headers: NO_CACHE_HEADERS }
      );
    }
    return NextResponse.json(
      { error: 'Format permintaan pembaruan proposal tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = updateProposalSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data pembaruan proposal tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const data = parsed.data;
  const now = new Date();
  let nextStatus = proposal.status;
  let nextFase = proposal.fase;
  let extraDates: Record<string, Date | null> = {};

  if (data.submit) {
    if (
      proposal.status === ProposalStatus.DRAFT ||
      proposal.status === ProposalStatus.DIKEMBALIKAN_KAPRODI
    ) {
      nextStatus = ProposalStatus.MENUNGGU_VALIDASI_KAPRODI;
      nextFase = ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI;
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_KELENGKAPAN) {
      nextStatus = ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN;
      nextFase = ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI;
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK) {
      nextStatus = ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK;
      nextFase = ProposalPhase.FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU;
    } else if (proposal.status === ProposalStatus.REVISI_HASIL_REVIU) {
      nextStatus = ProposalStatus.MENUNGGU_VERIFIKASI_REVISI;
      nextFase = ProposalPhase.FASE_3_REVIU_DAN_REVISI;
      extraDates = {
        slaCekRevisiMulaiAt: now,
        slaCekRevisiBatasAt: addDays(now, 1),
      };
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR) {
      nextStatus = ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS;
      nextFase = ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (nextStatus === ProposalStatus.MENUNGGU_VERIFIKASI_REVISI) {
      await tx.proposalReviewer.updateMany({
        where: { proposalId: proposal.id },
        data: { statusVerifikasiRevisi: RevisionVerificationStatus.BELUM_DIVERIFIKASI },
      });
    }

    return tx.proposal.update({
      where: { id: proposal.id },
      data: {
        ...(data.judul ? { judul: sanitizePlainText(data.judul) } : {}),
        ...(data.jenisKegiatan ? { jenisKegiatan: data.jenisKegiatan } : {}),
        ...(data.skema ? { skema: sanitizePlainText(data.skema) } : {}),
        ...(data.kelompokKeilmuan
          ? { kelompokKeilmuan: sanitizePlainText(data.kelompokKeilmuan) }
          : {}),
        ...(data.izinPrinsipAtasan !== undefined
          ? { izinPrinsipAtasan: data.izinPrinsipAtasan }
          : {}),
        ...(data.izinPrinsipNomor
          ? { izinPrinsipNomor: sanitizePlainText(data.izinPrinsipNomor) }
          : {}),
        ...(newFileUrl ? { fileUrl: newFileUrl, sanitizedFileUrl: newSanitizedUrl } : {}),
        fase: nextFase,
        status: nextStatus,
        ...extraDates,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.PEMOHON,
    action: data.submit ? 'SOP_PROPOSAL_RESUBMITTED' : 'SOP_PROPOSAL_UPDATED',
    targetType: 'PROPOSAL',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      catatanRevisi: data.catatanRevisi ? sanitizePlainText(data.catatanRevisi) : null,
      fileReplaced: Boolean(newFileUrl),
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: data.submit
        ? `Proposal berhasil dikirim ulang (Status: ${nextStatus}).`
        : 'Perubahan draft proposal berhasil disimpan.',
      data: sanitizeProposalDto(updated, Role.PEMOHON, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
