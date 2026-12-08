export function formatRoleLabel(role: string): string {
  switch (role) {
    case 'PEMOHON':
      return 'Pemohon';
    case 'KAPRODI':
      return 'Kaprodi';
    case 'STAF_DATA_PPM':
      return 'Staf Data PPM';
    case 'SEKRETARIS_PPM':
      return 'Sekretaris PPM';
    case 'KAPUS_PPM':
      return 'Kepala Pusat PPM';
    case 'ADMIN_UMUM_PPM':
      return 'Admin Umum PPM';
    case 'REVIEWER':
      return 'Pereviu Internal';
    case 'DIREKTUR':
      return 'Direktur';
    default:
      return role;
  }
}

export function getRoleScopeLabel(role: string): string {
  switch (role) {
    case 'PEMOHON':
      return 'Usulan & Laporan Saya';
    case 'KAPRODI':
      return 'Validasi Tema RIP/RIPKM';
    case 'STAF_DATA_PPM':
      return 'Kelengkapan, Rekap & Arsip';
    case 'SEKRETARIS_PPM':
      return 'Anggaran POK & Hasil Reviu';
    case 'KAPUS_PPM':
      return 'Persetujuan, 3 Pereviu & TTE';
    case 'ADMIN_UMUM_PPM':
      return 'Nota Dinas & Surat Perintah/Kepdir';
    case 'REVIEWER':
      return 'Penilaian & Verifikasi Revisi';
    case 'DIREKTUR':
      return 'Disposisi & Pengesahan';
    default:
      return 'Portal';
  }
}

export function sanitizeSearchInput(raw: string): string {
  return raw
    .replace(/[<>'"`;\\]/g, '')
    .replace(/[\r\n\t]/g, ' ')
    .slice(0, 80);
}
