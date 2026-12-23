import crypto from 'crypto';
import type { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { hashPassword } from '@/lib/auth/password';

/**
 * Siklus Hidup Faktor Awal / Kode Aktivasi sesuai OWASP ASVS v5.0.0-6.4.1:
 * - Dibangkitkan dengan CSPRNG (`crypto.randomBytes(18).toString('base64url')`, 144-bit entropi, 24 karakter).
 * - Memenuhi kebijakan kata sandi (>= 8 karakter, bukan kata sandi umum).
 * - Hanya hash SHA-256 yang disimpan di PostgreSQL (`AuditLog` — tanpa mengubah skema DB produksi).
 * - Berumur pendek (`ACTIVATION_CODE_TTL_MS = 15 menit`) dan berlaku tepat satu kali pakai (single-use).
 * - Setelah ditebus, mengaktifkan bendera `mustChangePassword` hingga pengguna mengganti kata sandi.
 */
export const ACTIVATION_CODE_TTL_MS = 15 * 60 * 1000; // 15 menit

export const ACTIVATION_ACTION_ISSUED = 'ACTIVATION_CODE_ISSUED';
export const ACTIVATION_ACTION_CONSUMED = 'ACTIVATION_CODE_CONSUMED';
export const ACTION_MUST_CHANGE_PASSWORD = 'MUST_CHANGE_PASSWORD_REQUIRED';
export const ACTION_PASSWORD_CHANGED = 'PASSWORD_CHANGED';

export function hashActivationCode(rawCode: string): string {
  return crypto.createHash('sha256').update(rawCode, 'utf8').digest('hex');
}

/**
 * Membangkitkan kode aktivasi / faktor awal CSPRNG 144-bit (24 karakter base64url).
 */
export function generateInitialActivationCode(): string {
  return crypto.randomBytes(18).toString('base64url');
}

export interface IssuedActivationCode {
  activationCode: string;
  expiresAt: Date;
  expiresInSeconds: number;
}

/**
 * Menerbitkan kode aktivasi berumur pendek & sekali pakai untuk target pengguna.
 */
export async function issueActivationCode(params: {
  actorId: string;
  actorRole: Role;
  targetUserId: string;
  targetNip: string;
  clientIp: string;
  ttlMs?: number;
}): Promise<IssuedActivationCode> {
  const ttlMs = Math.max(
    60_000,
    Math.min(params.ttlMs ?? ACTIVATION_CODE_TTL_MS, 60 * 60 * 1000)
  );
  const activationCode = generateInitialActivationCode();
  const codeHash = hashActivationCode(activationCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  await prisma.auditLog.create({
    data: {
      actorId: params.actorId,
      activeRole: params.actorRole,
      action: ACTIVATION_ACTION_ISSUED,
      targetType: 'ACTIVATION',
      targetId: params.targetUserId,
      fromStatus: null,
      toStatus: 'ISSUED',
      metadata: {
        codeHash,
        expiresAt: expiresAt.toISOString(),
        targetNip: params.targetNip,
      },
      ipAddress: params.clientIp.slice(0, 64),
      createdAt: now,
    },
  });

  return {
    activationCode,
    expiresAt,
    expiresInSeconds: Math.ceil(ttlMs / 1000),
  };
}

export interface RedeemActivationResult {
  valid: boolean;
  reason?: 'INVALID_OR_EXPIRED' | 'ALREADY_USED';
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Menebus kode aktivasi sekali pakai:
 * 1. Memastikan kode cocok dengan hash terbitan yang masih dalam masa berlaku.
 * 2. Memastikan kode belum pernah digunakan (single-use).
 * 3. Memperbarui hash kata sandi sementara dengan scrypt(activationCode), menandai kode terpakai,
 *    serta mewajibkan penggantian kata sandi (mustChangePassword = true).
 */
export async function redeemActivationCode(params: {
  userId: string;
  nip: string;
  email: string;
  activationCode: string;
  clientIp: string;
}): Promise<RedeemActivationResult> {
  if (!params.activationCode || params.activationCode.length < 16) {
    return { valid: false, reason: 'INVALID_OR_EXPIRED' };
  }

  const candidateHash = hashActivationCode(params.activationCode);
  const now = new Date();

  const issuedLogs = await prisma.auditLog.findMany({
    where: {
      action: ACTIVATION_ACTION_ISSUED,
      targetType: 'ACTIVATION',
      targetId: params.userId,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      metadata: true,
      createdAt: true,
    },
  });

  let matchedLog: { id: string; expiresAt: Date } | null = null;

  for (const log of issuedLogs) {
    const meta = log.metadata as Record<string, unknown> | null;
    if (!meta || typeof meta.codeHash !== 'string' || typeof meta.expiresAt !== 'string') {
      continue;
    }

    if (timingSafeHexEquals(meta.codeHash, candidateHash)) {
      const expiresAt = new Date(meta.expiresAt);
      if (!Number.isNaN(expiresAt.getTime())) {
        matchedLog = { id: log.id, expiresAt };
      }
      break;
    }
  }

  if (!matchedLog || matchedLog.expiresAt.getTime() <= now.getTime()) {
    return { valid: false, reason: 'INVALID_OR_EXPIRED' };
  }

  const alreadyConsumed = await prisma.auditLog.findFirst({
    where: {
      action: ACTIVATION_ACTION_CONSUMED,
      targetType: 'ACTIVATION',
      targetId: candidateHash,
    },
    select: { id: true },
  });

  if (alreadyConsumed) {
    return { valid: false, reason: 'ALREADY_USED' };
  }

  // ASVS v5.0.0-6.4.1 & 6.2.8: Simpan faktor sementara dengan scrypt agar change-password tetap memverifikasi currentPassword
  const tempPasswordHash = await hashPassword(params.activationCode, params.nip, params.email);
  const consumeTime = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: params.userId },
      data: {
        passwordHash: tempPasswordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        activeRole: null,
        action: ACTIVATION_ACTION_CONSUMED,
        targetType: 'ACTIVATION',
        targetId: candidateHash,
        fromStatus: 'ISSUED',
        toStatus: 'CONSUMED',
        metadata: {
          issuedLogId: matchedLog.id,
          userId: params.userId,
        },
        ipAddress: params.clientIp.slice(0, 64),
        createdAt: consumeTime,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        activeRole: null,
        action: ACTION_MUST_CHANGE_PASSWORD,
        targetType: 'AUTH',
        targetId: params.userId,
        fromStatus: null,
        toStatus: 'REQUIRED',
        metadata: {
          reason: 'INITIAL_ACTIVATION_CODE',
          issuedLogId: matchedLog.id,
        },
        ipAddress: params.clientIp.slice(0, 64),
        createdAt: new Date(consumeTime.getTime() + 1),
      },
    });
  });

  return { valid: true };
}

