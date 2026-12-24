import crypto from 'crypto';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getBasePath } from '@/lib/utils/basePath';
import type { Role, Session, User, UserRole } from '@prisma/client';

/**
 * Nama cookie sesi sesuai OWASP ASVS v5.0.0-3.3.1, 7.2.3 & isolasi shared-domain subpath:
 * - Production root (`/`): `__Host-session` (Secure, HttpOnly, Path=/, tanpa Domain)
 * - Production subpath (mis. `/kelompok_1` pada `https://si-ppm.web.id/kelompok_1`):
 *   `__Secure-pkm_session` (Secure, HttpOnly, Path=/kelompok_1, tanpa Domain) agar cookie
 *   tidak pernah terkirim ke aplikasi kelompok lain di domain yang sama dan tidak ditolak browser
 *   (aturan RFC 6265bis melarang prefix `__Host-` memakai Path selain `/`).
 * - Development / Localhost (`http://`): `pkm_session` (HttpOnly, Path=basePath|'/', Secure=false)
 * Nama cookie lama (`__Secure-session_token`, `session_token`) tetap dikenali saat ekstraksi & dibersihkan saat logout.
 */
export const PROD_SESSION_COOKIE_NAME = '__Host-session';
export const PROD_SUBPATH_SESSION_COOKIE_NAME = '__Secure-pkm_session';
export const DEV_SESSION_COOKIE_NAME = 'pkm_session';
export const SESSION_COOKIE_NAME = 'session_token';
export const SECURE_SESSION_COOKIE_NAME = '__Secure-session_token';

export const ALL_SESSION_COOKIE_NAMES = [
  PROD_SESSION_COOKIE_NAME,
  PROD_SUBPATH_SESSION_COOKIE_NAME,
  DEV_SESSION_COOKIE_NAME,
  SECURE_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
] as const;

/**
 * Batas waktu diam (idleTimeout) dan batas mutlak sesi (absoluteTimeout) sesuai OWASP ASVS V7.
 */
export const IDLE_TIMEOUT_MINUTES = 30;
export const IDLE_TIMEOUT_MS = IDLE_TIMEOUT_MINUTES * 60 * 1000;
export const ABSOLUTE_TIMEOUT_HOURS = 8;
export const ABSOLUTE_TIMEOUT_MS = ABSOLUTE_TIMEOUT_HOURS * 60 * 60 * 1000;

export function getSessionCookiePath(): string {
  return getBasePath() || '/';
}

export function getSessionCookieName(): string {
  if (process.env.NODE_ENV !== 'production') {
    return DEV_SESSION_COOKIE_NAME;
  }
  return getSessionCookiePath() === '/'
    ? PROD_SESSION_COOKIE_NAME
    : PROD_SUBPATH_SESSION_COOKIE_NAME;
}

/**
 * Konfigurasi standar cookie sesi aman OWASP ASVS v5.0.0-3.3.1 & 7.2.3.
 * Tidak menetapkan properti `domain` dan menyelaraskan `path` dengan NEXT_PUBLIC_BASE_PATH || '/'.
 */
export function getSessionCookieOptions(maxAgeSeconds = IDLE_TIMEOUT_MINUTES * 60) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: getSessionCookiePath(),
    maxAge: maxAgeSeconds,
    ...(maxAgeSeconds <= 0 ? { expires: new Date(0) } : {}),
  };
}

/**
 * Menghapus seluruh varian cookie sesi (baru, subpath, & legacy) pada NextResponse.
 * Prefix `__Host-` selalu dibersihkan pada Path=/ sesuai RFC 6265bis.
 */
export function clearSessionCookiesOnResponse(response: NextResponse): void {
  const isProd = process.env.NODE_ENV === 'production';
  const cookiePath = getSessionCookiePath();
  const baseExpire = {
    httpOnly: true,
    sameSite: 'lax' as const,
    maxAge: 0,
    expires: new Date(0),
  };

  response.cookies.set(PROD_SESSION_COOKIE_NAME, '', {
    ...baseExpire,
    secure: isProd,
    path: '/',
  });
  response.cookies.set(PROD_SUBPATH_SESSION_COOKIE_NAME, '', {
    ...baseExpire,
    secure: isProd,
    path: cookiePath,
  });
  response.cookies.set(DEV_SESSION_COOKIE_NAME, '', {
    ...baseExpire,
    secure: false,
    path: cookiePath,
  });
  response.cookies.set(SECURE_SESSION_COOKIE_NAME, '', {
    ...baseExpire,
    secure: isProd,
    path: cookiePath,
  });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    ...baseExpire,
    secure: false,
    path: cookiePath,
  });

  if (cookiePath !== '/') {
    response.cookies.set(DEV_SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: false,
      path: '/',
    });
    response.cookies.set(SECURE_SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: isProd,
      path: '/',
    });
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: false,
      path: '/',
    });
  }
}

