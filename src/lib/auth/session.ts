import crypto from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db/prisma';
import type { Role, Session, User, UserRole } from '@prisma/client';

export const SESSION_COOKIE_NAME = 'session_token';
export const SECURE_SESSION_COOKIE_NAME = '__Secure-session_token';

/**
 * Batas waktu diam (idleTimeout) dan batas mutlak sesi (absoluteTimeout) sesuai OWASP ASVS V3.
 */
export const IDLE_TIMEOUT_MINUTES = 30;
export const IDLE_TIMEOUT_MS = IDLE_TIMEOUT_MINUTES * 60 * 1000;
export const ABSOLUTE_TIMEOUT_HOURS = 8;
export const ABSOLUTE_TIMEOUT_MS = ABSOLUTE_TIMEOUT_HOURS * 60 * 60 * 1000;

export function getSessionCookieName(): string {
  return process.env.NODE_ENV === 'production'
    ? SECURE_SESSION_COOKIE_NAME
    : SESSION_COOKIE_NAME;
}

/**
 * Konfigurasi standar cookie sesi aman OWASP ASVS V3.
 */
export function getSessionCookieOptions(maxAgeSeconds = IDLE_TIMEOUT_MINUTES * 60) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
    ...(maxAgeSeconds <= 0 ? { expires: new Date(0) } : {}),
  };
}

/**
 * Mengekstrak token sesi HANYA dari header Cookie request (dilarang dari URL/query string).
 */
export function extractSessionTokenFromRequest(
  request?: { headers?: { get(name: string): string | null } } | null
): string | undefined {
  const cookieHeader = request?.headers?.get('cookie');
  if (!cookieHeader) return undefined;

  const secureMatch = cookieHeader.match(/(?:^|;\s*)__Secure-session_token=([^;]+)/);
  if (secureMatch) return secureMatch[1];

  const stdMatch = cookieHeader.match(/(?:^|;\s*)session_token=([^;]+)/);
  if (stdMatch) return stdMatch[1];

  return undefined;
}

export type SessionWithUser = Session & {
  user: User & {
    roles: UserRole[];
  };
};

/**
 * Hashing SHA-256 satu arah sebelum token disimpan ke tabel sessions.
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface SessionCreationContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Menerbitkan sesi baru dengan CSPRNG 256-bit (crypto.randomBytes(32))
 * serta batas idleTimeout & absoluteTimeout.
 */
export async function createSession(
  userId: string,
  activeRole: Role,
  context?: SessionCreationContext
): Promise<{ token: string; session: Session }> {
  const token = crypto.randomBytes(32).toString('hex');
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
 * Meregenerasi ID sesi & token sesi saat pergantian peran sensitif (ASVS V3 Session Fixation Protection).
 * Sesi lama dihapus secara atomik bersamaan dengan penerbitan sesi baru.
 */
export async function regenerateSession(
  oldSessionId: string,
  userId: string,
  newActiveRole: Role,
  context?: SessionCreationContext
): Promise<{ token: string; session: Session }> {
  const token = crypto.randomBytes(32).toString('hex');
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
 * Memvalidasi token sesi terhadap database:
 * 1. Format token wajib heksadesimal 64 karakter (256-bit).
 * 2. Memeriksa status akun aktif, terverifikasi, dan peran aktif masih isActive di UserRole.
 * 3. Menegakkan idleTimeout (30 menit) dan absoluteTimeout (8 jam) di server.
 */
export async function validateSession(rawToken: string): Promise<SessionWithUser | null> {
  if (!rawToken || typeof rawToken !== 'string' || !/^[a-f0-9]{64}$/i.test(rawToken)) {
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

  if (!session.user.isActive || !isVerified || !hasActiveRole) {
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

  if (now.getTime() - session.lastActivityAt.getTime() > 10_000) {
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
 * Menghapus rekaman sesi di database saat logout.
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
 * Memutus seluruh sesi aktif milik suatu pengguna secara instan.
 */
export async function invalidateUserSessions(userId: string): Promise<number> {
  if (!userId) return 0;
  try {
    const res = await prisma.session.deleteMany({
      where: { userId },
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
    cookieStore.set(getSessionCookieName(), '', getSessionCookieOptions(0));
    if (getSessionCookieName() !== SESSION_COOKIE_NAME) {
      cookieStore.set(SESSION_COOKIE_NAME, '', {
        ...getSessionCookieOptions(0),
        secure: false,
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
      token =
        cookieStore.get(SECURE_SESSION_COOKIE_NAME)?.value ||
        cookieStore.get(SESSION_COOKIE_NAME)?.value;
    } catch {
      // Abaikan jika dipanggil di luar request context
    }
  }

  if (!token) {
    return null;
  }

  return validateSession(token);
}