/**
 * Memeriksa apakah pengguna sedang diwajibkan mengganti kata sandi awal sebelum
 * mengakses fitur operasional SIM-PKM (ASVS v5.0.0-6.4.1).
 */
export async function isPasswordChangeRequired(userId: string): Promise<boolean> {
  if (!userId) return false;

  try {
    const [latestRequired, latestChanged] = await Promise.all([
      prisma.auditLog.findFirst({
        where: {
          action: ACTION_MUST_CHANGE_PASSWORD,
          targetType: 'AUTH',
          targetId: userId,
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      prisma.auditLog.findFirst({
        where: {
          action: ACTION_PASSWORD_CHANGED,
          targetType: 'AUTH',
          targetId: userId,
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);

    if (!latestRequired) {
      return false;
    }

    if (!latestChanged) {
      return true;
    }

    return latestRequired.createdAt.getTime() > latestChanged.createdAt.getTime();
  } catch {
    return false;
  }
}

/**
 * Menghitung timestamp ketat yang pasti lebih baru dari event MUST_CHANGE_PASSWORD_REQUIRED
 * terakhir (mencegah kondisi balap sub-milidetik).
 */
export async function getNextPasswordChangedTimestamp(userId: string): Promise<Date> {
  const nowMs = Date.now();
  try {
    const latestRequired = await prisma.auditLog.findFirst({
      where: {
        action: ACTION_MUST_CHANGE_PASSWORD,
        targetType: 'AUTH',
        targetId: userId,
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    if (latestRequired && latestRequired.createdAt.getTime() >= nowMs) {
      return new Date(latestRequired.createdAt.getTime() + 2);
    }
  } catch {
    // Fallback ke waktu sekarang
  }
  return new Date(nowMs);
}
