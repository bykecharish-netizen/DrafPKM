import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole, verifyActionPassword } from '@/lib/rbac/requireRole';
import { notaDinasActionSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { generateApprovalQR } from '@/services/documentService';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/nota-dinas
 * Fase 4 SOP 28/PS/09/2026:
 * - SUBMIT_DRAFT (ADMIN_UMUM_PPM): menyusun draf Nota Dinas Pengantar
 * - SIGN_TTE / RETURN_DRAFT (KAPUS_PPM): memeriksa & menandatangani elektronik (TTE) Nota Dinas
 * - FORWARD_DIREKTUR (ADMIN_UMUM_PPM): menyampaikan proposal + Nota Dinas ber-TTE ke Direktur
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.ADMIN_UMUM_PPM, Role.KAPUS_PPM],
    `NOTA_DINAS_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'NOTA_DINAS_ACTION', clientIp);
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

  const parsed = notaDinasActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input Nota Dinas tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { action, catatan, password } = parsed.data;
  const cleanCatatan = catatan ? sanitizePlainText(catatan) : null;

  // Penegakan peran per sub-aksi Nota Dinas
  const roleAllowedForAction =
    (action === 'SUBMIT_DRAFT' || action === 'FORWARD_DIREKTUR')
      ? activeRole === Role.ADMIN_UMUM_PPM
      : activeRole === Role.KAPUS_PPM;

  if (!roleAllowedForAction) {
    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'ACCESS_DENIED_RBAC',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      metadata: { action, activeRole },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: `Peran '${activeRole}' tidak berwenang mengeksekusi aksi Nota Dinas '${action}'.` },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  const expectedStatuses =
    action === 'SUBMIT_DRAFT'
      ? [ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS, ProposalStatus.DIKEMBALIKAN_NOTA_DINAS]
      : [ProposalStatus.MENUNGGU_TTE_NOTA_DINAS];

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: expectedStatuses,
    actorId: user.id,
    activeRole,
    actionContext: `NOTA_DINAS_${action}`,
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  if (action === 'SUBMIT_DRAFT') {
    const year = new Date().getFullYear();
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    const nomorNotaDinas = parsed.data.nomorNotaDinas
      ? sanitizePlainText(parsed.data.nomorNotaDinas)
      : proposal.nomorNotaDinas || `ND-PPM/${year}/${rand}`;

    const duplicate = await prisma.proposal.findFirst({
      where: { nomorNotaDinas, id: { not: proposal.id } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `Nomor Nota Dinas '${nomorNotaDinas}' sudah digunakan.` },
        { status: 409, headers: NO_CACHE_HEADERS }
      );
    }

    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        nomorNotaDinas,
        tteNotaDinasAt: null,
        fase: ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI,
        status: ProposalStatus.MENUNGGU_TTE_NOTA_DINAS,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'SOP_NOTA_DINAS_DRAFT_SUBMITTED',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: ProposalStatus.MENUNGGU_TTE_NOTA_DINAS,
      metadata: { nomorNotaDinas, catatan: cleanCatatan },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Draf Nota Dinas (${nomorNotaDinas}) diajukan ke Kepala Pusat PPM untuk pemeriksaan dan TTE.`,
        data: sanitizeProposalDto(updated, activeRole, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  if (action === 'RETURN_DRAFT') {
    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        tteNotaDinasAt: null,
        fase: ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI,
        status: ProposalStatus.DIKEMBALIKAN_NOTA_DINAS,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'SOP_NOTA_DINAS_RETURNED',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: ProposalStatus.DIKEMBALIKAN_NOTA_DINAS,
      metadata: { catatan: cleanCatatan },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Draf Nota Dinas dikembalikan ke Admin Umum PPM untuk perbaikan.',
        data: sanitizeProposalDto(updated, activeRole, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  if (action === 'SIGN_TTE') {
    if (!password) {
      return NextResponse.json(
        { error: 'Konfirmasi kata sandi wajib diisi untuk TTE Nota Dinas Kapus PPM.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const passCheck = await verifyActionPassword(
      user.id,
      password,
      Role.KAPUS_PPM,
      proposal.id,
      clientIp,
      'TTE_NOTA_DINAS'
    );
    if (!passCheck.valid) {
      return passCheck.response!;
    }

    const now = new Date();
    const qrProof = await generateApprovalQR(
      proposal.id,
      user.id,
      now,
      `TTE_NOTA_DINAS:${proposal.nomorNotaDinas || ''}`
    );

    const updated = await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        tteNotaDinasAt: now,
        notaDinasUrl: qrProof,
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'SOP_PENCATATAN_DOKUMEN_ADMINISTRASI',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: proposal.status,
      metadata: {
        subAction: 'TTE_NOTA_DINAS',
        nomorNotaDinas: proposal.nomorNotaDinas,
        tteNotaDinasAt: now.toISOString(),
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message:
          'Nota Dinas Pengantar berhasil ditandatangani secara elektronik (TTE). Siap disampaikan Admin Umum PPM ke Direktur.',
        data: sanitizeProposalDto(updated, activeRole, user.id),
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }

  // FORWARD_DIREKTUR oleh ADMIN_UMUM_PPM
  if (!proposal.tteNotaDinasAt || !proposal.nomorNotaDinas) {
    return NextResponse.json(
      {
        error:
          'Urutan alur SOP tidak valid: Nota Dinas wajib diperiksa dan ditandatangani (TTE) Kapus PPM sebelum disampaikan ke Direktur.',
      },
      { status: 409, headers: NO_CACHE_HEADERS }
    );
  }

  const forwarded = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      fase: ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI,
      status: ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole,
    action: 'SOP_NOTA_DINAS_FORWARDED_TO_DIREKTUR',
    targetType: 'DOKUMEN_ADMINISTRASI',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
    metadata: {
      nomorNotaDinas: proposal.nomorNotaDinas,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: 'Proposal dan Nota Dinas ber-TTE berhasil disampaikan ke Direktur untuk disposisi.',
      data: sanitizeProposalDto(forwarded, activeRole, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
