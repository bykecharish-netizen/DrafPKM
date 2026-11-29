import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { requireRole } from '@/lib/rbac/requireRole';
import { Role } from '@prisma/client';

/**
 * GET /api/proposals/monitoring
 * Dasbor Monitoring Real-Time Lintas Peran untuk Kepala Pusat PPM (P05):
 * Menyajikan ringkasan jumlah proposal, progres reviu, kepatuhan laporan, dan rekap Monev lintas prodi.
 */
export async function GET(request: NextRequest) {
  const authResult = await requireRole(
    request,
    [Role.KA_PPM, Role.DIREKTUR, Role.SEKRETARIS_PPM, Role.ADMIN],
    'GET_CROSS_ROLE_MONITORING'
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  let proposals: Array<{
    id: string;
    prodi: string;
    tahap: string;
    status: string;
    skor_rata_rata: number | null;
    reviews: Array<{ is_locked: boolean; skor: number | null }>;
  }> = [];

  let userSummary = {
    totalUsers: 0,
    pendingVerification: 0,
    activeReviewers: 0,
    tugasBelajarReviewers: 0,
  };

  try {
    proposals = await prisma.proposal.findMany({
      select: {
        id: true,
        prodi: true,
        tahap: true,
        status: true,
        skor_rata_rata: true,
        reviews: {
          select: {
            is_locked: true,
            skor: true,
          },
        },
      },
    });

    const users = await prisma.user.findMany({
      select: {
        is_active: true,
        verification_status: true,
        availability_status: true,
        roles: { select: { role: true } },
      },
    });

    userSummary = {
      totalUsers: users.length,
      pendingVerification: users.filter((u) => u.verification_status === 'PENDING_VERIFICATION').length,
      activeReviewers: users.filter(
        (u) =>
          u.is_active &&
          u.verification_status === 'VERIFIED' &&
          u.availability_status === 'AKTIF' &&
          u.roles.some((r) => r.role === Role.REVIEWER)
      ).length,
      tugasBelajarReviewers: users.filter(
        (u) =>
          u.availability_status === 'TUGAS_BELAJAR' &&
          u.roles.some((r) => r.role === Role.REVIEWER)
      ).length,
    };
  } catch {
    proposals = mockStore.proposals.map((p) => ({
      id: p.id,
      prodi: p.prodi,
      tahap: p.tahap,
      status: p.status,
      skor_rata_rata: p.skor_rata_rata,
      reviews: p.reviews.map((r) => ({ is_locked: r.is_locked, skor: r.skor })),
    }));

    userSummary = {
      totalUsers: mockStore.users.length,
      pendingVerification: mockStore.users.filter(
        (u) => u.verification_status === 'PENDING_VERIFICATION'
      ).length,
      activeReviewers: mockStore.users.filter(
        (u) =>
          u.is_active &&
          u.verification_status === 'VERIFIED' &&
          u.availability_status === 'AKTIF' &&
          u.roles.some((r) => r.role === Role.REVIEWER)
      ).length,
      tugasBelajarReviewers: mockStore.users.filter(
        (u) =>
          u.availability_status === 'TUGAS_BELAJAR' &&
          u.roles.some((r) => r.role === Role.REVIEWER)
      ).length,
    };
  }

  const totalProposals = proposals.length;
  const tahapProposalCount = proposals.filter((p) => p.tahap === 'PROPOSAL').length;
  const tahapLaporanCount = proposals.filter((p) => p.tahap === 'LAPORAN').length;
  const waitingProdiCount = proposals.filter((p) => p.status === 'MENUNGGU_VALIDASI_PRODI').length;
  const waitingRegPpmCount = proposals.filter((p) => p.status === 'MENUNGGU_REGISTRASI_PPM').length;
  const inReviewCount = proposals.filter((p) => p.status === 'PENILAIAN_REVIEWER').length;
  const revisionCount = proposals.filter((p) => p.status === 'REVISI').length;
  const waitingApprovalCount = proposals.filter((p) => p.status === 'MENUNGGU_PENETAPAN').length;
  const approvedCount = proposals.filter((p) =>
    ['DISETUJUI', 'SELESAI'].includes(p.status)
  ).length;

  let totalReviewSlots = 0;
  let lockedReviews = 0;
  let pendingReviews = 0;

  for (const p of proposals) {
    totalReviewSlots += p.reviews.length;
    for (const r of p.reviews) {
      if (r.is_locked) lockedReviews++;
      else pendingReviews++;
    }
  }

  const reviewCompletionRate =
    totalReviewSlots > 0 ? Math.round((lockedReviews / totalReviewSlots) * 100) : 0;

  const reportTargetBase = Math.max(approvedCount, tahapLaporanCount);
  const reportComplianceRate =
    reportTargetBase > 0 ? Math.round((tahapLaporanCount / reportTargetBase) * 100) : 0;

  const gradedProposals = proposals.filter((p) => p.skor_rata_rata !== null);
  const averageScore =
    gradedProposals.length > 0
      ? Math.round(
          (gradedProposals.reduce((acc, p) => acc + (p.skor_rata_rata || 0), 0) /
            gradedProposals.length) *
            10
        ) / 10
      : null;

  const monevPassCount = gradedProposals.filter((p) => (p.skor_rata_rata || 0) >= 60).length;
  const monevRevisionCount = gradedProposals.filter((p) => (p.skor_rata_rata || 0) < 60).length;

  const prodiMap = new Map<
    string,
    { prodi: string; total: number; approved: number; laporan: number; scoreSum: number; scoreCount: number }
  >();

  for (const p of proposals) {
    const key = p.prodi || 'Lainnya';
    const current = prodiMap.get(key) || {
      prodi: key,
      total: 0,
      approved: 0,
      laporan: 0,
      scoreSum: 0,
      scoreCount: 0,
    };
    current.total += 1;
    if (['DISETUJUI', 'SELESAI'].includes(p.status)) current.approved += 1;
    if (p.tahap === 'LAPORAN') current.laporan += 1;
    if (p.skor_rata_rata !== null) {
      current.scoreSum += p.skor_rata_rata;
      current.scoreCount += 1;
    }
    prodiMap.set(key, current);
  }

  const byProdi = Array.from(prodiMap.values()).map((entry) => ({
    prodi: entry.prodi,
    total: entry.total,
    approved: entry.approved,
    laporan: entry.laporan,
    avgScore:
      entry.scoreCount > 0 ? Math.round((entry.scoreSum / entry.scoreCount) * 10) / 10 : null,
  }));

  return NextResponse.json({
    success: true,
    generated_at: new Date().toISOString(),
    data: {
      summary: {
        totalProposals,
        tahapProposalCount,
        tahapLaporanCount,
        waitingProdiCount,
        waitingRegPpmCount,
        inReviewCount,
        revisionCount,
        waitingApprovalCount,
        approvedCount,
      },
      reviewProgress: {
        totalReviewSlots,
        lockedReviews,
        pendingReviews,
        completionRate: reviewCompletionRate,
      },
      reportCompliance: {
        submittedLaporan: tahapLaporanCount,
        targetLaporan: reportTargetBase,
        complianceRate: reportComplianceRate,
      },
      monevRecap: {
        gradedCount: gradedProposals.length,
        averageScore,
        passCount: monevPassCount,
        revisionCount: monevRevisionCount,
        byProdi,
      },
      userSummary,
    },
  });
}
