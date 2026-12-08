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
