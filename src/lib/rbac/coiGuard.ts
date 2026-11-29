import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { logAuditEvent } from '@/lib/security/audit';

export interface CoiCheckResult {
  hasConflict: boolean;
  reason?: string;
}

export interface ReviewerCandidateInfo {
  id: string;
  nip_npm: string;
  nama_lengkap: string;
  gelar: string | null;
  jabatan: string | null;
  prodi: string | null;
  kelompok_keilmuan: string | null;
  availability_status: string;
  verification_status: string;
}

export interface ExcludedReviewerInfo extends ReviewerCandidateInfo {
  exclusion_reasons: string[];
}

function normalizeText(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase();
}

/**
 * Memeriksa potensi Konflik Kepentingan (Conflict of Interest - COI) secara otomatis
 * sebelum penunjukan penelaah atau sebelum penelaah mengakses dan menilai proposal.
 *
 * Aturan Pencegahan COI (Perdir Poltek SSN No. 1/2025, P07 & OWASP ASVS):
 * Seorang Reviewer DILARANG ditunjuk atau mengakses berkas jika:
 * 1. ID atau NIP reviewer sama dengan ketua tim proposal terkait.
 * 2. ID atau NIP reviewer terdaftar sebagai salah satu anggota tim di proposal_members.
 */
export async function checkConflictOfInterest(
  proposalId: string,
  reviewerId: string
): Promise<CoiCheckResult> {
  if (!proposalId || !reviewerId) {
    return {
      hasConflict: true,
      reason: 'ID Proposal dan ID Penelaah wajib disertakan.',
    };
  }

  try {
    let proposal: any = null;
    let reviewerNip: string | null = null;

    try {
      proposal = await prisma.proposal.findUnique({
        where: { id: proposalId },
        select: {
          id: true,
          ketua_id: true,
          judul: true,
          ketua: {
            select: {
              id: true,
              nip_npm: true,
            },
          },
          members: {
            select: {
              user_id: true,
              user: {
                select: {
                  id: true,
                  nip_npm: true,
                },
              },
            },
          },
        },
      });
      const reviewerRecord = await prisma.user.findUnique({
        where: { id: reviewerId },
        select: { nip_npm: true },
      });
      reviewerNip = reviewerRecord?.nip_npm ?? null;
    } catch {
      const mProp = mockStore.proposals.find((p) => p.id === proposalId);
      if (mProp) {
        const ketuaUser = mockStore.users.find((u) => u.id === mProp.ketua_id);
        proposal = {
          ...mProp,
          ketua: ketuaUser ? { id: ketuaUser.id, nip_npm: ketuaUser.nip_npm } : null,
          members: mProp.members.map((m) => {
            const mUser = mockStore.users.find((u) => u.id === m.user_id);
            return {
              user_id: m.user_id,
              user: mUser ? { id: mUser.id, nip_npm: mUser.nip_npm } : null,
            };
          }),
        };
      }
      const mReviewer = mockStore.users.find((u) => u.id === reviewerId);
      reviewerNip = mReviewer?.nip_npm ?? null;
    }

    if (!proposal) {
      return {
        hasConflict: true,
        reason: 'Proposal tidak ditemukan.',
      };
    }

    // 1. Periksa apakah Reviewer adalah Ketua Tim Pengusul (berdasarkan ID atau NIP)
    const isKetuaById = proposal.ketua_id === reviewerId;
    const isKetuaByNip = Boolean(
      reviewerNip &&
        proposal.ketua?.nip_npm &&
        normalizeText(proposal.ketua.nip_npm) === normalizeText(reviewerNip)
    );
    if (isKetuaById || isKetuaByNip) {
      return {
        hasConflict: true,
        reason: 'Penelaah tercatat sebagai Ketua Tim Pengusul pada berkas ini (Konflik Kepentingan).',
      };
    }

    // 2. Periksa apakah Reviewer terdaftar sebagai Anggota Tim (berdasarkan ID atau NIP)
    const isMember = proposal.members.some((member: any) => {
      if (member.user_id === reviewerId) return true;
      if (
        reviewerNip &&
        member.user?.nip_npm &&
        normalizeText(member.user.nip_npm) === normalizeText(reviewerNip)
      ) {
        return true;
      }
      return false;
    });
    if (isMember) {
      return {
        hasConflict: true,
        reason: 'Penelaah tercatat sebagai Anggota Tim Pengusul pada berkas ini (Konflik Kepentingan).',
      };
    }

    return { hasConflict: false };
  } catch (error) {
    console.error('Error saat memeriksa COI pada basis data:', error);
    // Prinsip Fail-Secure / Default Deny: jika basis data tidak dapat dijangkau, anggap berkonflik
    return {
      hasConflict: true,
      reason: 'Pemeriksaan konflik kepentingan gagal pada basis data (Default Deny).',
    };
  }
}

