import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  JenisDokumenAdministrasi,
  JenisKegiatan,
  ProposalPhase,
  ProposalStatus,
  Role,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole, verifyActionPassword } from '@/lib/rbac/requireRole';
import { dokumenAdminActionSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  addDays,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { generateApprovalQR } from '@/services/documentService';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/admin-document
 * Fase 5 SOP 28/PS/09/2026:
 * - SUBMIT_DRAFT (ADMIN_UMUM_PPM): menyusun draf Surat Perintah (PENELITIAN) / Kepdir (PENGABDIAN_MASYARAKAT)
 * - APPROVE_DRAFT / RETURN_DRAFT (KAPUS_PPM): memeriksa draf dokumen administrasi
 * - SIGN_ADMIN_DOC (DIREKTUR): mengesahkan Sprin/Kepdir -> DALAM_PELAKSANAAN (SLA 180 hari)
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.ADMIN_UMUM_PPM, Role.KAPUS_PPM, Role.DIREKTUR],
    `ADMIN_DOC_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'ADMIN_DOC_ACTION', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = dokumenAdminActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input dokumen administrasi tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { action, catatan, password } = parsed.data;
  const cleanCatatan = catatan ? sanitizePlainText(catatan) : null;

  const isRoleMatched =
    (action === 'SUBMIT_DRAFT' && activeRole === Role.ADMIN_UMUM_PPM) ||
    (action === 'APPROVE_DRAFT' && activeRole === Role.KAPUS_PPM) ||
    (action === 'SIGN_ADMIN_DOC' && activeRole === Role.DIREKTUR) ||
    (action === 'RETURN_DRAFT' &&
      (activeRole === Role.KAPUS_PPM || activeRole === Role.DIREKTUR));

  if (!isRoleMatched) {
    return NextResponse.json(
      { error: `Peran '${activeRole}' tidak berwenang mengeksekusi aksi '${action}'.` },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  const allowedStatuses =
    action === 'SUBMIT_DRAFT'
      ? [
          ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN,
          ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
        ]
      : action === 'APPROVE_DRAFT'
      ? [ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN]
      : action === 'SIGN_ADMIN_DOC'
      ? [ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR]
      : activeRole === Role.KAPUS_PPM
      ? [ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN]
      : [ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR];

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses,
    actorId: user.id,
    activeRole,
    actionContext: `ADMIN_DOC_${action}`,
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  const expectedJenisDoc =
    proposal.jenisKegiatan === JenisKegiatan.PENELITIAN
      ? JenisDokumenAdministrasi.SURAT_PERINTAH
      : JenisDokumenAdministrasi.KEPUTUSAN_DIREKTUR;

  if (action === 'SUBMIT_DRAFT') {
    const year = new Date().getFullYear();
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    const prefix = expectedJenisDoc === JenisDokumenAdministrasi.SURAT_PERINTAH ? 'SPRIN' : 'KEPDIR';
    const nomorDokumenAdministrasi = parsed.data.nomorDokumenAdministrasi
      ? sanitizePlainText(parsed.data.nomorDokumenAdministrasi)
      : proposal.nomorDokumenAdministrasi || `${prefix}-PPM/${year}/${rand}`;

    const duplicate = await prisma.proposal.findFirst({
      where: { nomorDokumenAdministrasi, id: { not: proposal.id } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `Nomor dokumen administrasi '${nomorDokumenAdministrasi}' sudah digunakan.` },
        { status: 409, headers: NO_CACHE_HEADERS }
      );
    }

    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        jenisDokumenAdministrasi: expectedJenisDoc,
        nomorDokumenAdministrasi,
        fase: ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN,
        status: ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'SOP_ADMIN_DOC_DRAFT_SUBMITTED',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
      metadata: {
        jenisDokumenAdministrasi: expectedJenisDoc,
        nomorDokumenAdministrasi,
        catatan: cleanCatatan,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Draf ${expectedJenisDoc === JenisDokumenAdministrasi.SURAT_PERINTAH ? 'Surat Perintah' : 'Keputusan Direktur'} (${nomorDokumenAdministrasi}) diteruskan ke Kapus PPM.`,
        data: sanitizeProposalDto(updated, activeRole, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  if (action === 'RETURN_DRAFT') {
    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        fase: ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN,
        status: ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'SOP_ADMIN_DOC_RETURNED',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
      metadata: { catatan: cleanCatatan },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Draf dokumen administrasi dikembalikan ke Admin Umum PPM untuk perbaikan.',
        data: sanitizeProposalDto(updated, activeRole, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  if (action === 'APPROVE_DRAFT') {
    if (!password) {
      return NextResponse.json(
        { error: 'Konfirmasi kata sandi wajib diisi untuk persetujuan draf oleh Kapus PPM.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const passCheck = await verifyActionPassword(
      user.id,
      password,
      Role.KAPUS_PPM,
      proposal.id,
      clientIp,
      'KAPUS_APPROVE_ADMIN_DOC'
    );
    if (!passCheck.valid) {
      return passCheck.response!;
    }

    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        fase: ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN,
        status: ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'SOP_ADMIN_DOC_CHECKED_BY_KAPUS',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
      metadata: {
        nomorDokumenAdministrasi: proposal.nomorDokumenAdministrasi,
        catatan: cleanCatatan,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Draf dokumen administrasi lolos pemeriksaan Kapus PPM dan diteruskan untuk pengesahan Direktur.',
        data: sanitizeProposalDto(updated, activeRole, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  // SIGN_ADMIN_DOC oleh DIREKTUR -> DALAM_PELAKSANAAN (SLA 180 hari)
  if (!password) {
    return NextResponse.json(
      { error: 'Konfirmasi kata sandi wajib diisi untuk pengesahan resmi Direktur.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const passCheck = await verifyActionPassword(
    user.id,
    password,
    Role.DIREKTUR,
    proposal.id,
    clientIp,
    'DIREKTUR_SIGN_ADMIN_DOC'
  );
  if (!passCheck.valid) {
    return passCheck.response!;
  }

  const now = new Date();
  const qrProof = await generateApprovalQR(
    proposal.id,
    user.id,
    now,
    `${expectedJenisDoc}:${proposal.nomorDokumenAdministrasi || ''}`
  );

  const signed = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      jenisDokumenAdministrasi: expectedJenisDoc,
      dokumenAdministrasiUrl: qrProof,
      pengesahanDirekturAt: now,
      fase: ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN,
      status: ProposalStatus.DALAM_PELAKSANAAN,
      slaPelaksanaanMulaiAt: now,
      slaPelaksanaanBatasAt: addDays(now, 180),
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.DIREKTUR,
    action: 'SOP_PENCATATAN_DOKUMEN_ADMINISTRASI',
    targetType: 'DOKUMEN_ADMINISTRASI',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: ProposalStatus.DALAM_PELAKSANAAN,
    metadata: {
      jenisDokumenAdministrasi: expectedJenisDoc,
      nomorDokumenAdministrasi: signed.nomorDokumenAdministrasi,
      slaPelaksanaanBatasAt: signed.slaPelaksanaanBatasAt?.toISOString() ?? null,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: `${expectedJenisDoc === JenisDokumenAdministrasi.SURAT_PERINTAH ? 'Surat Perintah' : 'Keputusan Direktur'} resmi disahkan Direktur. Masa pelaksanaan 180 hari dimulai.`,
      data: sanitizeProposalDto(signed, Role.DIREKTUR, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
