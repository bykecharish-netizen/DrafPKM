import { NextRequest, NextResponse } from 'next/server';
import {
  ProposalPhase,
  ProposalStatus,
  RevisionVerificationStatus,
  Role,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import {
  getEligibleReviewersForProposal,
  validateReviewerAssignments,
} from '@/lib/rbac/coiGuard';
import { assignReviewersSchema, sanitizeProposalDto } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  addDays,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * GET /api/proposals/[id]/assign-reviewers
 * Mengembalikan kandidat Pereviu Internal aktif yang lolos CoI Guard (khusus KAPUS_PPM).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.KAPUS_PPM],
    `GET_ELIGIBLE_REVIEWERS_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(
    id,
    session,
    'GET_ELIGIBLE_REVIEWERS',
    clientIp
  );
  if (!scoped.ok) {
    return scoped.response;
  }

  const result = await getEligibleReviewersForProposal(scoped.proposal.id);
  return NextResponse.json(
    {
      success: true,
      proposal: result.proposal,
      data: result.eligible,
      excluded: result.excluded,
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}

/**
 * POST /api/proposals/[id]/assign-reviewers
 * Kewenangan KAPUS_PPM (SOP Fase 2 -> 3): Menyetujui proposal ke tahap reviu dan
 * menunjuk TEPAT 3 orang Pereviu Internal aktif (anti-CoI, anti-duplikat, SLA reviu 10 hari).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.KAPUS_PPM],
    `ASSIGN_REVIEWERS_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'ASSIGN_REVIEWERS', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER],
    actorId: user.id,
    activeRole: Role.KAPUS_PPM,
    actionContext: 'ASSIGN_REVIEWERS',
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

  const parsed = assignReviewersSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          'Penunjukan wajib terdiri dari tepat 3 orang Pereviu Internal yang berbeda.',
      },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { assignments, skPenunjukan } = parsed.data;
  const cleanSk = skPenunjukan ? sanitizePlainText(skPenunjukan) : null;

  const validation = await validateReviewerAssignments(
    proposal.id,
    assignments,
    user.id,
    clientIp
  );

  if (!validation.isValid) {
    return NextResponse.json(
      {
        error: validation.errors[0] || 'Penunjukan 3 pereviu ditolak oleh sistem.',
        details: validation.errors,
      },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    await tx.proposalReviewer.deleteMany({
      where: { proposalId: proposal.id },
    });

    for (const item of assignments) {
      await tx.proposalReviewer.create({
        data: {
          proposalId: proposal.id,
          reviewerId: item.reviewerId,
          reviewerSlot: item.reviewerSlot,
          skPenunjukan: cleanSk,
          isLocked: false,
          statusVerifikasiRevisi: RevisionVerificationStatus.BELUM_DIVERIFIKASI,
        },
      });
    }

    return tx.proposal.update({
      where: { id: proposal.id },
      data: {
        fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
        status: ProposalStatus.DALAM_PROSES_REVIU,
        slaReviuMulaiAt: now,
        slaReviuBatasAt: addDays(now, 10),
      },
      include: PROPOSAL_DETAIL_INCLUDE,
    });
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.KAPUS_PPM,
    action: 'SOP_ASSIGNED_3_REVIEWERS',
    targetType: 'PROPOSAL',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: ProposalStatus.DALAM_PROSES_REVIU,
    metadata: {
      reviewerIds: assignments.map((a) => a.reviewerId),
      skPenunjukan: cleanSk,
      slaReviuBatasAt: updated.slaReviuBatasAt?.toISOString() ?? null,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message:
        'Proposal disetujui untuk penelaahan dan tepat 3 Pereviu Internal berhasil ditugaskan (SLA 10 hari).',
      data: sanitizeProposalDto(updated, Role.KAPUS_PPM, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
