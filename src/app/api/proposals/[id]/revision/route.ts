import { NextRequest, NextResponse } from 'next/server';
import {
  ProposalPhase,
  ProposalStatus,
  RevisionVerificationStatus,
  Role,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { sanitizeProposalDto } from '@/lib/rbac/dto';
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

const ALLOWED_REVISION_STATUSES = new Set<ProposalStatus>([
  ProposalStatus.REVISI_HASIL_REVIU,
  ProposalStatus.DIKEMBALIKAN_KAPRODI,
  ProposalStatus.DIKEMBALIKAN_KELENGKAPAN,
  ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK,
  ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
]);

/**
 * POST /api/proposals/[id]/revision
 * Unggah berkas revisi PDF oleh PEMOHON (wajib multipart/form-data & kepemilikan sah).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.PEMOHON], `UPLOAD_REVISION_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'UPLOAD_REVISION', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  if (proposal.pemohonId !== user.id) {
    return NextResponse.json(
      { error: 'Akses ditolak: Hanya Pemohon pemilik proposal yang dapat mengunggah revisi.' },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  if (!ALLOWED_REVISION_STATUSES.has(proposal.status)) {
    return NextResponse.json(
      { error: `Proposal pada status '${proposal.status}' tidak sedang membutuhkan revisi.` },
      { status: 409, headers: NO_CACHE_HEADERS }
    );
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return NextResponse.json(
      { error: 'Unggah berkas revisi wajib menggunakan multipart/form-data berformat PDF.' },
      { status: 415, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const rawCatatan = formData.get('catatanRevisi');
    const catatanRevisi =
      typeof rawCatatan === 'string' ? sanitizePlainText(rawCatatan).slice(0, 1000) : '';

    if (!file) {
      return NextResponse.json(
        { error: 'Berkas revisi PDF wajib diunggah' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const saved = await saveProposalFile(fileBuffer, file.name, 'revisions', file.type);
    const savedSanitized = await createSanitizedProposalFile(fileBuffer, file.name);

    const now = new Date();
    let nextFase = proposal.fase;
    let nextStatus: ProposalStatus = ProposalStatus.MENUNGGU_VERIFIKASI_REVISI;
    let extraFields: Record<string, Date> = {};

    if (proposal.status === ProposalStatus.REVISI_HASIL_REVIU) {
      nextFase = ProposalPhase.FASE_3_REVIU_DAN_REVISI;
      nextStatus = ProposalStatus.MENUNGGU_VERIFIKASI_REVISI;
      extraFields = {
        slaCekRevisiMulaiAt: now,
        slaCekRevisiBatasAt: addDays(now, 1),
      };
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_KAPRODI) {
      nextFase = ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI;
      nextStatus = ProposalStatus.MENUNGGU_VALIDASI_KAPRODI;
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_KELENGKAPAN) {
      nextFase = ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI;
      nextStatus = ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN;
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK) {
      nextFase = ProposalPhase.FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU;
      nextStatus = ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK;
    } else if (proposal.status === ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR) {
      nextFase = ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI;
      nextStatus = ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS;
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
          fileUrl: saved.fileUrl,
          sanitizedFileUrl: savedSanitized.fileUrl,
          fase: nextFase,
          status: nextStatus,
          ...extraFields,
        },
        include: PROPOSAL_DETAIL_INCLUDE,
      });
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole: Role.PEMOHON,
      action: 'SOP_REVISION_UPLOADED',
      targetType: 'PROPOSAL',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: nextStatus,
      metadata: {
        catatanRevisi: catatanRevisi || null,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Berkas revisi PDF berhasil diunggah dan diajukan untuk pemeriksaan.',
        data: sanitizeProposalDto(updated, Role.PEMOHON, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (error: unknown) {
    if (error instanceof FileValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode, headers: NO_CACHE_HEADERS }
      );
    }
    return NextResponse.json(
      { error: 'Gagal memproses unggah revisi proposal' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
