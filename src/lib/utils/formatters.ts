import type { PortalRoleMode } from '@/types/portal';

export function mapServerRoleToPortalMode(role?: string | null): PortalRoleMode {
  switch (role) {
    case 'ADMIN':
    case 'KA_PPM':
    case 'DIREKTUR':
    case 'STAF_PPM':
    case 'SEKRETARIS_PPM':
      return 'ADMIN';
    case 'REVIEWER':
      return 'REVIEWER';
    case 'KAPRODI':
      return 'DOSEN';
    case 'PENGUSUL':
      return 'TARUNA';
    default:
      return 'GUEST';
  }
}

export function getRoleDisplayLabel(mode: PortalRoleMode): string {
  switch (mode) {
    case 'TARUNA':
      return 'Taruna';
    case 'DOSEN':
      return 'Dosen';
    case 'REVIEWER':
      return 'Reviewer';
    case 'ADMIN':
      return 'Admin';
    default:
      return 'Publik';
  }
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case 'PENGUSUL':
      return 'Pengusul';
    case 'KAPRODI':
      return 'Kaprodi';
    case 'KA_PPM':
      return 'Kepala PPM';
    case 'STAF_PPM':
      return 'Staf PPM';
    case 'SEKRETARIS_PPM':
      return 'Sekretaris PPM';
    case 'REVIEWER':
      return 'Reviewer';
    case 'DIREKTUR':
      return 'Direktur';
    case 'ADMIN':
      return 'Admin PPM';
    default:
      return role;
  }
}

export function getRoleScopeLabel(role: string): string {
  switch (role) {
    case 'PENGUSUL':
      return 'Tim Saya';
    case 'KAPRODI':
      return 'Program Studi';
    case 'KA_PPM':
      return 'Monitoring & Seleksi';
    case 'STAF_PPM':
      return 'Antrean Operasional';
    case 'SEKRETARIS_PPM':
      return 'Verifikasi & Peran';
    case 'REVIEWER':
      return 'Penilaian';
    case 'DIREKTUR':
      return 'Penetapan';
    case 'ADMIN':
      return 'Semua Unit';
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
