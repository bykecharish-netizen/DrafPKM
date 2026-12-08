import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { archiveReportSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  addDays,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { saveProposalFile, FileValidationError } from '@/lib/security/storage';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/report
 * Kewenangan PEMOHON (SOP Fase 6): Mengunggah berkas PDF Laporan Akhir
 * saat status DALAM_PELAKSANAAN (SLA verifikasi/penyerahan 2 hari).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.PEMOHON], `UPLOAD_REPORT_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'UPLOAD_FINAL_REPORT', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  if (proposal.pemohonId !== user.id) {
    return NextResponse.json(
      { error: 'Akses ditolak: Hanya Pemohon utama yang dapat mengunggah laporan akhir.' },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  if (proposal.status !== ProposalStatus.DALAM_PELAKSANAAN) {
    return NextResponse.json(
      { error: `Unggah laporan akhir tidak diizinkan pada status '${proposal.status}'.` },
      { status: 409, headers: NO_CACHE_HEADERS }
    );
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return NextResponse.json(
      { error: 'Unggah laporan akhir wajib menggunakan multipart/form-data berformat PDF.' },
      { status: 415, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json(
        { error: 'Berkas PDF laporan akhir wajib diunggah' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const saved = await saveProposalFile(buffer, file.name, 'reports', file.type);

    const now = new Date();
    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        laporanAkhirUrl: saved.fileUrl,
        fase: ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN,
        status: ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
        slaLaporanMulaiAt: now,
        slaLaporanBatasAt: addDays(now, 2),
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole: Role.PEMOHON,
      action: 'SOP_LAPORAN_AKHIR_SUBMITTED',
      targetType: 'LAPORAN',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
      metadata: {
        slaLaporanBatasAt: updated.slaLaporanBatasAt?.toISOString() ?? null,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Laporan akhir berhasil diunggah dan menunggu penerimaan serta pengarsipan Staf Data PPM.',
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
      { error: 'Gagal memproses unggah laporan akhir' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

/**
 * PATCH /api/proposals/[id]/report
 * Kewenangan STAF_DATA_PPM (SOP Fase 6): Penerimaan & pengarsipan laporan akhir ke database PPM (-> DIARSIPKAN).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.STAF_DATA_PPM], `ARCHIVE_REPORT_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'ARCHIVE_FINAL_REPORT', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN],
    actorId: user.id,
    activeRole: Role.STAF_DATA_PPM,
    actionContext: 'ARCHIVE_FINAL_REPORT',
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = archiveReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input verifikasi laporan tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { approved, catatan } = parsed.data;
  const cleanCatatan = catatan ? sanitizePlainText(catatan) : null;
  const now = new Date();

  const nextFase = approved
    ? ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN
    : ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN;
  const nextStatus = approved ? ProposalStatus.DIARSIPKAN : ProposalStatus.DALAM_PELAKSANAAN;

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      fase: nextFase,
      status: nextStatus,
      diarsipkanAt: approved ? now : null,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.STAF_DATA_PPM,
    action: 'SOP_PENCATATAN_LAPORAN',
    targetType: 'LAPORAN',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      nomorProposal: proposal.nomorProposal,
      arsipSelesai: approved,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: approved
        ? 'Laporan akhir diterima dan diarsipkan (Status: DIARSIPKAN).'
        : 'Laporan akhir dikembalikan ke Pemohon untuk perbaikan.',
      data: sanitizeProposalDto(updated, Role.STAF_DATA_PPM, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
