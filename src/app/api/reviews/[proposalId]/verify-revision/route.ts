import { NextRequest, NextResponse } from 'next/server';
import {
  ProposalPhase,
  ProposalStatus,
  RevisionVerificationStatus,
  Role,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { verifyRevisionSchema } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  addDays,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/reviews/[proposalId]/verify-revision
 * Kewenangan REVIEWER (SOP Fase 3 - SLA cek revisi 1 hari): Memeriksa hasil revisi
 * pada proposal yang ditugaskan kepadanya.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ proposalId: string }> }
) {
  const { proposalId } = await params;
  const authResult = await requireRole(
    request,
    [Role.REVIEWER],
    `VERIFY_REVISION_${proposalId}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(
    proposalId,
    session,
    'VERIFY_REVISION',
    clientIp
  );
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_VERIFIKASI_REVISI],
    actorId: user.id,
    activeRole: Role.REVIEWER,
    actionContext: 'VERIFY_REVISION',
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  const assignment = await prisma.proposalReviewer.findUnique({
    where: {
      proposalId_reviewerId: {
        proposalId: proposal.id,
        reviewerId: user.id,
      },
    },
  });

  if (!assignment) {
    return NextResponse.json(
      { error: 'Akses ditolak: Anda tidak ditugaskan sebagai Pereviu pada proposal ini.' },
      { status: 403, headers: NO_CACHE_HEADERS }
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

  const parsed = verifyRevisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input verifikasi revisi tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const cleanCatatan = sanitizePlainText(parsed.data.catatanVerifikasi);
  const now = new Date();

  await prisma.proposalReviewer.update({
    where: { id: assignment.id },
    data: {
      statusVerifikasiRevisi: parsed.data.statusVerifikasi,
      catatanVerifikasiRevisi: cleanCatatan,
      verifiedRevisiAt: now,
    },
  });

  const allReviews = await prisma.proposalReviewer.findMany({
    where: { proposalId: proposal.id },
  });

  const allChecked =
    allReviews.length === 3 &&
    allReviews.every(
      (r) => r.statusVerifikasiRevisi !== RevisionVerificationStatus.BELUM_DIVERIFIKASI
    );

  let nextStatus: ProposalStatus = proposal.status;
  if (allChecked) {
    const needsFurtherFix = allReviews.some(
      (r) => r.statusVerifikasiRevisi === RevisionVerificationStatus.PERLU_PERBAIKAN_ULANG
    );

    if (needsFurtherFix) {
      nextStatus = ProposalStatus.REVISI_HASIL_REVIU;
      await prisma.proposal.update({
        where: { id: proposal.id },
        data: {
          fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
          status: nextStatus,
          slaRevisiMulaiAt: now,
          slaRevisiBatasAt: addDays(now, 3),
        },
      });
    } else {
      nextStatus = ProposalStatus.MENUNGGU_KOORDINASI_HASIL_REVIU;
      await prisma.proposal.update({
        where: { id: proposal.id },
        data: {
          fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
          status: nextStatus,
        },
      });
    }
  }

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.REVIEWER,
    action: 'SOP_REVISION_VERIFIED',
    targetType: 'HASIL_REVIU',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      reviewerSlot: assignment.reviewerSlot,
      statusVerifikasi: parsed.data.statusVerifikasi,
      allChecked,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: allChecked
        ? nextStatus === ProposalStatus.MENUNGGU_KOORDINASI_HASIL_REVIU
          ? 'Seluruh 3 Pereviu menyetujui revisi. Proposal siap dikoordinasikan Sekretaris PPM ke Nota Dinas.'
          : 'Revisi memerlukan perbaikan ulang dan dikembalikan ke Pemohon.'
        : 'Hasil verifikasi revisi Anda telah disimpan.',
      data: {
        statusVerifikasiRevisi: parsed.data.statusVerifikasi,
        allChecked,
        proposalStatus: nextStatus,
      },
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