/**
 * Penegakan aturan anti-COI: Jika ditemukan konflik kepentingan,
 * fungsi ini akan mencatat pelanggaran ke audit_logs dan mengembalikan hasil konflik.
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
      actor_id: actorId ?? reviewerId,
      active_role: 'REVIEWER',
      ip_address: clientIp,
      action_type: 'COI_VIOLATION_BLOCKED',
      target_id: proposalId,
      status_code: 403,
      details: `Penunjukan atau akses penelaahan diblokir otomatis akibat Konflik Kepentingan: ${result.reason}`,
    });
  }

  return result;
}

/**
 * Validasi penunjukan daftar Reviewer (Slot 1, 2, 3) oleh Ka. Pusat PPM:
 * - Memastikan tidak ada reviewer yang melanggar COI.
 * - Memastikan tidak ada reviewer ganda yang ditugaskan pada proposal yang sama.
 * - Memastikan nomor slot berada pada rentang 1 hingga 3.
 */
export async function validateReviewerAssignments(
  proposalId: string,
  assignments: Array<{ reviewer_id: string; reviewer_slot: number }>,
  actorId?: string,
  clientIp = '127.0.0.1'
): Promise<{ isValid: boolean; errors: string[] }> {
  const errors: string[] = [];
  const seenReviewers = new Set<string>();
  const seenSlots = new Set<number>();

  for (const item of assignments) {
    // 1. Validasi slot reviewer (1 - 3)
    if (item.reviewer_slot < 1 || item.reviewer_slot > 3) {
      errors.push(`Slot reviewer ${item.reviewer_slot} tidak valid (harus 1, 2, atau 3).`);
    }

    if (seenSlots.has(item.reviewer_slot)) {
      errors.push(`Slot reviewer ${item.reviewer_slot} ditugaskan lebih dari satu kali.`);
    }
    seenSlots.add(item.reviewer_slot);

    // 2. Validasi duplikasi reviewer pada proposal yang sama
    if (seenReviewers.has(item.reviewer_id)) {
      errors.push(`Penelaah dengan ID '${item.reviewer_id}' ditugaskan pada lebih dari satu slot.`);
    }
    seenReviewers.add(item.reviewer_id);

    // 3. Validasi Konflik Kepentingan (COI)
    const coiResult = await assertNoConflictOfInterest(
      proposalId,
      item.reviewer_id,
      actorId,
      clientIp
    );

    if (coiResult.hasConflict) {
      errors.push(`Penelaah ID '${item.reviewer_id}': ${coiResult.reason}`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Filter Server-Side Penugasan Pereviu (Ketentuan P07 & P08):
 * Mengembalikan HANYA kandidat Pereviu yang memenuhi 3 syarat sekaligus:
 * (a) Memiliki peran REVIEWER, akun aktif & VERIFIED, serta availability_status === 'AKTIF'
 *     (mengecualikan TUGAS_BELAJAR dan NONAKTIF).
 * (b) kelompok_keilmuan cocok dengan proposal.kelompok_keilmuan (jika atribut keilmuan proposal terisi).
 * (c) Bebas Konflik Kepentingan (tidak tercatat sebagai ketua atau anggota tim berdasarkan ID/NIP).
 */
export async function getEligibleReviewersForProposal(proposalId: string): Promise<{
  proposal: {
    id: string;
    judul: string;
    prodi: string;
    kelompok_keilmuan: string | null;
  } | null;
  eligible: ReviewerCandidateInfo[];
  excluded: ExcludedReviewerInfo[];
}> {
  let proposal: any = null;
  let allReviewers: any[] = [];

  try {
    proposal = await prisma.proposal.findUnique({
      where: { id: proposalId },
      select: {
        id: true,
        judul: true,
        prodi: true,
        kelompok_keilmuan: true,
        ketua_id: true,
        ketua: { select: { id: true, nip_npm: true } },
        members: {
          select: {
            user_id: true,
            user: { select: { id: true, nip_npm: true } },
          },
        },
      },
    });

    if (proposal) {
      allReviewers = await prisma.user.findMany({
        where: {
          roles: {
            some: { role: Role.REVIEWER },
          },
        },
        select: {
          id: true,
          nip_npm: true,
          nama_lengkap: true,
          gelar: true,
          jabatan: true,
          prodi: true,
          kelompok_keilmuan: true,
          is_active: true,
          availability_status: true,
          verification_status: true,
        },
        orderBy: { nama_lengkap: 'asc' },
      });
    }
  } catch {
    const mProp = mockStore.proposals.find((p) => p.id === proposalId);
    if (mProp) {
      const ketuaUser = mockStore.users.find((u) => u.id === mProp.ketua_id);
      proposal = {
        ...mProp,
        ketua: ketuaUser ? { id: ketuaUser.id, nip_npm: ketuaUser.nip_npm } : null,
        members: mProp.members.map((m) => {
          const mUser = mockStore.users.find((u) => u.id === m.user_id);
          return {
            user_id: m.user_id,
            user: mUser ? { id: mUser.id, nip_npm: mUser.nip_npm } : null,
          };
        }),
      };
      allReviewers = mockStore.users
        .filter((u) => u.roles.some((r) => r.role === Role.REVIEWER))
        .sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap));
    }
  }

  if (!proposal) {
    return { proposal: null, eligible: [], excluded: [] };
  }

  const teamUserIds = new Set<string>();
  const teamNips = new Set<string>();
  if (proposal.ketua_id) teamUserIds.add(proposal.ketua_id);
  if (proposal.ketua?.nip_npm) teamNips.add(normalizeText(proposal.ketua.nip_npm));

  for (const m of proposal.members || []) {
    if (m.user_id) teamUserIds.add(m.user_id);
    if (m.user?.nip_npm) teamNips.add(normalizeText(m.user.nip_npm));
  }

  const proposalField = normalizeText(proposal.kelompok_keilmuan);
  const eligible: ReviewerCandidateInfo[] = [];
  const excluded: ExcludedReviewerInfo[] = [];

  for (const r of allReviewers) {
    const reasons: string[] = [];
    const availability = r.availability_status || 'AKTIF';
    const verification = r.verification_status || 'VERIFIED';

    // Syarat (a): Aktif, terverifikasi, dan berstatus ketersediaan AKTIF
    if (!r.is_active) {
      reasons.push('Akun tidak aktif');
    }
    if (verification !== 'VERIFIED') {
      reasons.push(`Status verifikasi ${verification}`);
    }
    if (availability !== 'AKTIF') {
      reasons.push(`Status ketersediaan dosen: ${availability}`);
    }

    // Syarat (b): Kesesuaian kelompok_keilmuan
    if (proposalField) {
      const reviewerField = normalizeText(r.kelompok_keilmuan);
      if (!reviewerField || reviewerField !== proposalField) {
        reasons.push(
          `Kelompok keilmuan tidak cocok (Pereviu: '${r.kelompok_keilmuan || '-'}', Proposal: '${proposal.kelompok_keilmuan}')`
        );
      }
    }

    // Syarat (c): Bebas Konflik Kepentingan (ID & NIP)
    const hasCoi =
      teamUserIds.has(r.id) || (r.nip_npm && teamNips.has(normalizeText(r.nip_npm)));
    if (hasCoi) {
      reasons.push('Tercatat pada tim pengusul (Konflik Kepentingan)');
    }

    const baseInfo: ReviewerCandidateInfo = {
      id: r.id,
      nip_npm: r.nip_npm,
      nama_lengkap: r.nama_lengkap,
      gelar: r.gelar ?? null,
      jabatan: r.jabatan ?? null,
      prodi: r.prodi ?? null,
      kelompok_keilmuan: r.kelompok_keilmuan ?? null,
      availability_status: availability,
      verification_status: verification,
    };

    if (reasons.length === 0) {
      eligible.push(baseInfo);
    } else {
      excluded.push({
        ...baseInfo,
        exclusion_reasons: reasons,
      });
    }
  }

  return {
    proposal: {
      id: proposal.id,
      judul: proposal.judul,
      prodi: proposal.prodi,
      kelompok_keilmuan: proposal.kelompok_keilmuan ?? null,
    },
    eligible,
    excluded,
  };
}
