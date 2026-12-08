import { prisma } from '@/lib/db/prisma';

/**
 * Rate Limiter & Proteksi Anti-Brute-Force (OWASP ASVS Level 1 - V2):
 * 1. Rate limiting per kombinasi (IP, identifier) dan batas agregat per IP (lapisan cepat in-memory + AuditLog persisten).
 * 2. Lockout sementara tingkat akun langsung di database (User.failedLoginAttempts & User.lockedUntil).
 */
interface RateLimitRecord {
  failedAttempts: number;
  windowStart: number;
  blockedUntil: number | null;
}

const RATE_LIMIT_STORE = new Map<string, RateLimitRecord>();
const IP_SPRAY_STORE = new Map<string, RateLimitRecord>();

export const MAX_FAILED_ATTEMPTS = 5;
export const MAX_IP_FAILED_ATTEMPTS = 20;
export const WINDOW_MS = 15 * 60 * 1000; // 15 menit
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 menit

export function normalizeRateLimitIdentifier(identifier: string): string {
  return (identifier || 'unknown').trim().toLowerCase().slice(0, 120);
}

export function getRateLimitKey(ip: string, identifier: string): string {
  const sanitizedIp = (ip || 'unknown').trim().slice(0, 64);
  const sanitizedIdentifier = normalizeRateLimitIdentifier(identifier);
  return `${sanitizedIp}:${sanitizedIdentifier}`;
}

export interface RateLimitStatus {
  isBlocked: boolean;
  remainingAttempts: number;
  retryAfterSeconds?: number;
}

function checkStoreRecord(
  store: Map<string, RateLimitRecord>,
  key: string,
  maxAttempts: number
): RateLimitStatus {
  const now = Date.now();
  const record = store.get(key);

  if (!record) {
    return { isBlocked: false, remainingAttempts: maxAttempts };
  }

  if (now - record.windowStart > WINDOW_MS) {
    store.delete(key);
    return { isBlocked: false, remainingAttempts: maxAttempts };
  }

  if (record.blockedUntil && record.blockedUntil > now) {
    return {
      isBlocked: true,
      remainingAttempts: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((record.blockedUntil - now) / 1000)),
    };
  }

  const remaining = Math.max(0, maxAttempts - record.failedAttempts);
  return {
    isBlocked: remaining <= 0,
    remainingAttempts: remaining,
    retryAfterSeconds:
      remaining <= 0
        ? Math.max(1, Math.ceil((record.windowStart + WINDOW_MS - now) / 1000))
        : undefined,
  };
}

function bumpStoreRecord(
  store: Map<string, RateLimitRecord>,
  key: string,
  maxAttempts: number
): RateLimitStatus {
  const now = Date.now();
  let record = store.get(key);

  if (!record || now - record.windowStart > WINDOW_MS) {
    record = { failedAttempts: 1, windowStart: now, blockedUntil: null };
  } else {
    record.failedAttempts += 1;
  }

  if (record.failedAttempts >= maxAttempts) {
    record.blockedUntil = record.windowStart + WINDOW_MS;
  }

  store.set(key, record);
  const isBlocked = record.failedAttempts >= maxAttempts;

  return {
    isBlocked,
    remainingAttempts: Math.max(0, maxAttempts - record.failedAttempts),
    retryAfterSeconds: isBlocked
      ? Math.max(
          1,
          Math.ceil(((record.blockedUntil ?? record.windowStart + WINDOW_MS) - now) / 1000)
        )
      : undefined,
  };
}

export function checkRateLimit(ip: string, identifier: string): RateLimitStatus {
  const ipStatus = checkStoreRecord(
    IP_SPRAY_STORE,
    (ip || 'unknown').trim().slice(0, 64),
    MAX_IP_FAILED_ATTEMPTS
  );
  if (ipStatus.isBlocked) {
    return ipStatus;
  }

  return checkStoreRecord(
    RATE_LIMIT_STORE,
    getRateLimitKey(ip, identifier),
    MAX_FAILED_ATTEMPTS
  );
}

/**
 * Pemeriksaan Rate Limit Persisten (gabungan in-memory + AuditLog PostgreSQL lintas instance).
 */
