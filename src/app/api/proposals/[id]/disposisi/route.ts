import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole, verifyActionPassword } from '@/lib/rbac/requireRole';
import { direkturDisposisiSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/disposisi
 * Kewenangan DIREKTUR (SOP Fase 4): Memeriksa proposal + Nota Dinas ber-TTE
 * untuk memberikan disposisi persetujuan atau arahan perbaikan.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.DIREKTUR], `DISPOSISI_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'DIREKTUR_DISPOSISI', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR],
    actorId: user.id,
    activeRole: Role.DIREKTUR,
    actionContext: 'DIREKTUR_DISPOSISI',
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  if (!proposal.tteNotaDinasAt || !proposal.nomorNotaDinas) {
    return NextResponse.json(
      { error: 'Proposal belum dilengkapi Nota Dinas yang ditandatangani (TTE) Kapus PPM.' },
      { status: 409, headers: NO_CACHE_HEADERS }
    );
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

  const parsed = direkturDisposisiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input disposisi Direktur tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const passCheck = await verifyActionPassword(
    user.id,
    parsed.data.password,
    Role.DIREKTUR,
    proposal.id,
    clientIp,
    'DIREKTUR_DISPOSISI'
  );
  if (!passCheck.valid) {
    return passCheck.response!;
  }

  const { decision, catatan } = parsed.data;
  const cleanCatatan = sanitizePlainText(catatan);
  const now = new Date();

  let nextFase: ProposalPhase = ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI;
  let nextStatus: ProposalStatus = ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR;

  if (decision === 'SETUJUI_DISPOSISI') {
    nextFase = ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN;
    nextStatus = ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN;
  } else if (decision === 'KEMBALIKAN_PERBAIKAN') {
    nextFase = ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI;
    nextStatus = ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR;
  } else {
    nextFase = ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI;
    nextStatus = ProposalStatus.DITOLAK;
  }

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      disposisiDirekturCatatan: cleanCatatan,
      disposisiDirekturAt: now,
      fase: nextFase,
      status: nextStatus,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.DIREKTUR,
    action: 'SOP_DIREKTUR_DISPOSISI',
    targetType: 'DOKUMEN_ADMINISTRASI',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      decision,
      nomorNotaDinas: proposal.nomorNotaDinas,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message:
        decision === 'SETUJUI_DISPOSISI'
          ? 'Disposisi Direktur disetujui. Admin Umum PPM menyusun draf Surat Perintah / Kepdir.'
          : decision === 'KEMBALIKAN_PERBAIKAN'
          ? 'Proposal dikembalikan sesuai arahan disposisi perbaikan Direktur.'
          : 'Proposal dinyatakan ditolak berdasarkan disposisi Direktur.',
      data: sanitizeProposalDto(updated, Role.DIREKTUR, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
