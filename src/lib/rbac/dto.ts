import { z } from 'zod';
import {
  AvailabilityStatus,
  JenisKegiatan,
  ProposalPhase,
  ProposalStatus,
  Role,
  VerificationStatus,
} from '@prisma/client';

// ============================================================================
// 1. Zod Allowlist Schemas (.strict() — Anti-Mass Assignment / ASVS V5)
// ============================================================================

export const uuidParamSchema = z.string().uuid('Format ID tidak valid');

export const proposalMemberInputSchema = z
  .object({
    userId: z.string().uuid('ID anggota tim harus berformat UUID'),
    peranTim: z.string().trim().min(2, 'Peran tim minimal 2 karakter').max(100),
  })
  .strict();

export const createProposalSchema = z
  .object({
    judul: z
      .string()
      .trim()
      .min(5, 'Judul proposal minimal 5 karakter')
      .max(500, 'Judul proposal maksimal 500 karakter'),
    jenisKegiatan: z.nativeEnum(JenisKegiatan, {
      message: 'Jenis kegiatan wajib PENELITIAN atau PENGABDIAN_MASYARAKAT',
    }),
    skema: z.string().trim().min(2).max(150).optional(),
    kelompokKeilmuan: z.string().trim().min(2).max(150).optional(),
    lokasiMitra: z.string().trim().min(2).max(200).optional(),
    ringkasanDasar: z.string().trim().max(2500).optional(),
    clonedFromProposalId: z.string().uuid('ID proposal sumber tidak valid').optional(),
    izinPrinsipAtasan: z.boolean().default(false),
    izinPrinsipNomor: z.string().trim().min(2).max(100).optional(),
    isDraft: z.boolean().optional().default(false),
    anggota: z.array(proposalMemberInputSchema).max(10).optional().default([]),
  })
  .strict()
  .refine((data) => data.isDraft || data.izinPrinsipAtasan === true, {
    message: 'Konfirmasi izin prinsip atasan langsung wajib disetujui sebelum mengajukan proposal',
    path: ['izinPrinsipAtasan'],
  });

export const cloneProposalSchema = z
  .object({
    sourceProposalId: z.string().uuid('ID proposal sumber harus berformat UUID'),
  })
  .strict();

export const pegawaiDirectoryQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional().default(''),
    limit: z.coerce.number().int().min(1).max(20).optional().default(20),
  })
  .strict();

export const updateProposalSchema = z
  .object({
    judul: z.string().trim().min(5).max(500).optional(),
    jenisKegiatan: z.nativeEnum(JenisKegiatan).optional(),
    skema: z.string().trim().min(2).max(150).optional(),
    kelompokKeilmuan: z.string().trim().min(2).max(150).optional(),
    lokasiMitra: z.string().trim().min(2).max(200).optional(),
    ringkasanDasar: z.string().trim().max(2500).optional(),
    izinPrinsipAtasan: z.boolean().optional(),
    izinPrinsipNomor: z.string().trim().min(2).max(100).optional(),
    catatanRevisi: z.string().trim().max(1500).optional(),
    submit: z.boolean().optional().default(false),
    anggota: z.array(proposalMemberInputSchema).max(10).optional(),
  })
  .strict();

export const kaprodiValidateRipSchema = z
  .object({
    approved: z.boolean(),
    kesesuaianRipRipkm: z.boolean(),
    catatan: z
      .string()
      .trim()
      .min(3, 'Catatan validasi RIP/RIPKM minimal 3 karakter')
      .max(1500),
    password: z.string().min(1).max(128).optional(),
  })
  .strict();

export const stafVerifyCompletenessSchema = z
  .object({
    complete: z.boolean(),
    nomorProposal: z.string().trim().min(5).max(60).optional(),
    catatan: z.string().trim().max(1500).optional(),
  })
  .strict();

export const sekretarisPokSchema = z
  .object({
    available: z.boolean(),
    paguAnggaran: z.number().nonnegative().max(10_000_000_000).optional(),
    catatan: z.string().trim().max(1500).optional(),
  })
  .strict();

