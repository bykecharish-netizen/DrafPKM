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
    const session = await validateSession(sessionToken);

    await destroySession(sessionToken);

    if (session) {
      await logAuditEvent({
        actorId: session.user.id,
        activeRole: session.activeRole,
        action: 'LOGOUT',
        targetType: 'SESSION',
        targetId: session.id,
        fromStatus: session.activeRole,
        toStatus: 'DESTROYED',
        metadata: {
          nip: session.user.nip,
        },
        ipAddress: clientIp,
      });
    }
  }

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
