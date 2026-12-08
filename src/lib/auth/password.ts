import bcrypt from 'bcryptjs';

/**
 * Cost factor bcrypt hashing sesuai OWASP ASVS Level 1 (>= 12).
 */
export const BCRYPT_SALT_ROUNDS = 12;

/**
 * Panjang kata sandi minimum dan maksimum sesuai OWASP ASVS V2.1.1 - V2.1.3.
 * Mengizinkan spasi dan seluruh karakter Unicode dalam rentang panjang ini.
 */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Daftar kata sandi umum / lemah yang dilarang keras (OWASP ASVS V2.1.7).
 */
export const COMMON_PASSWORD_BLACKLIST = new Set([
  'password',
  'password123',
  'password1234',
  'password12345',
  'password123!',
  'password!@#1',
  'p@ssword1234',
  '123456789012',
  '1234567890123',
  'qwertyuiopas',
  'qwerty123456',
  'admin1234567',
  'adminadmin12',
  'letmein12345',
  'welcome12345',
  'poltekssn123',
  'poltekssn2026',
  'indonesia123',
  'rahasia12345',
  'abcdefghijkl',
]);

export interface PasswordValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Validasi persyaratan kata sandi sesuai OWASP ASVS V2.1:
 * 1. Minimal 12 karakter, maksimal 128 karakter (mendukung Unicode dan spasi tanpa modifikasi isi).
 * 2. Tidak boleh berupa spasi kosong saja dan tidak termasuk daftar kata sandi lemah/umum.
 * 3. Tidak boleh sama atau mengandung NIP maupun bagian lokal email pengguna.
 */
export function validatePassword(
  password: string,
  nip?: string,
  email?: string
): PasswordValidationResult {
  if (!password || typeof password !== 'string') {
    return {
      isValid: false,
      error: 'Kata sandi tidak boleh kosong.',
    };
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      isValid: false,
      error: `Kata sandi minimal harus terdiri dari ${MIN_PASSWORD_LENGTH} karakter.`,
    };
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      isValid: false,
      error: `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
    };
  }

  if (password.trim().length === 0) {
    return {
      isValid: false,
      error: 'Kata sandi tidak boleh hanya berisi spasi.',
    };
  }

  const normalizedLower = password.toLowerCase();
  const collapsedSpaces = normalizedLower.replace(/\s+/g, '');

  if (
    COMMON_PASSWORD_BLACKLIST.has(normalizedLower) ||
    COMMON_PASSWORD_BLACKLIST.has(collapsedSpaces)
  ) {
    return {
      isValid: false,
      error:
        'Kata sandi terlalu umum atau lemah (OWASP ASVS V2.1.7). Gunakan kombinasi yang lebih kuat dan unik.',
    };
  }

  if (nip && typeof nip === 'string') {
    const cleanNip = nip.toLowerCase().trim();
    if (cleanNip.length >= 4 && normalizedLower.includes(cleanNip)) {
      return {
        isValid: false,
        error: 'Kata sandi tidak boleh sama dengan atau mengandung NIP Anda.',
      };
    }
  }

  if (email && typeof email === 'string') {
    const emailLocal = email.split('@')[0]?.toLowerCase().trim();
    if (emailLocal && emailLocal.length >= 4 && normalizedLower.includes(emailLocal)) {
      return {
        isValid: false,
        error: 'Kata sandi tidak boleh mengandung alamat email Anda.',
      };
    }
  }

  return { isValid: true };
}

/**
 * Melakukan one-way salted hashing dengan bcrypt (cost 12, salt unik per pemanggilan).
 */
export async function hashPassword(
  password: string,
  nip?: string,
  email?: string
): Promise<string> {
  const validation = validatePassword(password, nip, email);
  if (!validation.isValid) {
    throw new Error(validation.error || 'Kata sandi tidak valid.');
  }

  const salt = await bcrypt.genSalt(BCRYPT_SALT_ROUNDS);
  return bcrypt.hash(password, salt);
}

/**
 * Memverifikasi kecocokan kata sandi mentah terhadap hash bcrypt.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || !hash || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }

  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}