export const kapusDecisionSchema = z
  .object({
    approved: z.boolean(),
    catatan: z.string().trim().max(1500).optional(),
    password: z.string().min(1).max(128).optional(),
  })
  .strict();

export const assignReviewersSchema = z
  .object({
    assignments: z
      .array(
        z
          .object({
            reviewerId: z.string().uuid('ID pereviu harus berupa UUID valid'),
            reviewerSlot: z.number().int().min(1).max(3),
          })
          .strict()
      )
      .length(3, 'Kapus PPM wajib menunjuk tepat 3 orang Pereviu Internal aktif'),
    skPenunjukan: z.string().trim().min(3).max(100).optional(),
  })
  .strict();

export const submitReviewSchema = z
  .object({
    skorSubstansi: z.number().min(0).max(100),
    skorMetodologi: z.number().min(0).max(100),
    skorLuaran: z.number().min(0).max(100),
    rekomendasiHasil: z.enum(['DITERIMA', 'REVISI', 'DITOLAK']),
    catatanPenilaian: z
      .string()
      .trim()
      .min(5, 'Catatan penilaian minimal 5 karakter')
      .max(5000),
    isLocked: z.boolean().default(false),
    password: z.string().min(1).max(128).optional(),
  })
  .strict();

export const verifyRevisionSchema = z
  .object({
    statusVerifikasi: z.enum(['DISETUJUI', 'PERLU_PERBAIKAN_ULANG']),
    catatanVerifikasi: z.string().trim().min(3).max(2000),
  })
  .strict();

export const sekretarisCoordinateReviewSchema = z
  .object({
    decision: z.enum(['MINTA_REVISI_PEMOHON', 'TERUSKAN_NOTA_DINAS', 'TOLAK']),
    catatan: z.string().trim().max(2000).optional(),
  })
  .strict();

export const notaDinasActionSchema = z
  .object({
    action: z.enum(['SUBMIT_DRAFT', 'SIGN_TTE', 'RETURN_DRAFT', 'FORWARD_DIREKTUR']),
    nomorNotaDinas: z.string().trim().min(3).max(80).optional(),
    catatan: z.string().trim().max(1500).optional(),
    password: z.string().min(1).max(128).optional(),
  })
  .strict();

export const direkturDisposisiSchema = z
  .object({
    decision: z.enum(['SETUJUI_DISPOSISI', 'KEMBALIKAN_PERBAIKAN', 'TOLAK']),
    catatan: z.string().trim().min(3, 'Catatan disposisi wajib diisi').max(2000),
    password: z.string().min(1, 'Konfirmasi kata sandi wajib diisi').max(128),
  })
  .strict();

export const dokumenAdminActionSchema = z
  .object({
    action: z.enum(['SUBMIT_DRAFT', 'APPROVE_DRAFT', 'RETURN_DRAFT', 'SIGN_ADMIN_DOC']),
    nomorDokumenAdministrasi: z.string().trim().min(3).max(80).optional(),
    catatan: z.string().trim().max(1500).optional(),
    password: z.string().min(1).max(128).optional(),
  })
  .strict();

export const archiveReportSchema = z
  .object({
    approved: z.boolean(),
    catatan: z.string().trim().max(1500).optional(),
  })
  .strict();

export const userSelfUpdateSchema = z
  .object({
    noHp: z
      .string()
      .trim()
      .regex(/^(08|\+628|628)[0-9]{8,12}$/, 'Format nomor HP tidak valid')
      .optional(),
    kelompokKeilmuan: z
      .string()
      .trim()
      .min(2, 'Kelompok keilmuan minimal 2 karakter')
      .max(150, 'Kelompok keilmuan maksimal 150 karakter')
      .optional(),
  })
  .strict()
  .refine((data) => data.noHp !== undefined || data.kelompokKeilmuan !== undefined, {
    message: 'Minimal satu field non-kritis (noHp atau kelompokKeilmuan) wajib diisi.',
  });

