import type {
  JenisDokumenAdministrasi,
  JenisKegiatan,
  ProposalPhase,
  ProposalStatus,
} from '@prisma/client';

export interface SopProposalReviewItem {
  id?: string;
  reviewerSlot: number;
  skorSubstansi: number | null;
  skorMetodologi: number | null;
  skorLuaran: number | null;
  skorTotal: number | null;
  rekomendasiHasil: string | null;
  catatanPenilaian: string | null;
  isLocked: boolean;
  submittedAt: string | null;
  statusVerifikasiRevisi: string;
  catatanVerifikasiRevisi: string | null;
  verifiedRevisiAt: string | null;
  reviewer?: {
    id?: string;
    namaLengkap: string;
    gelar?: string | null;
  } | null;
}

export interface SopProposalItem {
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
  tteNotaDinasAt: string | null;
  disposisiDirekturCatatan: string | null;
  disposisiDirekturAt: string | null;
  jenisDokumenAdministrasi: JenisDokumenAdministrasi | string | null;
  nomorDokumenAdministrasi: string | null;
  dokumenAdministrasiUrl: string | null;
  pengesahanDirekturAt: string | null;
  slaReviuMulaiAt: string | null;
  slaReviuBatasAt: string | null;
  slaRevisiMulaiAt: string | null;
  slaRevisiBatasAt: string | null;
  slaCekRevisiMulaiAt: string | null;
  slaCekRevisiBatasAt: string | null;
  slaPelaksanaanMulaiAt: string | null;
  slaPelaksanaanBatasAt: string | null;
  slaLaporanMulaiAt: string | null;
  slaLaporanBatasAt: string | null;
  diarsipkanAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: 'PENDING' | 'IN_PROGRESS' | 'DONE';
  pemohon?: {
    id?: string;
    namaLengkap: string;
    nip?: string;
    email?: string;
    gelar?: string | null;
    jabatan?: string | null;
  } | null;
  members?: Array<{
    id: string;
    userId?: string;
    peranTim: string;
    user?: {
      namaLengkap: string;
      gelar?: string | null;
      nip?: string;
    };
  }>;
  reviews?: SopProposalReviewItem[];
}

export const SOP_SIX_PHASE_LABELS = [
  '1. Pengajuan & Validasi',
  '2. POK & 3 Pereviu',
  '3. Reviu & Revisi',
  '4. Nota Dinas & Disposisi',
  '5. Sprin/Kepdir & Pelaksanaan',
  '6. Laporan & Arsip',
] as const;

export function getPhaseStepIndex(fase: ProposalPhase | string): number {
  switch (fase) {
    case 'FASE_1_PENGAJUAN_DAN_VALIDASI':
      return 0;
    case 'FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU':
      return 1;
    case 'FASE_3_REVIU_DAN_REVISI':
      return 2;
    case 'FASE_4_NOTA_DINAS_DAN_DISPOSISI':
      return 3;
    case 'FASE_5_ADMINISTRASI_DAN_PELAKSANAAN':
      return 4;
    case 'FASE_6_PELAPORAN_DAN_PENGARSIPAN':
      return 5;
    default:
      return 0;
  }
}

export function getJenisKegiatanLabel(jenis: JenisKegiatan | string): string {
  return jenis === 'PENELITIAN' ? 'Penelitian' : 'Pengabdian kepada Masyarakat (PkM)';
}

export function getAdminDocLabel(jenis: JenisKegiatan | string): string {
  return jenis === 'PENELITIAN' ? 'Surat Perintah (Sprin)' : 'Keputusan Direktur (Kepdir)';
}

export interface StatusBadgeMeta {
  label: string;
  badgeClass: string;
  dotColor: string;
  filterBucket: 'DRAFT' | 'MENUNGGU' | 'REVISI' | 'LOLOS';
}

