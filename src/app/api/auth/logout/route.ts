import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  ALL_SESSION_COOKIE_NAMES,
  clearSessionCookie,
  clearSessionCookiesOnResponse,
  destroySession,
  extractSessionTokenFromRequest,
  validateSession,
} from '@/lib/auth/session';
import { extractClientIp, logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/auth/logout
 * OWASP ASVS v5.0.0-7.4.1 & 14.3.1:
 * Menghapus rekaman sesi di PostgreSQL sehingga replay token lama langsung ditolak 401,
 * serta menghapus seluruh varian cookie sesi dan storage klien.
 */
export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);
  let sessionToken: string | undefined;

  try {
    const cookieStore = await cookies();
    for (const name of ALL_SESSION_COOKIE_NAMES) {
      const val = cookieStore.get(name)?.value;
      if (val) {
        sessionToken = val;
        break;
      }
    }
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

  clearSessionCookiesOnResponse(response);
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  response.headers.set('Clear-Site-Data', '"storage"');

  return response;
}