export const adminRoleAssignmentSchema = z
  .object({
    role: z.nativeEnum(Role),
    skPenunjukan: z.string().trim().min(3).max(100).nullable().optional(),
  })
  .strict();

export const adminManageUserSchema = z
  .object({
    verificationStatus: z.nativeEnum(VerificationStatus).optional(),
    availabilityStatus: z.nativeEnum(AvailabilityStatus).optional(),
    kelompokKeilmuan: z.string().trim().min(2).max(150).nullable().optional(),
    jabatan: z.string().trim().min(2).max(150).nullable().optional(),
    prodi: z.string().trim().min(2).max(120).nullable().optional(),
    isActive: z.boolean().optional(),
    roles: z
      .array(z.union([z.nativeEnum(Role), adminRoleAssignmentSchema]))
      .min(1, 'Pengguna wajib memiliki minimal satu peran')
      .optional(),
  })
  .strict();

// ============================================================================
// 2. DTO Sanitasi Output JSON Minimal (Anti-BOPLA & Blind Review)
// ============================================================================

export interface SanitizedProposalOutput {
  id: string;
  nomorProposal: string | null;
  judul: string;
  jenisKegiatan: JenisKegiatan;
  skema: string | null;
  tahunAnggaran: number;
  fase: ProposalPhase;
  status: ProposalStatus;
  prodi: string;
  kelompokKeilmuan: string | null;
  lokasiMitra: string | null;
  ringkasanDasar: string | null;
  clonedFromProposalId: string | null;
  snapshotNama: string | null;
  snapshotGelar: string | null;
  snapshotNip: string | null;
  snapshotEmail: string | null;
  snapshotJabatan: string | null;
  snapshotProdi: string | null;
  snapshotKelompokKeilmuan: string | null;
  snapshotNoHp: string | null;
  fileUrl: string;
  laporanAkhirUrl: string | null;
  izinPrinsipAtasan: boolean;
  izinPrinsipNomor: string | null;
  kesesuaianRipRipkm: boolean | null;
  catatanKaprodi: string | null;
  kelengkapanBerkasValid: boolean | null;
  catatanKelengkapan: string | null;
  statusAnggaranPok: string;
  paguAnggaran: number | string | null;
  catatanAnggaranPok: string | null;
  skorRataRata: number | null;
  nomorNotaDinas: string | null;
  notaDinasUrl: string | null;
  tteNotaDinasAt: Date | string | null;
  disposisiDirekturCatatan: string | null;
  disposisiDirekturAt: Date | string | null;
  jenisDokumenAdministrasi: string | null;
  nomorDokumenAdministrasi: string | null;
  dokumenAdministrasiUrl: string | null;
  pengesahanDirekturAt: Date | string | null;
  slaReviuMulaiAt: Date | string | null;
  slaReviuBatasAt: Date | string | null;
  slaRevisiMulaiAt: Date | string | null;
  slaRevisiBatasAt: Date | string | null;
  slaCekRevisiMulaiAt: Date | string | null;
  slaCekRevisiBatasAt: Date | string | null;
  slaPelaksanaanMulaiAt: Date | string | null;
  slaPelaksanaanBatasAt: Date | string | null;
  slaLaporanMulaiAt: Date | string | null;
  slaLaporanBatasAt: Date | string | null;
  diarsipkanAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  pemohon?: {
    id?: string;
    namaLengkap: string;
    nip?: string;
    email?: string;
    gelar?: string | null;
    jabatan?: string | null;
    prodi?: string | null;
  } | null;
  members?: Array<{
    id: string;
    userId?: string;
    peranTim: string;
    user?: {
      namaLengkap: string;
      gelar?: string | null;
      nip?: string;
      prodi?: string | null;
    };
  }>;
  reviews?: Array<{
    id?: string;
    reviewerSlot: number;
    skorSubstansi: number | null;
    skorMetodologi: number | null;
    skorLuaran: number | null;
    skorTotal: number | null;
    rekomendasiHasil: string | null;
    catatanPenilaian: string | null;
    isLocked: boolean;
    submittedAt: Date | string | null;
    statusVerifikasiRevisi: string;
    catatanVerifikasiRevisi: string | null;
    verifiedRevisiAt: Date | string | null;
    reviewer?: {
      id?: string;
      namaLengkap: string;
      gelar?: string | null;
    } | null;
  }>;
}

