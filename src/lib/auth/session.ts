import crypto from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import type { Session, User, UserRole } from '@prisma/client';

export const SESSION_COOKIE_NAME = 'session_token';
export const SECURE_SESSION_COOKIE_NAME = '__Secure-session_token';
export const IDLE_TIMEOUT_MINUTES = 30;
export const IDLE_TIMEOUT_MS = IDLE_TIMEOUT_MINUTES * 60 * 1000; // 30 menit (1.800.000 ms)

/**
 * Mengembalikan nama cookie sesi aktif (Kontrol 3.3.1):
 * - Production (HTTPS): '__Secure-session_token' (wajib disertai Secure & Path=/)
 * - Development / Localhost (HTTP): 'session_token' agar pengujian lokal tetap bekerja
 */
export function getSessionCookieName(): string {
  return process.env.NODE_ENV === 'production'
    ? SECURE_SESSION_COOKIE_NAME
    : SESSION_COOKIE_NAME;
}

/**
 * Konfigurasi standar atribut keamanan cookie sesi (OWASP ASVS 3.3.1)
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
 * Mengekstrak token sesi dari header Cookie request (mendukung __Secure-session_token maupun session_token)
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
 * Menghasilkan hash SHA-256 dari token sesi untuk disimpan di basis data.
 * Memastikan token mentah tidak tersimpan di database jika terjadi kebocoran (OWASP ASVS Level 1).
 */
export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Membuat token sesi baru menggunakan CSPRNG (256-bit / 32 bytes)
 * dan menyimpannya ke tabel sessions dengan batas kedaluwarsa 30 menit.
 */
export async function createSession(
  userId: string,
  defaultRole: string
): Promise<{ token: string; session: Session }> {
  // 1. Bangkitkan token acak CSPRNG 256-bit
  const token = crypto.randomBytes(32).toString('hex');
  const token_hash = hashSessionToken(token);

  const now = new Date();
  const expires_at = new Date(now.getTime() + IDLE_TIMEOUT_MS);

  try {
    // 2. Simpan ke PostgreSQL via Prisma (dengan 1x retry terhadap gangguan sesaat PgBouncer)
    let session: Session;
    try {
      session = await prisma.session.create({
        data: {
          user_id: userId,
          token_hash,
          active_role: defaultRole,
          last_activity_at: now,
          expires_at,
        },
      });
    } catch {
      await new Promise((r) => setTimeout(r, 120));
      session = await prisma.session.create({
        data: {
          user_id: userId,
          token_hash,
          active_role: defaultRole,
          last_activity_at: now,
          expires_at,
        },
      });
    }

    return { token, session };
  } catch (err) {
    // Fallback in-memory mock store
    const session: Session = {
      id: `sess-${Date.now()}`,
      user_id: userId,
      token_hash,
      active_role: defaultRole,
      last_activity_at: now,
      expires_at,
    };
    mockStore.sessions.set(token_hash, session);
    return { token, session };
  }
}

/**
 * Memvalidasi sesi berdasarkan token mentah dari cookie:
 * 1. Memeriksa keberadaan sesi di basis data melalui token_hash
 * 2. Memeriksa status akun (jika is_active == false, sesi dihapus seketika)
 * 3. Memeriksa batas waktu diam (idle timeout 30 menit)
 * 4. Jika valid, memperbarui last_activity_at dan memperpanjang expires_at (sliding window)
 */
