import { prisma } from '@/lib/db/prisma';

/**
 * Rate Limiter & Pertahanan Anti-Brute Force / Credential Stuffing (OWASP ASVS v5.0.0-6.1.1 & 6.3.1):
 * 1. Pembatasan & adaptive progressive cooldown per kombinasi (scope, IP, identifier):
 *    - Gagal ke-1: 0 detik
 *    - Gagal ke-2: 2 detik cooldown
 *    - Gagal ke-3: 4 detik cooldown
 *    - Gagal ke-4: 8 detik cooldown
 *    - Gagal ke-5+: 15 menit (900 detik) cooldown untuk pasangan (scope, IP, identifier) tersebut.
 * 2. Batas agregat per (scope, IP): maksimal 30 kegagalan per 15 menit (anti-credential stuffing).
 * 3. TANPA penguncian akun global permanen atau lintas-IP sehingga penyerang dari IP A tidak dapat
 *    melakukan DoS (malicious account lockout) terhadap pengguna sah pada IP B.
 */
export type AuthRateLimitScope = 'login' | 'register' | 'activate' | 'change-password';

interface RateLimitRecord {
  failedAttempts: number;
  windowStart: number;
  cooldownUntil: number | null;
}

const SCOPED_PAIR_STORE = new Map<string, RateLimitRecord>();
const SCOPED_IP_STORE = new Map<string, RateLimitRecord>();

export const MAX_FAILED_ATTEMPTS = 5;
export const MAX_IP_AGGREGATE_ATTEMPTS = 30;
export const WINDOW_MS = 15 * 60 * 1000; // 15 menit
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 menit (non-permanen, per IP+identifier)

const PROGRESSIVE_COOLDOWN_SECONDS: readonly number[] = [0, 0, 2, 4, 8];

export function normalizeRateLimitIdentifier(identifier: string): string {
  return (identifier || 'unknown').trim().toLowerCase().slice(0, 120);
}

function sanitizeIp(ip: string): string {
  return (ip || 'unknown').trim().slice(0, 64);
}

export function getScopedPairKey(
  scope: AuthRateLimitScope,
  ip: string,
  identifier: string
): string {
  return `${scope}:${sanitizeIp(ip)}:${normalizeRateLimitIdentifier(identifier)}`;
}

export function getScopedIpKey(scope: AuthRateLimitScope, ip: string): string {
  return `${scope}:ip:${sanitizeIp(ip)}`;
}

export function getRateLimitKey(ip: string, identifier: string): string {
  return getScopedPairKey('login', ip, identifier);
}

export interface RateLimitStatus {
  isBlocked: boolean;
  remainingAttempts: number;
  retryAfterSeconds?: number;
  reason?: 'PROGRESSIVE_COOLDOWN' | 'PAIR_WINDOW_LIMIT' | 'IP_AGGREGATE_LIMIT';
}

function getProgressiveDelayMs(failedAttempts: number): number {
  if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
    return LOCKOUT_DURATION_MS;
  }
  const sec = PROGRESSIVE_COOLDOWN_SECONDS[failedAttempts] ?? 0;
  return sec * 1000;
}

function checkRecord(
  store: Map<string, RateLimitRecord>,
  key: string,
  maxAttempts: number,
  limitReason: 'PAIR_WINDOW_LIMIT' | 'IP_AGGREGATE_LIMIT'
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

  if (record.cooldownUntil && record.cooldownUntil > now) {
    const isWindowLimit = record.failedAttempts >= maxAttempts;
    return {
      isBlocked: true,
      remainingAttempts: Math.max(0, maxAttempts - record.failedAttempts),
      retryAfterSeconds: Math.max(1, Math.ceil((record.cooldownUntil - now) / 1000)),
      reason: isWindowLimit ? limitReason : 'PROGRESSIVE_COOLDOWN',
    };
  }

  const remaining = Math.max(0, maxAttempts - record.failedAttempts);
  if (remaining <= 0) {
    return {
      isBlocked: true,
      remainingAttempts: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((record.windowStart + WINDOW_MS - now) / 1000)),
      reason: limitReason,
    };
  }

  return {
    isBlocked: false,
    remainingAttempts: remaining,
  };
}