const POST_REVIEW_PHASES = new Set<ProposalPhase>([
  ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN,
  ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN,
]);

const PEMOHON_VISIBLE_REVIEW_STATUSES = new Set<ProposalStatus>([
  ProposalStatus.REVISI_HASIL_REVIU,
  ProposalStatus.MENUNGGU_VERIFIKASI_REVISI,
  ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS,
  ProposalStatus.MENUNGGU_TTE_NOTA_DINAS,
  ProposalStatus.MENUNGGU_DISPOSISI_DIREKTUR,
  ProposalStatus.DIKEMBALIKAN_DISPOSISI_DIREKTUR,
  ProposalStatus.MENUNGGU_DRAF_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN,
  ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
  ProposalStatus.DALAM_PELAKSANAAN,
  ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
  ProposalStatus.DIARSIPKAN,
  ProposalStatus.DITOLAK,
]);

export interface ProposalDtoMemberInput {
  id: string;
  userId?: string;
  peranTim: string;
  user?: {
    namaLengkap: string;
    gelar?: string | null;
    nip?: string;
    prodi?: string | null;
  } | null;
}

export interface ProposalDtoReviewInput {
  id?: string;
  reviewerId?: string;
  reviewerSlot: number;
  skorSubstansi?: number | null;
  skorMetodologi?: number | null;
  skorLuaran?: number | null;
  skorTotal?: number | null;
  rekomendasiHasil?: string | null;
  catatanPenilaian?: string | null;
  isLocked?: boolean | null;
  submittedAt?: Date | string | null;
  statusVerifikasiRevisi: string;
  catatanVerifikasiRevisi?: string | null;
  verifiedRevisiAt?: Date | string | null;
  reviewer?: {
    id?: string;
    namaLengkap: string;
    gelar?: string | null;
  } | null;
}

export interface ProposalDtoInput {
  id: string;
  nomorProposal?: string | null;
  judul: string;
  jenisKegiatan: JenisKegiatan | string;
  skema?: string | null;
  tahunAnggaran?: number;
  fase: ProposalPhase | string;
  status: ProposalStatus | string;
  prodi: string;
  kelompokKeilmuan?: string | null;
  lokasiMitra?: string | null;
  ringkasanDasar?: string | null;
  clonedFromProposalId?: string | null;
  snapshotNama?: string | null;
  snapshotGelar?: string | null;
  snapshotNip?: string | null;
  snapshotEmail?: string | null;
  snapshotJabatan?: string | null;
  snapshotProdi?: string | null;
  snapshotKelompokKeilmuan?: string | null;
  snapshotNoHp?: string | null;
  fileUrl: string;
  sanitizedFileUrl?: string | null;
  laporanAkhirUrl?: string | null;
  izinPrinsipAtasan?: boolean;
  izinPrinsipNomor?: string | null;
  kesesuaianRipRipkm?: boolean | null;
  catatanKaprodi?: string | null;
  kelengkapanBerkasValid?: boolean | null;
  catatanKelengkapan?: string | null;
  statusAnggaranPok?: string;
  paguAnggaran?: number | string | { toString(): string } | null;
  catatanAnggaranPok?: string | null;
  skorRataRata?: number | null;
  nomorNotaDinas?: string | null;
  notaDinasUrl?: string | null;
  tteNotaDinasAt?: Date | string | null;
  disposisiDirekturCatatan?: string | null;
  disposisiDirekturAt?: Date | string | null;
  jenisDokumenAdministrasi?: string | null;
  nomorDokumenAdministrasi?: string | null;
  dokumenAdministrasiUrl?: string | null;
  pengesahanDirekturAt?: Date | string | null;
  slaReviuMulaiAt?: Date | string | null;
  slaReviuBatasAt?: Date | string | null;
  slaRevisiMulaiAt?: Date | string | null;
  slaRevisiBatasAt?: Date | string | null;
  slaCekRevisiMulaiAt?: Date | string | null;
  slaCekRevisiBatasAt?: Date | string | null;
  slaPelaksanaanMulaiAt?: Date | string | null;
  slaPelaksanaanBatasAt?: Date | string | null;
  slaLaporanMulaiAt?: Date | string | null;
  slaLaporanBatasAt?: Date | string | null;
  diarsipkanAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt?: Date | string;
  pemohon?: {
    id?: string;
    namaLengkap: string;
    nip?: string;
    email?: string;
    gelar?: string | null;
    jabatan?: string | null;
    prodi?: string | null;
  } | null;
  members?: ProposalDtoMemberInput[];
  reviews?: ProposalDtoReviewInput[];
}

