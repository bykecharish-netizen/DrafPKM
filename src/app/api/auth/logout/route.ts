import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  SESSION_COOKIE_NAME,
  SECURE_SESSION_COOKIE_NAME,
  destroySession,
  clearSessionCookie,
  extractSessionTokenFromRequest,
  getSessionCookieName,
  getSessionCookieOptions,
  validateSession,
} from '@/lib/auth/session';
import { extractClientIp, logAuditEvent } from '@/lib/security/audit';

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);
  let sessionToken: string | undefined;

  try {
    const cookieStore = await cookies();
    sessionToken =
      cookieStore.get(SECURE_SESSION_COOKIE_NAME)?.value ||
      cookieStore.get(SESSION_COOKIE_NAME)?.value;
  } catch {
    // Dipanggil di luar request context
  }

  if (!sessionToken) {
    sessionToken = extractSessionTokenFromRequest(request);
  }

  if (sessionToken) {
    // Ambil informasi sesi sebelum dihapus untuk pencatatan audit log
    const session = await validateSession(sessionToken);

    // 1. Hapus rekaman sesi di basis data
    await destroySession(sessionToken);

    // 2. Catat aktivitas logout ke audit log
    if (session) {
      await logAuditEvent({
        actor_id: session.user.id,
        active_role: session.active_role,
        ip_address: clientIp,
        action_type: 'LOGOUT',
        target_id: session.id,
        status_code: 200,
        details: `Pengguna ${session.user.nama_lengkap} (${session.user.nip_npm}) berhasil keluar. Sesi ditutup.`,
      });
    }
  }

  // 3. Bersihkan cookie sesi di peramban
  await clearSessionCookie();

  const response = NextResponse.json(
    { message: 'Logout berhasil' },
    { status: 200 }
  );

  response.cookies.set(getSessionCookieName(), '', getSessionCookieOptions(0));
  if (getSessionCookieName() !== SESSION_COOKIE_NAME) {
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...getSessionCookieOptions(0),
      secure: false,
    });
  }

  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  return response;
}
