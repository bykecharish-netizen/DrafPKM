import { prisma } from '@/lib/db/prisma';

/**
 * Rate Limiter untuk mitigasi Brute Force pada endpoint login (OWASP ASVS Level 1 — V6)
 * Kebijakan: Maksimal 5 kali percobaan gagal per 15 menit berdasarkan kombinasi IP dan NIP/NPM.
 *
 * Arsitektur Hibrida (Serverless-Safe):
 * 1. Lapisan Cepat In-Memory (`RATE_LIMIT_STORE`) untuk respons instan & fallback mode offline/mock.
 * 2. Lapisan Persisten PostgreSQL (`audit_logs` via Prisma) agar hitungan percobaan gagal
 *    tetap akurat lintas container/instance serverless pada produksi Vercel.
 */

interface RateLimitRecord {
  failedAttempts: number;
  windowStart: number;
  blockedUntil: number | null;
}

const RATE_LIMIT_STORE = new Map<string, RateLimitRecord>();

export const MAX_FAILED_ATTEMPTS = 5;
export const WINDOW_MS = 15 * 60 * 1000; // 15 menit

/**
 * Normalisasi identifier untuk kunci rate limit (case-insensitive & bersih)
 */
export function normalizeRateLimitIdentifier(identifier: string): string {
  return (identifier || 'unknown').trim().toLowerCase().slice(0, 120);
}

/**
 * Menghasilkan kunci unik berdasarkan kombinasi IP dan NIP/NPM
 */
export function getRateLimitKey(ip: string, identifier: string): string {
  const sanitizedIp = (ip || 'unknown').trim();
  const sanitizedIdentifier = normalizeRateLimitIdentifier(identifier);
  return `${sanitizedIp}:${sanitizedIdentifier}`;
}

export interface RateLimitStatus {
  isBlocked: boolean;
  remainingAttempts: number;
  retryAfterSeconds?: number;
}

/**
 * Memeriksa status rate limit in-memory (sinkron — kompatibel dengan seluruh test unit)
 */
export function checkRateLimit(ip: string, identifier: string): RateLimitStatus {
  const key = getRateLimitKey(ip, identifier);
  const now = Date.now();
  const record = RATE_LIMIT_STORE.get(key);

  if (!record) {
    return {
      isBlocked: false,
      remainingAttempts: MAX_FAILED_ATTEMPTS,
    };
  }

  // Jika window 15 menit sudah kedaluwarsa, bersihkan record
  if (now - record.windowStart > WINDOW_MS) {
    RATE_LIMIT_STORE.delete(key);
    return {
      isBlocked: false,
      remainingAttempts: MAX_FAILED_ATTEMPTS,
    };
  }

  // Jika sedang diblokir
  if (record.blockedUntil && record.blockedUntil > now) {
    const retryAfterSeconds = Math.ceil((record.blockedUntil - now) / 1000);
    return {
      isBlocked: true,
      remainingAttempts: 0,
      retryAfterSeconds,
    };
  }

  const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - record.failedAttempts);
  return {
    isBlocked: remaining <= 0,
    remainingAttempts: remaining,
    retryAfterSeconds:
      remaining <= 0
        ? Math.max(1, Math.ceil((record.windowStart + WINDOW_MS - now) / 1000))
        : undefined,
  };
}

/**
 * Pemeriksaan Rate Limit Persisten (Serverless-Safe — Gabungan In-Memory + PostgreSQL audit_logs).
 * Memastikan 5x percobaan gagal dari IP + identifier yang sama selalu memicu HTTP 429 pada percobaan ke-6,
 * meskipun permintaan diarahkan ke container serverless Vercel yang berbeda.
 */
