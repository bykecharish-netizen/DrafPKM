import { prisma } from '@/lib/db/prisma';
import type { MasterPegawai } from '@prisma/client';

export const PRODI_OPTIONS = [
  'Rekayasa Kriptografi',
  'Rekayasa Keamanan Siber',
  'Rekayasa Perangkat Keras Kriptografi',
  'Pusat PPM',
] as const;

export const KELOMPOK_KEILMUAN_OPTIONS = [
  'Kriptografi Terapan',
  'Keamanan Jaringan & Sistem',
  'Hardware Security & Embedded Systems',
  'Forensik Digital & Analisis Malware',
  'Manajemen Pertahanan Siber',
  'Tata Kelola & Penjaminan Mutu',
] as const;

/**
 * Mencari data referensi pegawai/dosen di tabel MasterPegawai PostgreSQL.
 */
export async function findMasterPegawaiByNip(nip: string): Promise<MasterPegawai | null> {
  const cleanNip = (nip || '').trim();
  if (!cleanNip) return null;

  return prisma.masterPegawai.findUnique({
    where: { nip: cleanNip },
  });
}

/**
 * Verifikasi kesesuaian NIP + email terhadap MasterPegawai aktif (ASVS V1 & V2).
 */
export async function verifyMasterPegawaiIdentity(
  nip: string,
  email: string
): Promise<{
  valid: boolean;
  pegawai?: MasterPegawai;
  reason?: string;
}> {
  const pegawai = await findMasterPegawaiByNip(nip);
  if (!pegawai) {
    return { valid: false, reason: 'NIP_NOT_FOUND' };
  }
  if (!pegawai.statusAktif) {
    return { valid: false, reason: 'MASTER_INACTIVE' };
  }
  if (!pegawai.isDosen) {
    return { valid: false, reason: 'NOT_DOSEN' };
  }
  if (pegawai.email.toLowerCase() !== email.trim().toLowerCase()) {
    return { valid: false, reason: 'EMAIL_MISMATCH' };
  }

  return { valid: true, pegawai };
}

export interface ApplicantIdentitySnapshot {
  snapshotNama: string;
  snapshotGelar: string | null;
  snapshotNip: string;
  snapshotEmail: string;
  snapshotJabatan: string | null;
  snapshotProdi: string;
  snapshotKelompokKeilmuan: string | null;
  snapshotNoHp: string | null;
}

/**
 * Mengambil profil identitas read-only pengguna aktif untuk auto-fill form proposal
 * tanpa memungkinkan manipulasi client-side (ASVS v5.0.0 V2).
 */
export async function getReadOnlyApplicantProfile(userId: string) {
  if (!userId) return null;

  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      nip: true,
      email: true,
      namaLengkap: true,
      gelar: true,
      jabatan: true,
      prodi: true,
      kelompokKeilmuan: true,
      noHp: true,
    },
  });
}

/**
 * Membangun snapshot identitas pengusul langsung dari database (User + fallback MasterPegawai)
 * saat proposal diajukan atau dikloning. Nilai dari body client WAJIB diabaikan.
 */
export async function buildApplicantSnapshot(
  userId: string,
  overrideKelompok?: string | null
): Promise<ApplicantIdentitySnapshot> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { masterPegawai: true },
  });

  if (!user) {
    throw new Error('Identitas pengguna tidak ditemukan di basis data.');
  }

  const master = user.masterPegawai;

  return {
    snapshotNama: user.namaLengkap || master?.namaLengkap || '-',
    snapshotGelar: user.gelar ?? master?.gelar ?? null,
    snapshotNip: user.nip || master?.nip || '-',
    snapshotEmail: user.email || master?.email || '-',
    snapshotJabatan: user.jabatan ?? master?.jabatan ?? null,
    snapshotProdi: user.prodi || master?.prodi || 'Pusat PPM',
    snapshotKelompokKeilmuan:
      overrideKelompok ?? user.kelompokKeilmuan ?? master?.kelompokKeilmuan ?? null,
    snapshotNoHp: user.noHp ?? null,
  };
}