export function getProposalStatusMeta(status: string): StatusBadgeMeta {
  if (status === 'DRAFT') {
    return {
      label: 'Draft Pemohon',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      dotColor: 'bg-slate-500',
      filterBucket: 'DRAFT',
    };
  }

  if (
    status.startsWith('DIKEMBALIKAN_') ||
    status === 'REVISI_HASIL_REVIU' ||
    status === 'DITOLAK'
  ) {
    const labelMap: Record<string, string> = {
      DIKEMBALIKAN_KAPRODI: 'Revisi Tema (Kaprodi)',
      DIKEMBALIKAN_KELENGKAPAN: 'Lengkapi Berkas (Staf Data)',
      DIKEMBALIKAN_ANGGARAN_POK: 'Anggaran POK Tidak Tersedia',
      REVISI_HASIL_REVIU: 'Revisi Hasil Reviu (3 Hari)',
      DIKEMBALIKAN_NOTA_DINAS: 'Perbaikan Nota Dinas',
      DIKEMBALIKAN_DISPOSISI_DIREKTUR: 'Perbaikan Disposisi Direktur',
      DIKEMBALIKAN_DOKUMEN_ADMIN: 'Perbaikan Draf Sprin/Kepdir',
      DITOLAK: 'Ditolak / Tidak Dilanjutkan',
    };
    return {
      label: labelMap[status] || status,
      badgeClass: 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]',
      dotColor: 'bg-[#BE123C]',
      filterBucket: 'REVISI',
    };
  }

  if (status === 'DALAM_PELAKSANAAN' || status === 'DIARSIPKAN') {
    return {
      label: status === 'DIARSIPKAN' ? 'Diarsipkan (Selesai)' : 'Dalam Pelaksanaan (180 Hari)',
      badgeClass: 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]',
      dotColor: 'bg-[#0F766E]',
      filterBucket: 'LOLOS',
    };
  }

  const pendingLabels: Record<string, string> = {
    MENUNGGU_VALIDASI_KAPRODI: 'Validasi RIP/RIPKM Kaprodi',
    MENUNGGU_VERIFIKASI_KELENGKAPAN: 'Cek Kelengkapan (Staf Data)',
    MENUNGGU_CEK_ANGGARAN_POK: 'Cek Anggaran POK (Sekretaris)',
    MENUNGGU_PENUNJUKAN_REVIEWER: 'Penunjukan 3 Pereviu (Kapus)',
    DALAM_PROSES_REVIU: 'Proses Reviu (10 Hari)',
    MENUNGGU_KOORDINASI_HASIL_REVIU: 'Koordinasi Hasil Reviu',
    MENUNGGU_VERIFIKASI_REVISI: 'Cek Revisi Pereviu (1 Hari)',
    MENUNGGU_DRAF_NOTA_DINAS: 'Susun Draf Nota Dinas',
    MENUNGGU_TTE_NOTA_DINAS: 'Pemeriksaan & TTE Nota Dinas',
    MENUNGGU_DISPOSISI_DIREKTUR: 'Menunggu Disposisi Direktur',
    MENUNGGU_DRAF_DOKUMEN_ADMIN: 'Susun Draf Sprin / Kepdir',
    MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN: 'Periksa Draf Sprin / Kepdir',
    MENUNGGU_PENGESAHAN_DIREKTUR: 'Pengesahan Direktur',
    MENUNGGU_VERIFIKASI_LAPORAN: 'Verifikasi & Arsip Laporan',
  };

  return {
    label: pendingLabels[status] || status,
    badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    dotColor: 'bg-[#B45309]',
    filterBucket: 'MENUNGGU',
  };
}

export function formatSlaCountdown(deadlineIso: string | null | undefined, label: string): string | null {
  if (!deadlineIso) return null;
  const target = new Date(deadlineIso);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - Date.now();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const dateText = target.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  if (diffDays < 0) {
    return `${label}: Lewat ${Math.abs(diffDays)} hari (${dateText})`;
  }
  if (diffDays === 0) {
    return `${label}: Tenggat hari ini (${dateText})`;
  }
  return `${label}: ${diffDays} hari lagi (${dateText})`;
}
