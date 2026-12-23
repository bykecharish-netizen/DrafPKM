import { z } from 'zod';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/lib/security/password-policy';

export const ALLOWED_ROLES = [
  'PEMOHON',
  'KAPRODI',
  'STAF_DATA_PPM',
  'SEKRETARIS_PPM',
  'KAPUS_PPM',
  'ADMIN_UMUM_PPM',
  'REVIEWER',
  'DIREKTUR',
] as const;

export type AllowedRole = (typeof ALLOWED_ROLES)[number];

/**
 * Regex Identifier Resmi Poltek SSN (NIP atau Email Institusi).
 * Menolak karakter injeksi (< > ' " ; spasi).
 */
export const IDENTIFIER_REGEX =
  /^(?:[0-9]{3,20}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;

export const NIP_REGEX = /^[0-9]{5,20}$/;

/**
 * Skema validasi Login dengan Allowlist ketat (.strict()).
 * ASVS v5.0.0-6.2.8: Field password TIDAK di-trim maupun diubah hurufnya.
 */
export const loginSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(3, 'Identifier minimal 3 karakter')
      .max(120, 'Identifier maksimal 120 karakter')
      .regex(
        IDENTIFIER_REGEX,
        'Format identifier tidak valid. Gunakan NIP atau email dinas resmi'
      ),
    password: z
      .string()
      .min(1, 'Kata sandi wajib diisi')
      .max(MAX_PASSWORD_LENGTH, `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter`),
  })
  .strict();

/**
 * Skema validasi Registrasi dengan Allowlist ketat (.strict()).
 * ASVS v5.0.0-6.2.1 & 6.2.8: Minimal 8 karakter (rekomendasi 15+), maksimal 128 karakter, tanpa trim/modifikasi.
 */
export const registerSchema = z
  .object({
    nip: z
      .string()
      .trim()
      .regex(NIP_REGEX, 'Format NIP tidak valid. Gunakan 5 hingga 20 digit angka resmi.'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Format email dinas tidak valid')
      .max(100, 'Email maksimal 100 karakter'),
    noHp: z
      .string()
      .trim()
      .regex(/^(08|\+628)[0-9]{8,12}$/, 'Format nomor HP tidak valid (contoh: 081234567890)')
      .optional()
      .or(z.literal('')),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter`)
      .max(MAX_PASSWORD_LENGTH, `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter`),
  })
  .strict();

/**
 * Skema validasi Ganti Kata Sandi (OWASP ASVS v5.0.0-6.2.2, 6.2.3, 6.2.8).
 * Wajib menyertakan currentPassword + newPassword mentah tanpa trim/modifikasi.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Kata sandi saat ini wajib diisi')
      .max(MAX_PASSWORD_LENGTH, `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter`),
    newPassword: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter`)
      .max(MAX_PASSWORD_LENGTH, `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter`),
  })
  .strict();

/**
 * Skema validasi Penerbitan Kode Aktivasi Awal oleh Admin/Pimpinan (OWASP ASVS v5.0.0-6.4.1).
 */
export const issueActivationCodeSchema = z
  .object({
    userId: z.string().uuid('Format userId tidak valid').optional(),
    nip: z
      .string()
      .trim()
      .regex(NIP_REGEX, 'Format NIP tidak valid')
      .optional(),
    ttlMinutes: z.number().int().min(1).max(60).optional(),
  })
  .strict()
  .refine((data) => Boolean(data.userId || data.nip), {
    message: 'Wajib menyertakan userId atau nip target pengguna.',
  });

/**
 * Skema validasi Penebusan Kode Aktivasi Sekali Pakai (OWASP ASVS v5.0.0-6.4.1).
 */
export const redeemActivationCodeSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(3, 'Identifier minimal 3 karakter')
      .max(120, 'Identifier maksimal 120 karakter')
      .regex(
        IDENTIFIER_REGEX,
        'Format identifier tidak valid. Gunakan NIP atau email dinas resmi'
      ),
    activationCode: z
      .string()
      .min(16, 'Kode aktivasi tidak valid')
      .max(128, 'Kode aktivasi tidak valid'),
  })
  .strict();

/**
 * Skema validasi Pergantian Peran Aktif (Switch Role) dengan Allowlist ketat (.strict()).
 */
export const switchRoleSchema = z
  .object({
    targetRole: z.enum(ALLOWED_ROLES, {
      message: 'Peran yang dipilih tidak valid atau berada di luar daftar 8 peran SOP',
    }),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type IssueActivationCodeInput = z.infer<typeof issueActivationCodeSchema>;
export type RedeemActivationCodeInput = z.infer<typeof redeemActivationCodeSchema>;
export type SwitchRoleInput = z.infer<typeof switchRoleSchema>;
