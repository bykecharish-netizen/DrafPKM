import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { kapusDecisionSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/kapus-decision
 * Kewenangan KAPUS_PPM (SOP Fase 2): Pengambilan keputusan penolakan atau arahan
 * perbaikan sebelum penunjukan 3 Pereviu Internal.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.KAPUS_PPM], `KAPUS_DECISION_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'KAPUS_DECISION', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER],
    actorId: user.id,
    activeRole: Role.KAPUS_PPM,
    actionContext: 'KAPUS_INITIAL_DECISION',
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

  const parsed = kapusDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input keputusan Kapus PPM tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  if (parsed.data.approved) {
    return NextResponse.json(
      {
        error:
          'Untuk menyetujui lanjut ke tahap reviu, gunakan endpoint /assign-reviewers dengan tepat 3 Pereviu Internal.',
      },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const cleanCatatan = parsed.data.catatan ? sanitizePlainText(parsed.data.catatan) : null;

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      fase: ProposalPhase.FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU,
      status: ProposalStatus.DITOLAK,
      catatanAnggaranPok: cleanCatatan ?? proposal.catatanAnggaranPok,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.KAPUS_PPM,
    action: 'SOP_KAPUS_REJECTED_PROPOSAL',
    targetType: 'PROPOSAL',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: ProposalStatus.DITOLAK,
    metadata: { catatan: cleanCatatan },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: 'Proposal dinyatakan tidak dilanjutkan (DITOLAK) oleh Kepala Pusat PPM.',
      data: sanitizeProposalDto(updated, Role.KAPUS_PPM, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
