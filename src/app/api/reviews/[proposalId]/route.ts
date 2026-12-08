import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole, verifyActionPassword } from '@/lib/rbac/requireRole';
import { submitReviewSchema } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizeHtml } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/reviews/[proposalId]
 * Kewenangan REVIEWER (SOP Fase 3): Mengisi Form Penilaian Proposal hanya untuk
 * proposal yang ditugaskan kepadanya pada ProposalReviewer (Blind Review & Anti-CoI).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ proposalId: string }> }
) {
  const { proposalId } = await params;
  const authResult = await requireRole(request, [Role.REVIEWER], `SUBMIT_REVIEW_${proposalId}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(
    proposalId,
    session,
    'SUBMIT_REVIEW',
    clientIp
  );
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.DALAM_PROSES_REVIU],
    actorId: user.id,
    activeRole: Role.REVIEWER,
    actionContext: 'SUBMIT_REVIEW',
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  const existingAssignment = await prisma.proposalReviewer.findUnique({
    where: {
      proposalId_reviewerId: {
        proposalId: proposal.id,
        reviewerId: user.id,
      },
    },
  });

  if (!existingAssignment) {
    return NextResponse.json(
      { error: 'Akses ditolak: Anda tidak ditugaskan sebagai Pereviu pada proposal ini.' },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  if (existingAssignment.isLocked) {
    return NextResponse.json(
      { error: 'Penilaian sudah dikunci permanen sebelumnya dan tidak dapat diubah lagi.' },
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

  const parsed = submitReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data Form Penilaian Proposal tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const {
    skorSubstansi,
    skorMetodologi,
    skorLuaran,
    rekomendasiHasil,
    catatanPenilaian,
    isLocked,
    password,
  } = parsed.data;

  if (isLocked) {
    if (!password) {
      return NextResponse.json(
        { error: 'Konfirmasi kata sandi wajib diisi untuk mengunci Form Penilaian.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const passCheck = await verifyActionPassword(
      user.id,
      password,
      Role.REVIEWER,
      proposal.id,
      clientIp,
      'REVIEW_LOCK'
    );
    if (!passCheck.valid) {
      return passCheck.response!;
    }
  }

  const skorTotal = Math.round((skorSubstansi * 0.35 + skorMetodologi * 0.35 + skorLuaran * 0.3) * 10) / 10;
  const sanitizedCatatan = sanitizeHtml(catatanPenilaian);
  const now = new Date();

  const updatedReview = await prisma.proposalReviewer.update({
    where: { id: existingAssignment.id },
    data: {
      skorSubstansi,
      skorMetodologi,
      skorLuaran,
      skorTotal,
      rekomendasiHasil,
      catatanPenilaian: sanitizedCatatan,
      formPenilaianPayload: {
        skorSubstansi,
        skorMetodologi,
        skorLuaran,
        skorTotal,
        rekomendasiHasil,
      },
      isLocked,
      submittedAt: isLocked ? now : null,
    },
  });

  const allReviews = await prisma.proposalReviewer.findMany({
    where: { proposalId: proposal.id },
  });

  const allThreeLocked =
    allReviews.length === 3 &&
    allReviews.every((r) => r.isLocked && r.skorTotal !== null);

  let skorRataRata: number | null = null;
  let nextStatus: ProposalStatus = proposal.status;

  if (allThreeLocked) {
    const sum = allReviews.reduce((acc, item) => acc + (item.skorTotal ?? 0), 0);
    skorRataRata = Math.round((sum / 3) * 10) / 10;
    nextStatus = ProposalStatus.MENUNGGU_KOORDINASI_HASIL_REVIU;

    await prisma.proposal.update({
      where: { id: proposal.id },
      data: {
        skorRataRata,
        fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
        status: nextStatus,
      },
    });
  }

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.REVIEWER,
    action: isLocked ? 'SOP_PENCATATAN_HASIL_REVIU' : 'SOP_REVIEW_DRAFT_SAVED',
    targetType: 'HASIL_REVIU',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      reviewerSlot: existingAssignment.reviewerSlot,
      skorTotal,
      rekomendasiHasil,
      isLocked,
      allThreeLocked,
      skorRataRata,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: isLocked
        ? allThreeLocked
          ? 'Penilaian Anda dikunci dan seluruh 3 Pereviu telah selesai. Proposal diteruskan ke Sekretaris PPM untuk koordinasi hasil reviu.'
          : 'Form Penilaian Proposal berhasil dikunci.'
        : 'Draft penilaian berhasil disimpan.',
      data: {
        reviewId: updatedReview.id,
        reviewerSlot: updatedReview.reviewerSlot,
        skorTotal: updatedReview.skorTotal,
        rekomendasiHasil: updatedReview.rekomendasiHasil,
        isLocked: updatedReview.isLocked,
        allThreeLocked,
        proposalStatus: nextStatus,
      },
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
