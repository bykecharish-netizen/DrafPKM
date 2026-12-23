import { withBasePath } from '@/lib/utils/basePath';

/**
 * Penanganan anggun status HTTP 401/403 pada pemanggilan API klien (ASVS v5.0.0-7.4.1 & 14.3.1):
 * - 401 Unauthorized: bersihkan state/cache klien lalu arahkan penuh ke /login?error=session_expired.
 * - 403 PASSWORD_CHANGE_REQUIRED: segarkan profil sesi agar modal wajib ganti sandi segera tampil.
 */
export function handleAuthHttpStatus(
  status: number,
  payload?: { code?: string; error?: string } | null,
  options?: {
    clearCache?: () => void;
    refreshUser?: () => Promise<void> | void;
  }
): boolean {
  if (status === 401) {
    options?.clearCache?.();
    if (typeof window !== 'undefined') {
      window.location.replace(withBasePath('/login?error=session_expired'));
    }
    return true;
  }

  if (status === 403 && payload?.code === 'PASSWORD_CHANGE_REQUIRED') {
    void options?.refreshUser?.();
    return true;
  }

  return false;
}
