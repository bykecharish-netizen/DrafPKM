import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookiesOnResponse,
  extractSessionTokenFromRequest,
  getCurrentSession,
} from '@/lib/auth/session';
import { isPasswordChangeRequired } from '@/lib/auth/activation';

export async function GET(request: NextRequest) {
  const tokenFromReq = extractSessionTokenFromRequest(request);
  const session = await getCurrentSession(tokenFromReq);

  if (!session) {
    const errorRes = NextResponse.json(
      { error: 'Tidak terautentikasi atau sesi telah kedaluwarsa' },
      { status: 401 }
    );
    clearSessionCookiesOnResponse(errorRes);
    errorRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    return errorRes;
  }

  const activeRoles = session.user.roles
    .filter((r) => r.isActive)
    .map((r) => r.role);

  const mustChangePassword = await isPasswordChangeRequired(session.user.id);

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
    mustChangePassword,
  };

  const response = NextResponse.json({ user: userResponse }, { status: 200 });
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  return response;
}