export function sanitizeProposalDto(
  proposal: ProposalDtoInput,
  activeRole: Role,
  currentUserId: string
): SanitizedProposalOutput {
  if (!proposal) return proposal as unknown as SanitizedProposalOutput;

  const isReviewer = activeRole === Role.REVIEWER;
  const isBlindReview =
    isReviewer && !POST_REVIEW_PHASES.has(proposal.fase as ProposalPhase);

  const effectiveFileUrl =
    isBlindReview && proposal.sanitizedFileUrl
      ? proposal.sanitizedFileUrl
      : proposal.fileUrl;

  const sanitizedPemohon = proposal.pemohon
    ? {
        id: isBlindReview ? undefined : proposal.pemohon.id,
        namaLengkap: isBlindReview
          ? '[PENELAAHAN ANONIM]'
          : proposal.snapshotNama || proposal.pemohon.namaLengkap,
        nip: isBlindReview ? undefined : proposal.snapshotNip || proposal.pemohon.nip,
        email: isBlindReview ? undefined : proposal.snapshotEmail || proposal.pemohon.email,
        gelar: isBlindReview ? null : proposal.snapshotGelar ?? proposal.pemohon.gelar ?? null,
        jabatan: isBlindReview ? null : proposal.snapshotJabatan ?? proposal.pemohon.jabatan ?? null,
        prodi: isBlindReview ? null : proposal.snapshotProdi ?? proposal.pemohon.prodi ?? proposal.prodi,
      }
    : null;

  const sanitizedMembers = Array.isArray(proposal.members)
    ? isBlindReview
      ? []
      : proposal.members.map((m) => ({
          id: m.id,
          userId: m.userId,
          peranTim: m.peranTim,
          user: m.user
            ? {
                namaLengkap: m.user.namaLengkap,
                gelar: m.user.gelar ?? null,
                nip: m.user.nip,
                prodi: m.user.prodi ?? null,
              }
            : undefined,
        }))
    : undefined;

  let sanitizedReviews: SanitizedProposalOutput['reviews'];
  if (Array.isArray(proposal.reviews)) {
    if (isReviewer) {
      // Blind review: sembunyikan skor, catatan, & identitas 2 pereviu lainnya
      sanitizedReviews = proposal.reviews
        .filter((r) => r.reviewerId === currentUserId)
        .map((r) => ({
          id: r.id,
          reviewerSlot: r.reviewerSlot,
          skorSubstansi: r.skorSubstansi ?? null,
          skorMetodologi: r.skorMetodologi ?? null,
          skorLuaran: r.skorLuaran ?? null,
          skorTotal: r.skorTotal ?? null,
          rekomendasiHasil: r.rekomendasiHasil ?? null,
          catatanPenilaian: r.catatanPenilaian ?? null,
          isLocked: Boolean(r.isLocked),
          submittedAt: r.submittedAt ?? null,
          statusVerifikasiRevisi: r.statusVerifikasiRevisi,
          catatanVerifikasiRevisi: r.catatanVerifikasiRevisi ?? null,
          verifiedRevisiAt: r.verifiedRevisiAt ?? null,
          reviewer: r.reviewer
            ? {
                id: r.reviewer.id,
                namaLengkap: r.reviewer.namaLengkap,
                gelar: r.reviewer.gelar ?? null,
              }
            : null,
        }));
    } else if (activeRole === Role.PEMOHON) {
      if (PEMOHON_VISIBLE_REVIEW_STATUSES.has(proposal.status as ProposalStatus)) {
        sanitizedReviews = proposal.reviews.map((r) => ({
          reviewerSlot: r.reviewerSlot,
          skorSubstansi: r.skorSubstansi ?? null,
          skorMetodologi: r.skorMetodologi ?? null,
          skorLuaran: r.skorLuaran ?? null,
          skorTotal: r.skorTotal ?? null,
          rekomendasiHasil: r.rekomendasiHasil ?? null,
          catatanPenilaian: r.catatanPenilaian ?? null,
          isLocked: Boolean(r.isLocked),
          submittedAt: r.submittedAt ?? null,
          statusVerifikasiRevisi: r.statusVerifikasiRevisi,
          catatanVerifikasiRevisi: r.catatanVerifikasiRevisi ?? null,
          verifiedRevisiAt: r.verifiedRevisiAt ?? null,
          reviewer: null, // Identitas 3 pereviu dirahasiakan terhadap pemohon
        }));
      } else {
        sanitizedReviews = [];
      }
    } else {
      sanitizedReviews = proposal.reviews.map((r) => ({
        id: r.id,
        reviewerSlot: r.reviewerSlot,
        skorSubstansi: r.skorSubstansi ?? null,
        skorMetodologi: r.skorMetodologi ?? null,
        skorLuaran: r.skorLuaran ?? null,
        skorTotal: r.skorTotal ?? null,
        rekomendasiHasil: r.rekomendasiHasil ?? null,
        catatanPenilaian: r.catatanPenilaian ?? null,
        isLocked: Boolean(r.isLocked),
        submittedAt: r.submittedAt ?? null,
        statusVerifikasiRevisi: r.statusVerifikasiRevisi,
        catatanVerifikasiRevisi: r.catatanVerifikasiRevisi ?? null,
        verifiedRevisiAt: r.verifiedRevisiAt ?? null,
        reviewer: r.reviewer
          ? {
              id: r.reviewer.id,
              namaLengkap: r.reviewer.namaLengkap,
              gelar: r.reviewer.gelar ?? null,
            }
          : null,
      }));
    }
  }

  // Pada mode blind review, sembunyikan informasi anggaran POK, nomor izin prinsip,
  // serta Nota Dinas yang tidak relevan dengan tugas pereviu
  return {
    id: proposal.id,
    nomorProposal: proposal.nomorProposal ?? null,
    judul: proposal.judul,
    jenisKegiatan: proposal.jenisKegiatan as JenisKegiatan,
    skema: proposal.skema ?? null,
    tahunAnggaran: proposal.tahunAnggaran ?? new Date().getFullYear(),
    fase: proposal.fase as ProposalPhase,
    status: proposal.status as ProposalStatus,
    prodi: proposal.prodi,
    kelompokKeilmuan: proposal.kelompokKeilmuan ?? null,
    lokasiMitra: isBlindReview ? null : proposal.lokasiMitra ?? null,
    ringkasanDasar: proposal.ringkasanDasar ?? null,
    clonedFromProposalId: isBlindReview ? null : proposal.clonedFromProposalId ?? null,
    snapshotNama: isBlindReview ? null : proposal.snapshotNama ?? proposal.pemohon?.namaLengkap ?? null,
    snapshotGelar: isBlindReview ? null : proposal.snapshotGelar ?? proposal.pemohon?.gelar ?? null,
    snapshotNip: isBlindReview ? null : proposal.snapshotNip ?? proposal.pemohon?.nip ?? null,
    snapshotEmail: isBlindReview ? null : proposal.snapshotEmail ?? proposal.pemohon?.email ?? null,
    snapshotJabatan: isBlindReview ? null : proposal.snapshotJabatan ?? proposal.pemohon?.jabatan ?? null,
    snapshotProdi: isBlindReview ? null : proposal.snapshotProdi ?? proposal.prodi,
    snapshotKelompokKeilmuan: isBlindReview
      ? null
      : proposal.snapshotKelompokKeilmuan ?? proposal.kelompokKeilmuan ?? null,
    snapshotNoHp: isBlindReview ? null : proposal.snapshotNoHp ?? null,
    fileUrl: effectiveFileUrl,
    laporanAkhirUrl: isBlindReview ? null : proposal.laporanAkhirUrl ?? null,
    izinPrinsipAtasan: Boolean(proposal.izinPrinsipAtasan),
    izinPrinsipNomor: isBlindReview ? null : proposal.izinPrinsipNomor ?? null,
    kesesuaianRipRipkm: proposal.kesesuaianRipRipkm ?? null,
    catatanKaprodi: isBlindReview ? null : proposal.catatanKaprodi ?? null,
    kelengkapanBerkasValid: proposal.kelengkapanBerkasValid ?? null,
    catatanKelengkapan: isBlindReview ? null : proposal.catatanKelengkapan ?? null,
    statusAnggaranPok: isReviewer ? 'TERVERIFIKASI' : proposal.statusAnggaranPok ?? 'BELUM_DICEK',
    paguAnggaran: isReviewer
      ? null
      : proposal.paguAnggaran != null
      ? Number(proposal.paguAnggaran)
      : null,
    catatanAnggaranPok: isReviewer ? null : proposal.catatanAnggaranPok ?? null,
    skorRataRata: isReviewer ? null : proposal.skorRataRata ?? null,
    nomorNotaDinas: isReviewer ? null : proposal.nomorNotaDinas ?? null,
    notaDinasUrl: isReviewer ? null : proposal.notaDinasUrl ?? null,
    tteNotaDinasAt: isReviewer ? null : proposal.tteNotaDinasAt ?? null,
    disposisiDirekturCatatan: isReviewer ? null : proposal.disposisiDirekturCatatan ?? null,
    disposisiDirekturAt: isReviewer ? null : proposal.disposisiDirekturAt ?? null,
    jenisDokumenAdministrasi: isReviewer ? null : proposal.jenisDokumenAdministrasi ?? null,
    nomorDokumenAdministrasi: isReviewer ? null : proposal.nomorDokumenAdministrasi ?? null,
    dokumenAdministrasiUrl: isReviewer ? null : proposal.dokumenAdministrasiUrl ?? null,
    pengesahanDirekturAt: isReviewer ? null : proposal.pengesahanDirekturAt ?? null,
    slaReviuMulaiAt: proposal.slaReviuMulaiAt ?? null,
    slaReviuBatasAt: proposal.slaReviuBatasAt ?? null,
    slaRevisiMulaiAt: proposal.slaRevisiMulaiAt ?? null,
    slaRevisiBatasAt: proposal.slaRevisiBatasAt ?? null,
    slaCekRevisiMulaiAt: proposal.slaCekRevisiMulaiAt ?? null,
    slaCekRevisiBatasAt: proposal.slaCekRevisiBatasAt ?? null,
    slaPelaksanaanMulaiAt: isReviewer ? null : proposal.slaPelaksanaanMulaiAt ?? null,
    slaPelaksanaanBatasAt: isReviewer ? null : proposal.slaPelaksanaanBatasAt ?? null,
    slaLaporanMulaiAt: isReviewer ? null : proposal.slaLaporanMulaiAt ?? null,
    slaLaporanBatasAt: isReviewer ? null : proposal.slaLaporanBatasAt ?? null,
    diarsipkanAt: proposal.diarsipkanAt ?? null,
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt ?? proposal.createdAt,
    pemohon: sanitizedPemohon,
    members: sanitizedMembers,
    reviews: sanitizedReviews,
  };
}

export function sanitizeProposalListDto(
  proposals: ProposalDtoInput[],
  activeRole: Role,
  currentUserId: string
): SanitizedProposalOutput[] {
  if (!Array.isArray(proposals)) return [];
  return proposals.map((p) => sanitizeProposalDto(p, activeRole, currentUserId));
}
