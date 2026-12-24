import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { logAuditEvent } from '@/lib/security/audit';

export interface CoiCheckResult {
  hasConflict: boolean;
  reason?: string;
}

export interface ReviewerCandidateInfo {
  id: string;
  nip: string;
  namaLengkap: string;
  gelar: string | null;
  jabatan: string | null;
  prodi: string | null;
  kelompokKeilmuan: string | null;
  availabilityStatus: string;
  verificationStatus: string;
}

export interface ExcludedReviewerInfo extends ReviewerCandidateInfo {
  exclusionReasons: string[];
}

function normalizeText(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase();
}

/**
 * Memeriksa apakah aktor/reviewer memiliki Konflik Kepentingan terhadap proposal
 * (tercatat sebagai Pemohon atau Anggota Tim berdasarkan ID maupun NIP).
 */
export async function checkConflictOfInterest(
  proposalId: string,
  actorOrReviewerId: string
): Promise<CoiCheckResult> {
  if (!proposalId || !actorOrReviewerId) {
    return {
      hasConflict: true,
      reason: 'ID Proposal dan ID pengguna wajib disertakan.',
    };
  }

  try {
    const [proposal, actorRecord] = await Promise.all([
      prisma.proposal.findUnique({
        where: { id: proposalId },
        select: {
          id: true,
          pemohonId: true,
          snapshotNip: true,
          pemohon: {
            select: {
              id: true,
              nip: true,
            },
          },
          members: {
            select: {
              userId: true,
              user: {
                select: {
                  id: true,
                  nip: true,
                },
              },
            },
          },
        },
      }),
      prisma.user.findUnique({
        where: { id: actorOrReviewerId },
        select: { nip: true },
      }),
    ]);

    if (!proposal) {
      return {
        hasConflict: true,
        reason: 'Proposal tidak ditemukan.',
      };
    }

    const actorNip = actorRecord?.nip ?? null;

    const isPemohon =
      proposal.pemohonId === actorOrReviewerId ||
      Boolean(
        actorNip &&
          ((proposal.pemohon?.nip &&
            normalizeText(proposal.pemohon.nip) === normalizeText(actorNip)) ||
            (proposal.snapshotNip &&
              normalizeText(proposal.snapshotNip) === normalizeText(actorNip)))
      );

    if (isPemohon) {
      return {
        hasConflict: true,
        reason:
          'Pengguna tercatat sebagai Pemohon (Ketua Tim) pada proposal ini (Konflik Kepentingan).',
      };
    }

    const isMember = proposal.members.some((member) => {
      if (member.userId === actorOrReviewerId) return true;
      if (
        actorNip &&
        member.user?.nip &&
        normalizeText(member.user.nip) === normalizeText(actorNip)
      ) {
        return true;
      }
      return false;
    });

    if (isMember) {
      return {
        hasConflict: true,
        reason:
          'Pengguna tercatat sebagai Anggota Tim pada proposal ini (Konflik Kepentingan).',
      };
    }

    return { hasConflict: false };
  } catch {
    return {
      hasConflict: true,
      reason: 'Pemeriksaan konflik kepentingan gagal pada basis data (Default Deny).',
    };
  }
}

/**
 * Guard CoI untuk pengguna multi-peran yang memvalidasi, memeriksa, menyetujui,
 * menunjuk pereviu, mereviu, atau mendisposisi proposal (ASVS V1).
 */
export async function assertNoActorConflictOfInterest(
  proposalId: string,
  actorId: string,
  activeRole: Role,
  actionContext = 'PROPOSAL_ACTION',
  clientIp = '127.0.0.1'
): Promise<CoiCheckResult> {
  if (activeRole === Role.PEMOHON) {
    return { hasConflict: false };
  }

  const result = await checkConflictOfInterest(proposalId, actorId);
  if (result.hasConflict) {
    await logAuditEvent({
      actorId,
      activeRole,
      action: 'COI_ACTOR_VIOLATION_BLOCKED',
      targetType: 'PROPOSAL',
      targetId: proposalId,
      metadata: {
        actionContext,
        reason: result.reason,
      },
      ipAddress: clientIp,
    });
  }

  return result;
}