function bumpRecord(
  store: Map<string, RateLimitRecord>,
  key: string,
  maxAttempts: number,
  enableProgressiveCooldown: boolean,
  limitReason: 'PAIR_WINDOW_LIMIT' | 'IP_AGGREGATE_LIMIT'
): RateLimitStatus {
  const now = Date.now();
  let record = store.get(key);

  if (!record || now - record.windowStart > WINDOW_MS) {
    record = { failedAttempts: 1, windowStart: now, cooldownUntil: null };
  } else {
    record.failedAttempts += 1;
  }

  if (record.failedAttempts >= maxAttempts) {
    record.cooldownUntil = Math.max(record.windowStart + WINDOW_MS, now + LOCKOUT_DURATION_MS);
  } else if (enableProgressiveCooldown) {
    const delayMs = getProgressiveDelayMs(record.failedAttempts);
    if (delayMs > 0) {
      record.cooldownUntil = now + delayMs;
    }
  }

  store.set(key, record);

  const isWindowBlocked = record.failedAttempts >= maxAttempts;
  const hasCooldown = Boolean(record.cooldownUntil && record.cooldownUntil > now);

  return {
    isBlocked: isWindowBlocked || hasCooldown,
    remainingAttempts: Math.max(0, maxAttempts - record.failedAttempts),
    retryAfterSeconds: hasCooldown
      ? Math.max(1, Math.ceil(((record.cooldownUntil ?? now) - now) / 1000))
      : undefined,
    reason: isWindowBlocked
      ? limitReason
      : hasCooldown
      ? 'PROGRESSIVE_COOLDOWN'
      : undefined,
  };
}

/**
 * Memeriksa batas percobaan gagal untuk kombinasi (scope, IP, identifier) dan agregat (scope, IP).
 */
export function checkScopedRateLimit(
  scope: AuthRateLimitScope,
  ip: string,
  identifier: string
): RateLimitStatus {
  const ipStatus = checkRecord(
    SCOPED_IP_STORE,
    getScopedIpKey(scope, ip),
    MAX_IP_AGGREGATE_ATTEMPTS,
    'IP_AGGREGATE_LIMIT'
  );
  if (ipStatus.isBlocked) {
    return ipStatus;
  }

  return checkRecord(
    SCOPED_PAIR_STORE,
    getScopedPairKey(scope, ip, identifier),
    MAX_FAILED_ATTEMPTS,
    'PAIR_WINDOW_LIMIT'
  );
}

/**
 * Mencatat kegagalan autentikasi untuk pasangan (scope, IP, identifier) dan agregat (scope, IP).
 */
export function recordScopedFailedAttempt(
  scope: AuthRateLimitScope,
  ip: string,
  identifier: string
): RateLimitStatus {
  const ipStatus = bumpRecord(
    SCOPED_IP_STORE,
    getScopedIpKey(scope, ip),
    MAX_IP_AGGREGATE_ATTEMPTS,
    false,
    'IP_AGGREGATE_LIMIT'
  );

  const pairStatus = bumpRecord(
    SCOPED_PAIR_STORE,
    getScopedPairKey(scope, ip, identifier),
    MAX_FAILED_ATTEMPTS,
    true,
    'PAIR_WINDOW_LIMIT'
  );

  return ipStatus.isBlocked &&
    (ipStatus.retryAfterSeconds ?? 0) > (pairStatus.retryAfterSeconds ?? 0)
    ? ipStatus
    : pairStatus;
}

/**
 * Mereset counter kegagalan untuk pasangan (scope, IP, identifier) setelah berhasil.
 */
export function resetScopedRateLimit(
  scope: AuthRateLimitScope,
  ip: string,
  identifier: string
): void {
  SCOPED_PAIR_STORE.delete(getScopedPairKey(scope, ip, identifier));
}

export function checkRateLimit(ip: string, identifier: string): RateLimitStatus {
  return checkScopedRateLimit('login', ip, identifier);
}

export function recordFailedAttempt(ip: string, identifier: string): RateLimitStatus {
  return recordScopedFailedAttempt('login', ip, identifier);
}

export function resetRateLimit(ip: string, identifier: string): void {
  resetScopedRateLimit('login', ip, identifier);
}

/**
 * Pemeriksaan Rate Limit Persisten per (IP, identifier) untuk login:
 * Menggabungkan in-memory store cepat + AuditLog PostgreSQL lintas instance,
 * TETAP terisolasi pada kombinasi (ipAddress, targetId) agar bebas malicious account lockout DoS.
 */
