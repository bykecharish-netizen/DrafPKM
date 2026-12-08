import { NextRequest, NextResponse } from 'next/server';
import { ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { getProposalScopeFilter } from '@/lib/rbac/scopeFilter';
import { NO_CACHE_HEADERS } from '@/lib/rbac/proposalHelpers';

/**
 * GET /api/proposals/monitoring
 * Ringkasan monitoring 6 fase SOP 28/PS/09/2026 yang tetap disaring oleh scope peran aktif.
 */
export async function GET(request: NextRequest) {
  const authResult = await requireRole(
    request,
    [
      Role.STAF_DATA_PPM,
      Role.SEKRETARIS_PPM,
      Role.KAPUS_PPM,
      Role.ADMIN_UMUM_PPM,
      Role.DIREKTUR,
    ],
    'GET_SOP_MONITORING'
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { session } = authResult;
  const scopedWhere = getProposalScopeFilter(session);

  const [proposals, activeReviewers, tugasBelajarReviewers] = await Promise.all([
    prisma.proposal.findMany({
      where: scopedWhere,
      select: {
        id: true,
        prodi: true,
        jenisKegiatan: true,
        fase: true,
        status: true,
        skorRataRata: true,
        reviews: {
          select: {
            isLocked: true,
            skorTotal: true,
          },
        },
      },
    }),
    prisma.user.count({
      where: {
        isActive: true,
        verificationStatus: 'VERIFIED',
        availabilityStatus: 'AKTIF',
        roles: { some: { role: Role.REVIEWER, isActive: true } },
      },
    }),
    prisma.user.count({
      where: {
        availabilityStatus: 'TUGAS_BELAJAR',
        roles: { some: { role: Role.REVIEWER, isActive: true } },
      },
    }),
  ]);

  const byStatus: Record<string, number> = {};
  let totalReviewSlots = 0;
  let lockedReviews = 0;

  for (const p of proposals) {
    byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
    for (const r of p.reviews) {
      totalReviewSlots++;
      if (r.isLocked) lockedReviews++;
    }
  }

  const archivedCount = byStatus[ProposalStatus.DIARSIPKAN] ?? 0;
  const reviewCompletionRate =
    totalReviewSlots > 0 ? Math.round((lockedReviews / totalReviewSlots) * 100) : 0;

  return NextResponse.json(
    {
      success: true,
      summary: {
        totalProposals: proposals.length,
        archivedCount,
        inReviewCount: byStatus[ProposalStatus.DALAM_PROSES_REVIU] ?? 0,
        awaitingNotaDinasCount:
          (byStatus[ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS] ?? 0) +
          (byStatus[ProposalStatus.MENUNGGU_TTE_NOTA_DINAS] ?? 0),
        awaitingDisposisiCount: byStatus[ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR] ?? 0,
        inExecutionCount: byStatus[ProposalStatus.DALAM_PELAKSANAAN] ?? 0,
        reviewCompletionRate,
        activeReviewers,
        tugasBelajarReviewers,
        byStatus,
      },
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