export async function validateSession(rawToken: string): Promise<SessionWithUser | null> {
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }

  const token_hash = hashSessionToken(rawToken);
  const now = new Date();

  try {
    let session = null;
    const retryDelays = [100, 250];
    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        session = await prisma.session.findUnique({
          where: { token_hash },
          include: {
            user: {
              include: {
                roles: true,
              },
            },
          },
        });
        break;
      } catch (dbErr) {
        if (attempt === retryDelays.length) throw dbErr;
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
      }
    }

    if (session) {
      // 1. Pemutusan sesi seketika jika akun dinonaktifkan, belum terverifikasi, atau peran aktif dicabut
      const hasActiveRole = session.user.roles.some((r) => r.role === session.active_role);
      const isVerified =
        !('verification_status' in session.user) ||
        session.user.verification_status === 'VERIFIED';

      if (!session.user.is_active || !isVerified || !hasActiveRole) {
        await prisma.session.delete({
          where: { id: session.id },
        }).catch(() => null);
        return null;
      }

      // 2. Penegakan idle timeout 30 menit
      const isExpired =
        now.getTime() > session.expires_at.getTime() ||
        now.getTime() - session.last_activity_at.getTime() > IDLE_TIMEOUT_MS;

      if (isExpired) {
        await prisma.session.delete({
          where: { id: session.id },
        }).catch(() => null);
        return null;
      }

      // 3. Perbarui last_activity_at & expires_at (sliding window) secara terisolasi & aman terhadap PgBouncer
      // Tidak memakai nested include agar tidak memicu konflik prepared statement, dan tidak menggugurkan sesi sah
      const newExpiresAt = new Date(now.getTime() + IDLE_TIMEOUT_MS);
      if (now.getTime() - session.last_activity_at.getTime() > 10_000) {
        await prisma.session
          .update({
            where: { id: session.id },
            data: {
              last_activity_at: now,
              expires_at: newExpiresAt,
            },
          })
          .catch(() => null);
      }

      return {
        ...session,
        last_activity_at: now,
        expires_at: newExpiresAt,
      };
    }
  } catch (err) {
    // Database tidak dapat dijangkau, gunakan mock store
  }

  // Cek di mockStore
  const mockSess = mockStore.sessions.get(token_hash);
  if (!mockSess) return null;

  const mockUser = mockStore.users.find((u) => u.id === mockSess.user_id);
  const mockHasActiveRole = mockUser
    ? mockUser.roles.some((r) => r.role === mockSess.active_role)
    : false;
  const mockIsVerified = mockUser
    ? mockUser.verification_status === 'VERIFIED'
    : false;

  if (!mockUser || !mockUser.is_active || !mockIsVerified || !mockHasActiveRole) {
    mockStore.sessions.delete(token_hash);
    return null;
  }

  const isExpired =
    now.getTime() > mockSess.expires_at.getTime() ||
    now.getTime() - mockSess.last_activity_at.getTime() > IDLE_TIMEOUT_MS;

  if (isExpired) {
    mockStore.sessions.delete(token_hash);
    return null;
  }

  mockSess.last_activity_at = now;
  mockSess.expires_at = new Date(now.getTime() + IDLE_TIMEOUT_MS);

  return {
    ...mockSess,
    user: mockUser as any,
  };
}

/**
 * Menghapus sesi dari basis data saat pengguna logout
 */
export async function destroySession(rawToken: string): Promise<void> {
  if (!rawToken) return;

  const token_hash = hashSessionToken(rawToken);
  try {
    await prisma.session.deleteMany({
      where: { token_hash },
    }).catch(() => null);
  } catch {
    // ignore
  }
  mockStore.sessions.delete(token_hash);
}

/**
 * Memutus seluruh sesi aktif milik suatu pengguna secara instan (mis. saat peran dicabut,
 * pergantian KAPRODI, penolakan verifikasi, atau penonaktifan akun oleh Sekretaris PPM/Admin).
 */
export async function invalidateUserSessions(userId: string): Promise<number> {
  if (!userId) return 0;

  let removedCount = 0;
  try {
    const res = await prisma.session.deleteMany({
      where: { user_id: userId },
    });
    removedCount += res.count;
  } catch {
    // Fallback in-memory mock store
  }

  for (const [tokenHash, sess] of mockStore.sessions.entries()) {
    if (sess.user_id === userId) {
      mockStore.sessions.delete(tokenHash);
      removedCount += 1;
    }
  }

  return removedCount;
}

/**
 * Menanamkan token sesi ke cookie HTTP dengan konfigurasi keamanan OWASP ASVS (Kontrol 3.3.1)
 */
export async function setSessionCookie(token: string): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.set(getSessionCookieName(), token, getSessionCookieOptions());
  } catch {
    // Abaikan jika dipanggil di luar request context
  }
}

/**
 * Menghapus cookie sesi dari peramban (baik __Secure-session_token maupun session_token)
 */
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

/**
 * Mengambil sesi saat ini dari cookie request aktif dan memperbarui idle timeout jika valid
 */
export async function getCurrentSession(providedToken?: string): Promise<SessionWithUser | null> {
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