export async function checkRateLimitPersistent(
  ip: string,
  identifier: string,
  options?: { onlyInvalidPayload?: boolean }
): Promise<RateLimitStatus> {
  const memStatus = checkScopedRateLimit('login', ip, identifier);
  if (memStatus.isBlocked) {
    return memStatus;
  }

  const cleanIp = sanitizeIp(ip);
  const normalizedId = normalizeRateLimitIdentifier(identifier);
  const now = Date.now();
  const windowSince = new Date(now - WINDOW_MS);
  const actionsToCheck = options?.onlyInvalidPayload
    ? ['LOGIN_INVALID_PAYLOAD', 'LOGIN_SUCCESS']
    : ['LOGIN_FAILED', 'LOGIN_INVALID_PAYLOAD', 'LOGIN_SUCCESS'];

  try {
    const recentByTarget = await prisma.auditLog.findMany({
      where: {
        ipAddress: cleanIp,
        createdAt: { gte: windowSince },
        action: { in: actionsToCheck },
        OR: [{ targetId: normalizedId }, { targetId: identifier.trim() }],
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        action: true,
        createdAt: true,
      },
    });

    let consecutiveDbFailures = 0;
    let oldestFailureMs = now;
    let latestFailureMs = 0;

    for (const ev of recentByTarget) {
      if (ev.action === 'LOGIN_SUCCESS') {
        break;
      }
      consecutiveDbFailures += 1;
      const evMs = ev.createdAt.getTime();
      if (evMs < oldestFailureMs) {
        oldestFailureMs = evMs;
      }
      if (evMs > latestFailureMs) {
        latestFailureMs = evMs;
      }
    }

    const memFailures = MAX_FAILED_ATTEMPTS - memStatus.remainingAttempts;
    const effectiveFailures = Math.max(memFailures, consecutiveDbFailures);

    if (effectiveFailures >= MAX_FAILED_ATTEMPTS) {
      const cooldownUntil = oldestFailureMs + WINDOW_MS;
      const retryAfterSeconds = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));

      SCOPED_PAIR_STORE.set(getScopedPairKey('login', ip, identifier), {
        failedAttempts: effectiveFailures,
        windowStart: oldestFailureMs,
        cooldownUntil,
      });

      return {
        isBlocked: true,
        remainingAttempts: 0,
        retryAfterSeconds,
        reason: 'PAIR_WINDOW_LIMIT',
      };
    }

    if (consecutiveDbFailures >= 2 && latestFailureMs > 0) {
      const progressiveMs = getProgressiveDelayMs(consecutiveDbFailures);
      const cooldownUntil = latestFailureMs + progressiveMs;
      if (cooldownUntil > now) {
        return {
          isBlocked: true,
          remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - effectiveFailures),
          retryAfterSeconds: Math.max(1, Math.ceil((cooldownUntil - now) / 1000)),
          reason: 'PROGRESSIVE_COOLDOWN',
        };
      }
    }

    return {
      isBlocked: false,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - effectiveFailures),
    };
  } catch {
    return memStatus;
  }
}

/**
 * ASVS v5.0.0-6.1.1 & 6.3.1:
 * Tidak mengunci akun secara global lintas-IP (mencegah malicious account lockout DoS).
 * Fungsi dipertahankan hanya untuk kompatibilitas API internal & telemetri.
 */
export function checkAccountLockout(_user: {
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}): RateLimitStatus {
  void _user;
  return {
    isBlocked: false,
    remainingAttempts: MAX_FAILED_ATTEMPTS,
  };
}

/**
 * Mencatat telemetri percobaan gagal pada kolom User.failedLoginAttempts tanpa
 * menetapkan lockedUntil global lintas-IP.
 */
export async function recordAccountFailedAttempt(userId: string): Promise<RateLimitStatus> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: { increment: 1 },
        lockedUntil: null,
      },
    });
  } catch {
    // Abaikan kegagalan telemetri non-fatal
  }

  return {
    isBlocked: false,
    remainingAttempts: MAX_FAILED_ATTEMPTS,
  };
}

/**
 * Mereset counter telemetri gagal login setelah autentikasi berhasil.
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
    for (const [key, record] of SCOPED_PAIR_STORE.entries()) {
      if (now - record.windowStart > WINDOW_MS) {
        SCOPED_PAIR_STORE.delete(key);
      }
    }
    for (const [key, record] of SCOPED_IP_STORE.entries()) {
      if (now - record.windowStart > WINDOW_MS) {
        SCOPED_IP_STORE.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}