export async function checkRateLimitPersistent(
  ip: string,
  identifier: string
): Promise<RateLimitStatus> {
  const memStatus = checkRateLimit(ip, identifier);
  if (memStatus.isBlocked) {
    return memStatus;
  }

  const sanitizedIp = (ip || 'unknown').trim().slice(0, 64);
  const normalizedId = normalizeRateLimitIdentifier(identifier);
  const now = Date.now();
  const windowSince = new Date(now - WINDOW_MS);

  try {
    const [recentByTarget, recentIpCount] = await Promise.all([
      prisma.auditLog.findMany({
        where: {
          ipAddress: sanitizedIp,
          createdAt: { gte: windowSince },
          action: {
            in: ['LOGIN_FAILED', 'LOGIN_INVALID_PAYLOAD', 'LOGIN_SUCCESS'],
          },
          OR: [{ targetId: normalizedId }, { targetId: identifier.trim() }],
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          action: true,
          createdAt: true,
        },
      }),
      prisma.auditLog.count({
        where: {
          ipAddress: sanitizedIp,
          createdAt: { gte: windowSince },
          action: { in: ['LOGIN_FAILED', 'LOGIN_INVALID_PAYLOAD'] },
        },
      }),
    ]);

    if (recentIpCount >= MAX_IP_FAILED_ATTEMPTS) {
      return {
        isBlocked: true,
        remainingAttempts: 0,
        retryAfterSeconds: Math.ceil(WINDOW_MS / 1000),
      };
    }

    let consecutiveDbFailures = 0;
    let oldestFailureMs = now;

    for (const ev of recentByTarget) {
      if (ev.action === 'LOGIN_SUCCESS') {
        break;
      }
      consecutiveDbFailures += 1;
      const evMs = ev.createdAt.getTime();
      if (evMs < oldestFailureMs) {
        oldestFailureMs = evMs;
      }
    }

    const memFailures = MAX_FAILED_ATTEMPTS - memStatus.remainingAttempts;
    const effectiveFailures = Math.max(memFailures, consecutiveDbFailures);

    if (effectiveFailures >= MAX_FAILED_ATTEMPTS) {
      const blockedUntil = oldestFailureMs + WINDOW_MS;
      const retryAfterSeconds = Math.max(1, Math.ceil((blockedUntil - now) / 1000));

      RATE_LIMIT_STORE.set(getRateLimitKey(ip, identifier), {
        failedAttempts: effectiveFailures,
        windowStart: oldestFailureMs,
        blockedUntil,
      });

      return {
        isBlocked: true,
        remainingAttempts: 0,
        retryAfterSeconds,
      };
    }

    return {
      isBlocked: false,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - effectiveFailures),
    };
  } catch {
    return memStatus;
  }
}

export function recordFailedAttempt(ip: string, identifier: string): RateLimitStatus {
  const cleanIp = (ip || 'unknown').trim().slice(0, 64);
  const ipStatus = bumpStoreRecord(IP_SPRAY_STORE, cleanIp, MAX_IP_FAILED_ATTEMPTS);
  const pairStatus = bumpStoreRecord(
    RATE_LIMIT_STORE,
    getRateLimitKey(cleanIp, identifier),
    MAX_FAILED_ATTEMPTS
  );
  return ipStatus.isBlocked ? ipStatus : pairStatus;
}

export function resetRateLimit(ip: string, identifier: string): void {
  RATE_LIMIT_STORE.delete(getRateLimitKey(ip, identifier));
}

/**
 * Memeriksa status lockout akun pada model User di PostgreSQL.
 */
export function checkAccountLockout(user: {
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}): RateLimitStatus {
  const now = Date.now();
  if (user.lockedUntil && user.lockedUntil.getTime() > now) {
    return {
      isBlocked: true,
      remainingAttempts: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((user.lockedUntil.getTime() - now) / 1000)),
    };
  }

  return {
    isBlocked: false,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - user.failedLoginAttempts),
  };
}

/**
 * Menambah hitungan gagal login pada User dan mengunci akun sementara jika mencapai batas.
 */
export async function recordAccountFailedAttempt(userId: string): Promise<RateLimitStatus> {
  try {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { failedLoginAttempts: true, lockedUntil: true },
    });

    if (!existing) {
      return { isBlocked: false, remainingAttempts: MAX_FAILED_ATTEMPTS };
    }

    const now = new Date();
    const lockExpired = existing.lockedUntil && existing.lockedUntil.getTime() <= now.getTime();
    const nextAttempts = lockExpired ? 1 : existing.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
    const nextLockedUntil = shouldLock ? new Date(now.getTime() + LOCKOUT_DURATION_MS) : null;

    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil: nextLockedUntil,
      },
    });

    return {
      isBlocked: shouldLock,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - nextAttempts),
      retryAfterSeconds: shouldLock ? Math.ceil(LOCKOUT_DURATION_MS / 1000) : undefined,
    };
  } catch {
    return { isBlocked: false, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }
}

/**
 * Mereset hitungan gagal login & status terkunci setelah autentikasi berhasil.
 */
export async function resetAccountFailedAttempts(userId: string): Promise<void> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  } catch {
    // Abaikan kegagalan reset non-fatal
  }
}

if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of RATE_LIMIT_STORE.entries()) {
      if (now - record.windowStart > WINDOW_MS) {
        RATE_LIMIT_STORE.delete(key);
      }
    }
    for (const [key, record] of IP_SPRAY_STORE.entries()) {
      if (now - record.windowStart > WINDOW_MS) {
        IP_SPRAY_STORE.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}
