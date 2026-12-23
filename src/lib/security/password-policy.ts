import { COMMON_PASSWORDS_3000, COMMON_PASSWORDS_COUNT } from '@/lib/security/common-passwords-3000';

/**
 * Kebijakan Kata Sandi Modern sesuai OWASP ASVS v5.0.0 Level 1 (V6.2):
 * - v5.0.0-6.2.1: Minimal 8 karakter (rekomendasi UI 15+ karakter), maksimal 128 karakter.
 * - v5.0.0-6.2.4: Cek terhadap >= 3.000 kata sandi paling umum.
 * - v5.0.0-6.2.5: TANPA pembatasan komposisi karakter; izinkan seluruh UTF-8 dan spasi.
 * - v5.0.0-6.2.8: Tidak pernah memotong, men-trim, atau mengubah huruf input kata sandi asli.
 */
export const MIN_PASSWORD_LENGTH = 8;
export const RECOMMENDED_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 128;

export const COMMON_PASSWORD_BLACKLIST: ReadonlySet<string> = COMMON_PASSWORDS_3000;
export { COMMON_PASSWORDS_COUNT };

export interface PasswordValidationResult {
  isValid: boolean;
  error?: string;
  code?:
    | 'EMPTY'
    | 'TOO_SHORT'
    | 'TOO_LONG'
    | 'WHITESPACE_ONLY'
    | 'COMMON_PASSWORD'
    | 'CONTAINS_IDENTIFIER';
}

/**
 * Memeriksa apakah kandidat kata sandi termasuk dalam daftar >= 3.000 kata sandi umum.
 */
export function isCommonPassword(password: string): boolean {
  if (!password || typeof password !== 'string') {
    return false;
  }

  const normalizedLower = password.toLowerCase();
  const collapsedSpaces = normalizedLower.replace(/\s+/g, '');

  return (
    COMMON_PASSWORD_BLACKLIST.has(normalizedLower) ||
    COMMON_PASSWORD_BLACKLIST.has(collapsedSpaces)
  );
}

/**
 * Validasi kebijakan kata sandi OWASP ASVS v5.0.0-6.2.1, 6.2.4, 6.2.5, 6.2.8:
 * 1. Panjang minimal 8 karakter dan maksimal 128 karakter.
 * 2. Tidak boleh hanya berisi spasi kosong.
 * 3. Tidak termasuk dalam daftar >= 3.000 kata sandi umum.
 * 4. Tidak mengandung NIP maupun bagian lokal email pengguna (jika tersedia).
 * 5. Tidak menerapkan aturan komposisi karakter wajib (huruf besar/angka/simbol).
 */
export function validatePasswordPolicy(
  password: string,
  nip?: string,
  email?: string
): PasswordValidationResult {
  if (!password || typeof password !== 'string') {
    return {
      isValid: false,
      code: 'EMPTY',
      error: 'Kata sandi tidak boleh kosong.',
    };
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      isValid: false,
      code: 'TOO_SHORT',
      error: `Kata sandi minimal harus terdiri dari ${MIN_PASSWORD_LENGTH} karakter (disarankan ${RECOMMENDED_PASSWORD_LENGTH}+ karakter).`,
    };
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      isValid: false,
      code: 'TOO_LONG',
      error: `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }

  if (password.trim().length === 0) {
    return {
      isValid: false,
      code: 'WHITESPACE_ONLY',
      error: 'Kata sandi tidak boleh hanya berisi spasi.',
    };
  }

  if (isCommonPassword(password)) {
    return {
      isValid: false,
      code: 'COMMON_PASSWORD',
      error:
        'Kata sandi termasuk dalam daftar kata sandi umum yang lemah. Gunakan frasa sandi yang lebih unik (disarankan 15+ karakter).',
    };
  }

  const normalizedLower = password.toLowerCase();

  if (nip && typeof nip === 'string') {
    const cleanNip = nip.toLowerCase().trim();
    if (cleanNip.length >= 4 && normalizedLower.includes(cleanNip)) {
      return {
        isValid: false,
        code: 'CONTAINS_IDENTIFIER',
        error: 'Kata sandi tidak boleh sama dengan atau mengandung NIP Anda.',
      };
    }
  }

  if (email && typeof email === 'string') {
    const emailLocal = email.split('@')[0]?.toLowerCase().trim();
    if (emailLocal && emailLocal.length >= 4 && normalizedLower.includes(emailLocal)) {
      return {
        isValid: false,
        code: 'CONTAINS_IDENTIFIER',
        error: 'Kata sandi tidak boleh mengandung alamat email Anda.',
      };
    }
  }

  return { isValid: true };
}
