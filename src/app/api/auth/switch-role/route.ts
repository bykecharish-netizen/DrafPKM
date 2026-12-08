import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import {
  extractSessionTokenFromRequest,
  getCurrentSession,
  getSessionCookieName,
  getSessionCookieOptions,
  regenerateSession,
  setSessionCookie,
} from '@/lib/auth/session';
import { extractClientIp, logAuditEvent } from '@/lib/security/audit';
import { switchRoleSchema } from '@/lib/validation/authSchemas';

export { switchRoleSchema };

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);

  // 1. Verifikasi Sesi Aktif di server
  const tokenFromReq = extractSessionTokenFromRequest(request);
  const session = await getCurrentSession(tokenFromReq);
  if (!session) {
    return NextResponse.json(
      { error: 'Sesi telah kedaluwarsa atau tidak terautentikasi' },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  // 2. Parsing & validasi Zod ketat (.strict())
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format permintaan tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const raw = body as Record<string, unknown>;
    if (raw.targetRole === undefined && raw.role !== undefined) {
      raw.targetRole = raw.role;
      delete raw.role;
    }
  }

  const parsed = switchRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Peran yang dipilih tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const requestedRole = parsed.data.targetRole as Role;

  // 3. Periksa langsung ke tabel UserRole di database bahwa requestedRole dimiliki & aktif
  const userRoleRecord = await prisma.userRole.findFirst({
    where: {
      userId: session.user.id,
      role: requestedRole,
      isActive: true,
    },
  });

  if (!userRoleRecord) {
    await logAuditEvent({
      actorId: session.user.id,
      activeRole: session.activeRole,
      action: 'ROLE_SWITCH_FORBIDDEN',
      targetType: 'SESSION',
      targetId: session.id,
      fromStatus: session.activeRole,
      toStatus: requestedRole,
      metadata: {
        requestedRole,
        reason: 'ROLE_NOT_ASSIGNED_OR_INACTIVE',
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: 'Peran tidak diizinkan atau tidak aktif untuk akun ini' },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  const previousRole = session.activeRole;

  // 4. Regenerasi ID sesi & token baru saat perpindahan peran (ASVS V3)
  const { token: newToken, session: newSession } = await regenerateSession(
    session.id,
    session.user.id,
    requestedRole,
    {
      ipAddress: clientIp,
      userAgent: request.headers.get('user-agent'),
    }
  );

  await setSessionCookie(newToken);

  // 5. Catat event ROLE_SWITCHED ke AuditLog
  await logAuditEvent({
    actorId: session.user.id,
    activeRole: requestedRole,
    action: 'ROLE_SWITCHED',
    targetType: 'SESSION',
    targetId: newSession.id,
    fromStatus: previousRole,
    toStatus: requestedRole,
    metadata: {
      nip: session.user.nip,
      previousRole,
      newRole: requestedRole,
      sessionRegenerated: true,
    },
    ipAddress: clientIp,
  });

  const response = NextResponse.json(
    {
      message: 'Peran berhasil diubah',
      activeRole: requestedRole,
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );

  response.cookies.set(getSessionCookieName(), newToken, getSessionCookieOptions());

  return response;
}