export async function checkRateLimitPersistent(
  ip: string,
  identifier: string
): Promise<RateLimitStatus> {
  const memStatus = checkRateLimit(ip, identifier);
  if (memStatus.isBlocked) {
    return memStatus;
  }

  const sanitizedIp = (ip || 'unknown').trim();
  const normalizedId = normalizeRateLimitIdentifier(identifier);
  const now = Date.now();
  const windowSince = new Date(now - WINDOW_MS);

  try {
    const recentEvents = await prisma.auditLog.findMany({
      where: {
        ip_address: sanitizedIp,
        timestamp_utc: { gte: windowSince },
        action_type: {
          in: ['LOGIN_FAILED', 'LOGIN_INVALID_PAYLOAD', 'LOGIN_SUCCESS'],
        },
        OR: [
          { target_id: normalizedId },
          { target_id: identifier.trim() },
          {
            AND: [
              { action_type: 'LOGIN_SUCCESS' },
              { details: { contains: `(${identifier.trim()})`, mode: 'insensitive' } },
            ],
          },
        ],
      },
      orderBy: { timestamp_utc: 'desc' },
      take: 25,
      select: {
        action_type: true,
        timestamp_utc: true,
      },
    });

    let consecutiveDbFailures = 0;
    let oldestFailureMs = now;

    for (const ev of recentEvents) {
      if (ev.action_type === 'LOGIN_SUCCESS') {
        break; // Login sukses mereset rangkaian kegagalan sebelumnya
      }
      consecutiveDbFailures += 1;
      const evMs = ev.timestamp_utc.getTime();
      if (evMs < oldestFailureMs) {
        oldestFailureMs = evMs;
      }
    }

    const memFailures = MAX_FAILED_ATTEMPTS - memStatus.remainingAttempts;
    const effectiveFailures = Math.max(memFailures, consecutiveDbFailures);

    if (effectiveFailures >= MAX_FAILED_ATTEMPTS) {
      const blockedUntil = oldestFailureMs + WINDOW_MS;
      const retryAfterSeconds = Math.max(1, Math.ceil((blockedUntil - now) / 1000));

      // Sinkronkan ke cache memori lokal agar permintaan berikutnya instan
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
    // Fallback aman ke status in-memory apabila database tidak tersedia (mode pengujian mock/lokal)
    return memStatus;
  }
}

/**
 * Mencatat percobaan gagal login ke in-memory rate limiter dan memperbarui status blokir jika batas terlampaui
 */
export function recordFailedAttempt(ip: string, identifier: string): RateLimitStatus {
  const key = getRateLimitKey(ip, identifier);
  const now = Date.now();
  let record = RATE_LIMIT_STORE.get(key);

  if (!record || now - record.windowStart > WINDOW_MS) {
    record = {
      failedAttempts: 1,
      windowStart: now,
      blockedUntil: null,
    };
  } else {
    record.failedAttempts += 1;
  }

  if (record.failedAttempts >= MAX_FAILED_ATTEMPTS) {
    // Blokir hingga akhir jendela waktu 15 menit
    record.blockedUntil = record.windowStart + WINDOW_MS;
  }

  RATE_LIMIT_STORE.set(key, record);

  const isBlocked = record.failedAttempts >= MAX_FAILED_ATTEMPTS;
  const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - record.failedAttempts);
  const retryAfterSeconds = isBlocked
    ? Math.max(1, Math.ceil(((record.blockedUntil ?? record.windowStart + WINDOW_MS) - now) / 1000))
    : undefined;

  return {
    isBlocked,
    remainingAttempts: remaining,
    retryAfterSeconds,
  };
}

/**
 * Mereset catatan kegagalan setelah login berhasil
 */
export function resetRateLimit(ip: string, identifier: string): void {
  const key = getRateLimitKey(ip, identifier);
  RATE_LIMIT_STORE.delete(key);
}

// Pruning berkala setiap 5 menit agar memori tetap bersih
if (typeof setInterval !== 'undefined') {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of RATE_LIMIT_STORE.entries()) {
      if (now - record.windowStart > WINDOW_MS) {
        RATE_LIMIT_STORE.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}