/**
 * Alias pemeriksaan CoI khusus pereviu.
 */
export async function assertNoConflictOfInterest(
  proposalId: string,
  reviewerId: string,
  actorId?: string,
  clientIp = '127.0.0.1'
): Promise<CoiCheckResult> {
  const result = await checkConflictOfInterest(proposalId, reviewerId);

  if (result.hasConflict) {
    await logAuditEvent({
      actorId: actorId ?? reviewerId,
      activeRole: Role.REVIEWER,
      action: 'COI_VIOLATION_BLOCKED',
      targetType: 'PROPOSAL',
      targetId: proposalId,
      metadata: {
        targetReviewerId: reviewerId,
        reason: result.reason,
      },
      ipAddress: clientIp,
    });
  }

  return result;
}

/**
 * Validasi penunjukan TEPAT 3 Pereviu Internal oleh KAPUS_PPM:
 * - Tepat 3 slot unik (1, 2, 3) dan tepat 3 ID pereviu berbeda.
 * - Setiap kandidat memiliki peran REVIEWER aktif, status user aktif/VERIFIED, dan availabilityStatus AKTIF.
 * - Bebas Konflik Kepentingan terhadap pemohon & seluruh anggota tim proposal.
 */
export async function validateReviewerAssignments(
  proposalId: string,
  assignments: Array<{ reviewerId: string; reviewerSlot: number }>,
  actorId: string,
  clientIp = '127.0.0.1'
): Promise<{ isValid: boolean; errors: string[] }> {
  const errors: string[] = [];

  if (assignments.length !== 3) {
    errors.push('Kapus PPM wajib menunjuk tepat 3 orang Pereviu Internal.');
    return { isValid: false, errors };
  }

  const seenReviewers = new Set<string>();
  const seenSlots = new Set<number>();

  for (const item of assignments) {
    if (![1, 2, 3].includes(item.reviewerSlot)) {
      errors.push(`Slot pereviu ${item.reviewerSlot} tidak valid (harus 1, 2, atau 3).`);
    }
    if (seenSlots.has(item.reviewerSlot)) {
      errors.push(`Slot pereviu ${item.reviewerSlot} terduplikasi.`);
    }
    seenSlots.add(item.reviewerSlot);

    if (seenReviewers.has(item.reviewerId)) {
      errors.push(`Pereviu '${item.reviewerId}' tidak boleh ditunjuk lebih dari satu slot.`);
    }
    seenReviewers.add(item.reviewerId);

    const coiResult = await assertNoConflictOfInterest(
      proposalId,
      item.reviewerId,
      actorId,
      clientIp
    );
    if (coiResult.hasConflict) {
      errors.push(`Pereviu '${item.reviewerId}': ${coiResult.reason}`);
    }
  }

  if (seenSlots.size !== 3 || seenReviewers.size !== 3) {
    return { isValid: false, errors };
  }

  // Validasi keaktifan akun, status verifikasi, ketersediaan, & kepemilikan peran REVIEWER aktif
  const reviewerRecords = await prisma.user.findMany({
    where: {
      id: { in: Array.from(seenReviewers) },
    },
    select: {
      id: true,
      namaLengkap: true,
      isActive: true,
      verificationStatus: true,
      availabilityStatus: true,
      roles: {
        where: { role: Role.REVIEWER, isActive: true },
        select: { role: true },
      },
    },
  });

  const recordMap = new Map(reviewerRecords.map((u) => [u.id, u]));
  for (const rId of seenReviewers) {
    const rec = recordMap.get(rId);
    if (!rec) {
      errors.push(`Pereviu '${rId}' tidak ditemukan.`);
      continue;
    }
    if (!rec.isActive || rec.verificationStatus !== 'VERIFIED') {
      errors.push(`${rec.namaLengkap}: Akun tidak aktif atau belum terverifikasi.`);
    }
    if (rec.availabilityStatus !== 'AKTIF') {
      errors.push(`${rec.namaLengkap}: Status ketersediaan '${rec.availabilityStatus}' tidak aktif.`);
    }
    if (rec.roles.length === 0) {
      errors.push(`${rec.namaLengkap}: Tidak memiliki peran REVIEWER aktif.`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Mengembalikan daftar kandidat Pereviu Internal yang memenuhi syarat untuk proposal tertentu
 * beserta daftar yang dikecualikan (beserta alasan eksklusi seperti CoI atau Tugas Belajar).
 */
export async function getEligibleReviewersForProposal(proposalId: string): Promise<{
  proposal: {
    id: string;
    judul: string;
    prodi: string;
    kelompokKeilmuan: string | null;
  } | null;
  eligible: ReviewerCandidateInfo[];
  excluded: ExcludedReviewerInfo[];
}> {
  const proposal = await prisma.proposal.findUnique({
    where: { id: proposalId },
    select: {
      id: true,
      judul: true,
      prodi: true,
      kelompokKeilmuan: true,
      pemohonId: true,
      pemohon: { select: { id: true, nip: true } },
      members: {
        select: {
          userId: true,
          user: { select: { id: true, nip: true } },
        },
      },
    },
  });

  if (!proposal) {
    return { proposal: null, eligible: [], excluded: [] };
  }

  const allReviewers = await prisma.user.findMany({
    where: {
      roles: {
        some: { role: Role.REVIEWER, isActive: true },
      },
    },
    select: {
      id: true,
      nip: true,
      namaLengkap: true,
      gelar: true,
      jabatan: true,
      prodi: true,
      kelompokKeilmuan: true,
      isActive: true,
      availabilityStatus: true,
      verificationStatus: true,
    },
    orderBy: { namaLengkap: 'asc' },
  });

  const teamUserIds = new Set<string>([proposal.pemohonId]);
  const teamNips = new Set<string>();
  if (proposal.pemohon?.nip) teamNips.add(normalizeText(proposal.pemohon.nip));

  for (const m of proposal.members) {
    teamUserIds.add(m.userId);
    if (m.user?.nip) teamNips.add(normalizeText(m.user.nip));
  }

  const eligible: ReviewerCandidateInfo[] = [];
  const excluded: ExcludedReviewerInfo[] = [];

  for (const r of allReviewers) {
    const reasons: string[] = [];

    if (!r.isActive) {
      reasons.push('Akun tidak aktif');
    }
    if (r.verificationStatus !== 'VERIFIED') {
      reasons.push(`Status verifikasi ${r.verificationStatus}`);
    }
    if (r.availabilityStatus !== 'AKTIF') {
      reasons.push(`Status ketersediaan: ${r.availabilityStatus}`);
    }

    const hasCoi = teamUserIds.has(r.id) || teamNips.has(normalizeText(r.nip));
    if (hasCoi) {
      reasons.push('Tercatat sebagai Pemohon / Anggota Tim (Konflik Kepentingan)');
    }

    const baseInfo: ReviewerCandidateInfo = {
      id: r.id,
      nip: r.nip,
      namaLengkap: r.namaLengkap,
      gelar: r.gelar ?? null,
      jabatan: r.jabatan ?? null,
      prodi: r.prodi ?? null,
      kelompokKeilmuan: r.kelompokKeilmuan ?? null,
      availabilityStatus: r.availabilityStatus,
      verificationStatus: r.verificationStatus,
    };

    if (reasons.length === 0) {
      eligible.push(baseInfo);
    } else {
      excluded.push({
        ...baseInfo,
        exclusionReasons: reasons,
      });
    }
  }

  return {
    proposal: {
      id: proposal.id,
      judul: proposal.judul,
      prodi: proposal.prodi,
      kelompokKeilmuan: proposal.kelompokKeilmuan ?? null,
    },
    eligible,
    excluded,
  };
}