/**
 * Mengekstrak token sesi HANYA dari header Cookie request (dilarang dari URL/query string — ASVS 14.2.1).
 */
export function extractSessionTokenFromRequest(
  request?: { headers?: { get(name: string): string | null } } | null
): string | undefined {
  const cookieHeader = request?.headers?.get('cookie');
  if (!cookieHeader) return undefined;

  for (const name of ALL_SESSION_COOKIE_NAMES) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`));
    if (match && match[1]) {
      return match[1];
    }
  }

  return undefined;
}

export type SessionWithUser = Session & {
  user: User & {
    roles: UserRole[];
  };
};

/**
 * ASVS v5.0.0-7.2.2 & 7.2.3:
 * Membangkitkan token referensi dinamis 256-bit menggunakan CSPRNG (`crypto.randomBytes(32).toString('base64url')`).
 * Menghasilkan 43 karakter base64url (256-bit entropi >= syarat minimum 128-bit).
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Memvalidasi format token sesi:
 * - Format baru: 43 karakter base64url (256-bit CSPRNG)
 * - Format legacy: 64 karakter hex (256-bit CSPRNG) untuk kompatibilitas sesi berjalan
 */
export function isValidSessionTokenFormat(rawToken: string): boolean {
  if (!rawToken || typeof rawToken !== 'string') {
    return false;
  }
  return /^[A-Za-z0-9_-]{43}$/.test(rawToken) || /^[a-f0-9]{64}$/i.test(rawToken);
}

/**
 * Hashing SHA-256 satu arah sebelum token disimpan ke tabel sessions (ASVS v5.0.0-7.2.3).
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface SessionCreationContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Menerbitkan sesi baru dengan CSPRNG 256-bit base64url
 * serta batas idleTimeout & absoluteTimeout.
 */
export async function createSession(
  userId: string,
  activeRole: Role,
  context?: SessionCreationContext
): Promise<{ token: string; session: Session }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + Math.min(IDLE_TIMEOUT_MS, ABSOLUTE_TIMEOUT_MS)
  );

  const ipAddress = context?.ipAddress ? context.ipAddress.slice(0, 64) : null;
  const userAgent = context?.userAgent
    ? context.userAgent.replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ').slice(0, 255)
    : null;

  let session: Session;
  try {
    session = await prisma.session.create({
      data: {
        userId,
        tokenHash,
        activeRole,
        ipAddress,
        userAgent,
        lastActivityAt: now,
        expiresAt,
        createdAt: now,
      },
    });
  } catch {
    await new Promise((r) => setTimeout(r, 120));
    session = await prisma.session.create({
      data: {
        userId,
        tokenHash,
        activeRole,
        ipAddress,
        userAgent,
        lastActivityAt: now,
        expiresAt,
        createdAt: now,
      },
    });
  }

  return { token, session };
}

/**
 * ASVS v5.0.0-7.2.4:
 * Meregenerasi ID sesi & token sesi saat login ulang, ganti peran, atau ganti kata sandi.
 * Sesi lama dihapus secara atomik bersamaan dengan penerbitan sesi baru.
 */
export async function regenerateSession(
  oldSessionId: string,
  userId: string,
  newActiveRole: Role,
  context?: SessionCreationContext
): Promise<{ token: string; session: Session }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + Math.min(IDLE_TIMEOUT_MS, ABSOLUTE_TIMEOUT_MS)
  );
  const ipAddress = context?.ipAddress ? context.ipAddress.slice(0, 64) : null;
  const userAgent = context?.userAgent
    ? context.userAgent.replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ').slice(0, 255)
    : null;

  const session = await prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({
      where: { id: oldSessionId },
    });

    return tx.session.create({
      data: {
        userId,
        tokenHash,
        activeRole: newActiveRole,
        ipAddress,
        userAgent,
        lastActivityAt: now,
        expiresAt,
        createdAt: now,
      },
    });
  });

  return { token, session };
}

/**
 * Memvalidasi token sesi terhadap database (ASVS v5.0.0-7.2.1, 7.4.1, 7.4.2):
 * 1. Format token wajib 256-bit base64url (atau hex legacy).
 * 2. Memeriksa status akun aktif, terverifikasi, ketersediaan tidak NONAKTIF, dan peran aktif masih isActive.
 * 3. Menegakkan idleTimeout (30 menit) dan absoluteTimeout (8 jam) di server.
 */
export async function validateSession(rawToken: string): Promise<SessionWithUser | null> {
  if (!isValidSessionTokenFormat(rawToken)) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  let session: SessionWithUser | null = null;
  const retryDelays = [100, 250];
  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      session = await prisma.session.findUnique({
        where: { tokenHash },
        include: {
          user: {
            include: {
              roles: true,
            },
          },
        },
      });
      break;
    } catch {
      if (attempt === retryDelays.length) {
        return null;
      }
      await new Promise((r) => setTimeout(r, retryDelays[attempt]));
    }
  }

  if (!session) {
    return null;
  }

  const hasActiveRole = session.user.roles.some(
    (r) => r.role === session.activeRole && r.isActive
  );
  const isVerified = session.user.verificationStatus === 'VERIFIED';
  const isAvailable = session.user.availabilityStatus !== 'NONAKTIF';

  if (!session.user.isActive || !isVerified || !isAvailable || !hasActiveRole) {
    await prisma.session
      .delete({
        where: { id: session.id },
      })
      .catch(() => null);
    return null;
  }

  const isIdleExpired =
    now.getTime() > session.expiresAt.getTime() ||
    now.getTime() - session.lastActivityAt.getTime() > IDLE_TIMEOUT_MS;
  const isAbsoluteExpired =
    now.getTime() - session.createdAt.getTime() > ABSOLUTE_TIMEOUT_MS;

  if (isIdleExpired || isAbsoluteExpired) {
    await prisma.session
      .delete({
        where: { id: session.id },
      })
      .catch(() => null);
    return null;
  }

  const absoluteDeadline = session.createdAt.getTime() + ABSOLUTE_TIMEOUT_MS;
  const newExpiresAt = new Date(
    Math.min(now.getTime() + IDLE_TIMEOUT_MS, absoluteDeadline)
  );

  // Throttle penulisan sliding idle timeout ke 60 dtk (mengurangi beban DB 6x, timeout 30 mnt tetap ketat)
  if (now.getTime() - session.lastActivityAt.getTime() > 60_000) {
    await prisma.session
      .update({
        where: { id: session.id },
        data: {
          lastActivityAt: now,
          expiresAt: newExpiresAt,
        },
      })
      .catch(() => null);
  }

  return {
    ...session,
    lastActivityAt: now,
    expiresAt: newExpiresAt,
  };
}

/**
 * Menghapus rekaman sesi di database saat logout atau regenerasi (ASVS v5.0.0-7.4.1).
 */
export async function destroySession(rawToken: string): Promise<void> {
  if (!rawToken || typeof rawToken !== 'string') return;
  const tokenHash = hashSessionToken(rawToken);
  await prisma.session
    .deleteMany({
      where: { tokenHash },
    })
    .catch(() => null);
}

/**
 * Memutus seluruh sesi aktif milik suatu pengguna secara instan (ASVS v5.0.0-7.4.2).
 * Opsional: pertahankan satu sesi tertentu (`exceptSessionId`) saat pengguna mengganti kata sandi sendiri.
 */
export async function invalidateUserSessions(
  userId: string,
  exceptSessionId?: string
): Promise<number> {
  if (!userId) return 0;
  try {
    const res = await prisma.session.deleteMany({
      where: {
        userId,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
    });
    return res.count;
  } catch {
    return 0;
  }
}

export async function setSessionCookie(token: string): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.set(getSessionCookieName(), token, getSessionCookieOptions());
  } catch {
    // Abaikan jika dipanggil di luar request context
  }
}

export async function clearSessionCookie(): Promise<void> {
  try {
    const cookieStore = await cookies();
    const isProd = process.env.NODE_ENV === 'production';
    const cookiePath = getSessionCookiePath();
    const baseExpire = {
      httpOnly: true,
      sameSite: 'lax' as const,
      maxAge: 0,
      expires: new Date(0),
    };

    cookieStore.set(PROD_SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: isProd,
      path: '/',
    });
    cookieStore.set(PROD_SUBPATH_SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: isProd,
      path: cookiePath,
    });
    cookieStore.set(DEV_SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: false,
      path: cookiePath,
    });
    cookieStore.set(SECURE_SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: isProd,
      path: cookiePath,
    });
    cookieStore.set(SESSION_COOKIE_NAME, '', {
      ...baseExpire,
      secure: false,
      path: cookiePath,
    });

    if (cookiePath !== '/') {
      cookieStore.set(DEV_SESSION_COOKIE_NAME, '', {
        ...baseExpire,
        secure: false,
        path: '/',
      });
      cookieStore.set(SECURE_SESSION_COOKIE_NAME, '', {
        ...baseExpire,
        secure: isProd,
        path: '/',
      });
      cookieStore.set(SESSION_COOKIE_NAME, '', {
        ...baseExpire,
        secure: false,
        path: '/',
      });
    }
  } catch {
    // Abaikan jika dipanggil di luar request context
  }
}

export async function getCurrentSession(
  providedToken?: string
): Promise<SessionWithUser | null> {
  let token = providedToken;

  if (!token) {
    try {
      const cookieStore = await cookies();
      for (const name of ALL_SESSION_COOKIE_NAMES) {
        const val = cookieStore.get(name)?.value;
        if (val) {
          token = val;
          break;
        }
      }
    } catch {
      // Abaikan jika dipanggil di luar request context
    }
  }

  if (!token) {
    return null;
  }

  return validateSession(token);
}
