import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  extractSessionTokenFromRequest,
  getCurrentSession,
  getSessionCookieName,
  getSessionCookieOptions,
} from '@/lib/auth/session';

export async function GET(request: NextRequest) {
  const tokenFromReq = extractSessionTokenFromRequest(request);
  const session = await getCurrentSession(tokenFromReq);

  if (!session) {
    const errorRes = NextResponse.json(
      { error: 'Tidak terautentikasi atau sesi telah kedaluwarsa' },
      { status: 401 }
    );
    errorRes.cookies.set(getSessionCookieName(), '', getSessionCookieOptions(0));
    if (getSessionCookieName() !== SESSION_COOKIE_NAME) {
      errorRes.cookies.set(SESSION_COOKIE_NAME, '', {
        ...getSessionCookieOptions(0),
        secure: false,
      });
    }
    errorRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    return errorRes;
  }

  const activeRoles = session.user.roles
    .filter((r) => r.isActive)
    .map((r) => r.role);

  // DTO profil aman tanpa menyertakan passwordHash, failedLoginAttempts, atau lockedUntil
  const userResponse = {
    id: session.user.id,
    nip: session.user.nip,
    email: session.user.email,
    namaLengkap: session.user.namaLengkap,
    gelar: session.user.gelar,
    jabatan: session.user.jabatan ?? null,
    prodi: session.user.prodi,
    kelompokKeilmuan: session.user.kelompokKeilmuan,
    noHp: session.user.noHp,
    isActive: session.user.isActive,
    verificationStatus: session.user.verificationStatus,
    availabilityStatus: session.user.availabilityStatus,
    roles: activeRoles,
    activeRole: session.activeRole,
  };

  const response = NextResponse.json({ user: userResponse }, { status: 200 });
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  return response;
}
