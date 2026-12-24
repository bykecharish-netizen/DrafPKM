import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  RECOMMENDED_PASSWORD_LENGTH,
  getCommonPasswordBlacklist,
  getCommonPasswordsCount,
  isCommonPassword,
  validatePasswordPolicy,
  type PasswordValidationResult,
} from '@/lib/security/password-policy';

/**
 * Parameter scrypt (OWASP ASVS v5.0.0-6.2.8 & V11):
 * Memproses seluruh byte UTF-8 mentah kata sandi hingga 128 karakter tanpa pemotongan 72-byte.
 */
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_BYTES = 16;

/**
 * Legacy cost factor bcrypt dipertahankan hanya untuk kompatibilitas verifikasi hash lama di DB.
 */
export const BCRYPT_SALT_ROUNDS = 12;

export {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  RECOMMENDED_PASSWORD_LENGTH,
  getCommonPasswordBlacklist,
  getCommonPasswordsCount,
  isCommonPassword,
  type PasswordValidationResult,
};

/**
 * Validasi persyaratan kata sandi sesuai OWASP ASVS v5.0.0-6.2.1, 6.2.4, 6.2.5, 6.2.8.
 */
export function validatePassword(
  password: string,
  nip?: string,
  email?: string
): PasswordValidationResult {
  return validatePasswordPolicy(password, nip, email);
}

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(Buffer.from(password, 'utf8'), salt, keyLen, options, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(derivedKey);
    });
  });
}

/**
 * Melakukan one-way salted hashing dengan crypto.scrypt (ASVS v5.0.0-6.2.8):
 * - Tidak pernah memanggil .trim(), .toLowerCase(), atau memotong panjang input.
 * - Tidak terbatas 72 byte seperti bcrypt.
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

  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const derivedKey = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });

  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

/**
 * Memverifikasi kecocokan kata sandi mentah terhadap hash scrypt baru maupun
 * hash bcrypt lama ($2a$/$2b$/$2y$) secara aman (ASVS v5.0.0-6.2.8).
 * Tidak melakukan trim, case folding, ataupun pemotongan input.
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || !hash || typeof password !== 'string' || typeof hash !== 'string') {
    return false;
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }

  try {
    if (hash.startsWith('scrypt$')) {
      const parts = hash.split('$');
      if (parts.length !== 6) {
        return false;
      }

      const n = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      const saltHex = parts[4];
      const expectedHex = parts[5];

      if (
        !Number.isInteger(n) ||
        !Number.isInteger(r) ||
        !Number.isInteger(p) ||
        n < 1024 ||
        r < 1 ||
        p < 1 ||
        !/^[a-f0-9]+$/i.test(saltHex) ||
        !/^[a-f0-9]+$/i.test(expectedHex)
      ) {
        return false;
      }

      const salt = Buffer.from(saltHex, 'hex');
      const expected = Buffer.from(expectedHex, 'hex');
      const derived = await scryptAsync(password, salt, expected.length, {
        N: n,
        r,
        p,
        maxmem: 64 * 1024 * 1024,
      });

      if (derived.length !== expected.length) {
        return false;
      }

      return crypto.timingSafeEqual(derived, expected);
    }

    // Kompatibilitas mundur untuk hash bcrypt lama di database produksi
    if (hash.startsWith('$2a$') || hash.startsWith('$2b$') || hash.startsWith('$2y$')) {
      return await bcrypt.compare(password, hash);
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Hash dummy scrypt valid untuk mitigasi perbedaan waktu komputasi saat akun tidak ditemukan.
 */
export const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$0123456789abcdef0123456789abcdef$8c9e7f6a5b4d3c2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a';
