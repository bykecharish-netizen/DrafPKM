import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole, verifyActionPassword } from '@/lib/rbac/requireRole';
import { kaprodiValidateRipSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/validate-rip
 * Kewenangan KAPRODI (SOP Fase 1): Validasi tema proposal terhadap RIP/RIPKM
 * khusus untuk proposal dari program studi miliknya sendiri.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.KAPRODI], `VALIDATE_RIP_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'KAPRODI_VALIDATE_RIP', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_VALIDASI_KAPRODI],
    actorId: user.id,
    activeRole: Role.KAPRODI,
    actionContext: 'KAPRODI_VALIDATE_RIP',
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

  const parsed = kaprodiValidateRipSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input validasi RIP/RIPKM tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { approved, kesesuaianRipRipkm, catatan, password } = parsed.data;
  if (approved && !kesesuaianRipRipkm) {
    return NextResponse.json(
      { error: 'Persetujuan Kaprodi hanya sah apabila tema dinyatakan sesuai dengan RIP/RIPKM.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  if (approved) {
    if (!password) {
      return NextResponse.json(
        { error: 'Konfirmasi kata sandi wajib diisi untuk pengesahan Kaprodi.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }
    const passCheck = await verifyActionPassword(
      user.id,
      password,
      Role.KAPRODI,
      proposal.id,
      clientIp,
      'KAPRODI_RIP_SIGN'
    );
    if (!passCheck.valid) {
      return passCheck.response!;
    }
  }

  const nextStatus = approved
    ? ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN
    : ProposalStatus.DIKEMBALIKAN_KAPRODI;

  const cleanCatatan = sanitizePlainText(catatan);

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      kesesuaianRipRipkm,
      catatanKaprodi: cleanCatatan,
      fase: ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI,
      status: nextStatus,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.KAPRODI,
    action: approved ? 'SOP_KAPRODI_RIP_APPROVED' : 'SOP_KAPRODI_RIP_RETURNED',
    targetType: 'PROPOSAL',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      prodi: proposal.prodi,
      kesesuaianRipRipkm,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: approved
        ? 'Tema proposal dinyatakan sesuai RIP/RIPKM dan diteruskan ke Staf Data PPM.'
        : 'Proposal dikembalikan ke Pemohon untuk perbaikan kesesuaian tema RIP/RIPKM.',
      data: sanitizeProposalDto(updated, Role.KAPRODI, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
