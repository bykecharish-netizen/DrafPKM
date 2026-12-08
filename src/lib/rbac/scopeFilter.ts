import { Prisma, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import type { SessionWithUser } from '@/lib/auth/session';
import { logAuditEvent } from '@/lib/security/audit';

export const STATUS_PASCA_KAPRODI: ProposalStatus[] = [
  ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN,
  ProposalStatus.DIKEMBALIKAN_KELENGKAPAN,
  ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK,
  ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK,
  ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER,
  ProposalStatus.DALAM_PROSES_REVIU,
  ProposalStatus.MENUNGGU_KOORDINASI_HASIL_REVIU,
  ProposalStatus.REVISI_HASIL_REVIU,
  ProposalStatus.MENUNGGU_VERIFIKASI_REVISI,
  ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS,
  ProposalStatus.MENUNGGU_TTE_NOTA_DINAS,
  ProposalStatus.DIKEMBALIKAN_NOTA_DINAS,
  ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
  ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
  ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
  ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
  ProposalStatus.DALAM_PELAKSANAAN,
  ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
  ProposalStatus.DIARSIPKAN,
  ProposalStatus.DITOLAK,
];

export const STATUS_PASCA_KELENGKAPAN: ProposalStatus[] = STATUS_PASCA_KAPRODI.filter(
  (s) =>
    s !== ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN &&
    s !== ProposalStatus.DIKEMBALIKAN_KELENGKAPAN
);

export const STATUS_PASCA_POK: ProposalStatus[] = STATUS_PASCA_KELENGKAPAN.filter(
  (s) =>
    s !== ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK &&
    s !== ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK
);

export const STATUS_NOTA_DINAS_DAN_LANJUTAN: ProposalStatus[] = [
  ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS,
  ProposalStatus.MENUNGGU_TTE_NOTA_DINAS,
  ProposalStatus.DIKEMBALIKAN_NOTA_DINAS,
  ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
  ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
  ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
  ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
  ProposalStatus.DALAM_PELAKSANAAN,
  ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
  ProposalStatus.DIARSIPKAN,
];

export const STATUS_DIREKTUR_DISPOSISI_DAN_LANJUTAN: ProposalStatus[] = [
  ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
  ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
  ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
  ProposalStatus.DIKEMBALIKAN_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
  ProposalStatus.DALAM_PELAKSANAAN,
  ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
  ProposalStatus.DIARSIPKAN,
];

/**
 * Menghasilkan klausa WHERE Prisma sisi server berdasarkan activeRole (Anti-IDOR / ASVS V1):
 * - PEMOHON: hanya proposal miliknya sendiri (sebagai pemohon atau anggota tim).
 * - KAPRODI: hanya proposal dari prodi miliknya.
 * - REVIEWER: hanya proposal yang ditugaskan kepadanya di ProposalReviewer (dan bebas CoI).
 * - STAF_DATA_PPM, SEKRETARIS_PPM, KAPUS_PPM, ADMIN_UMUM_PPM: hanya proposal yang sudah
 *   lolos tahap Kaprodi sesuai antrean kerja masing-masing peran.
 * - DIREKTUR: hanya proposal yang telah dilengkapi Nota Dinas ber-TTE Kapus PPM atau
 *   laporan akhir yang telah diarsipkan untuk disampaikan ke Direktur.
 */
export function getProposalScopeFilter(
  session: SessionWithUser,
  extraWhere?: Prisma.ProposalWhereInput
): Prisma.ProposalWhereInput {
  const activeRole = session.activeRole;
  const userId = session.user.id;
  const userProdi = session.user.prodi;

  let roleFilter: Prisma.ProposalWhereInput;

  switch (activeRole) {
    case Role.PEMOHON:
      roleFilter = {
        OR: [{ pemohonId: userId }, { members: { some: { userId } } }],
      };
      break;

    case Role.KAPRODI:
      roleFilter = {
        prodi: userProdi && userProdi.trim() !== '' ? userProdi : '___UNASSIGNED_PRODI___',
      };
      break;

    case Role.REVIEWER:
      roleFilter = {
        AND: [
          { reviews: { some: { reviewerId: userId } } },
          { pemohonId: { not: userId } },
          { members: { none: { userId } } },
        ],
      };
      break;

    case Role.STAF_DATA_PPM:
      roleFilter = {
        status: { in: STATUS_PASCA_KAPRODI },
      };
      break;

    case Role.SEKRETARIS_PPM:
      roleFilter = {
        status: { in: STATUS_PASCA_KELENGKAPAN },
      };
      break;

    case Role.KAPUS_PPM:
      roleFilter = {
        status: { in: STATUS_PASCA_POK },
      };
      break;

    case Role.ADMIN_UMUM_PPM:
      roleFilter = {
        status: { in: STATUS_NOTA_DINAS_DAN_LANJUTAN },
      };
      break;

    case Role.DIREKTUR:
      roleFilter = {
        OR: [
          {
            AND: [
              { nomorNotaDinas: { not: null } },
              { tteNotaDinasAt: { not: null } },
              { status: { in: STATUS_DIREKTUR_DISPOSISI_DAN_LANJUTAN } },
            ],
          },
          {
            status: ProposalStatus.DIARSIPKAN,
            laporanAkhirUrl: { not: null },
          },
        ],
      };
      break;

    default:
      roleFilter = { id: '___FORBIDDEN_SCOPE___' };
      break;
  }

  if (!extraWhere || Object.keys(extraWhere).length === 0) {
    return roleFilter;
  }

  return {
    AND: [roleFilter, extraWhere],
  };
}

/**
 * Memeriksa apakah proposal berada dalam lingkup hak akses peran aktif saat ini.
 */
export async function isProposalInScope(
  proposalId: string,
  session: SessionWithUser
): Promise<boolean> {
  if (!proposalId) return false;
  try {
    const scopedWhere = getProposalScopeFilter(session, { id: proposalId });
    const count = await prisma.proposal.count({
      where: scopedWhere,
    });
    return count > 0;
  } catch {
    return false;
  }
}

/**
 * Guard akses objek proposal; mencatat pelanggaran IDOR/BOLA ke AuditLog jika di luar cakupan.
 */
export async function assertProposalInScope(
  proposalId: string,
  session: SessionWithUser,
  actionContext = 'ACCESS_PROPOSAL',
  clientIp = '127.0.0.1'
): Promise<boolean> {
  const allowed = await isProposalInScope(proposalId, session);

  if (!allowed) {
    await logAuditEvent({
      actorId: session.user.id,
      activeRole: session.activeRole,
      action: 'IDOR_ACCESS_BLOCKED',
      targetType: 'PROPOSAL',
      targetId: proposalId,
      metadata: {
        actionContext,
        activeRole: session.activeRole,
      },
      ipAddress: clientIp,
    });
    return false;
  }

  return true;
}
