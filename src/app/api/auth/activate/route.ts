import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { redeemActivationCode } from '@/lib/auth/activation';
import {
  checkScopedRateLimit,
  normalizeRateLimitIdentifier,
  recordScopedFailedAttempt,
  resetScopedRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSession,
  destroySession,
  extractSessionTokenFromRequest,
  getSessionCookieName,
  getSessionCookieOptions,
  setSessionCookie,
} from '@/lib/auth/session';
import { extractClientIp, logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';
import { redeemActivationCodeSchema } from '@/lib/validation/authSchemas';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const UNIFORM_ACTIVATION_ERROR =
  'Kode aktivasi tidak valid, sudah digunakan, atau telah kedaluwarsa.';

/**
 * POST /api/auth/activate
 * OWASP ASVS v5.0.0-6.3.1, 6.4.1, 7.2.4:
 * - Menebus kode aktivasi CSPRNG sekali pakai yang belum kedaluwarsa.
 * - Langsung menandai kode terpakai (tidak bisa digunakan kedua kalinya).
 * - Mewajibkan pengguna mengganti kata sandi (mustChangePassword = true) sebelum mengakses fitur PKM.
 * - Meregenerasi token sesi (mencabut sesi lama jika ada di cookie request).
 */
export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format permintaan tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const rawId =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? String((body as Record<string, unknown>).identifier || '')
      : '';
  const rateLimitTarget = normalizeRateLimitIdentifier(sanitizeLogInput(rawId) || clientIp);

  const limitStatus = checkScopedRateLimit('activate', clientIp, rateLimitTarget);
  if (limitStatus.isBlocked) {
    const retrySec = limitStatus.retryAfterSeconds ?? 60;
    return NextResponse.json(
      {
        error: 'Terlalu banyak percobaan aktivasi gagal. Silakan coba lagi nanti.',
        retryAfterSeconds: retrySec,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retrySec),
          ...NO_CACHE_HEADERS,
        },
      }
    );
  }

  const parsed = redeemActivationCodeSchema.safeParse(body);
  if (!parsed.success) {
    recordScopedFailedAttempt('activate', clientIp, rateLimitTarget);
    return NextResponse.json(
      { error: UNIFORM_ACTIVATION_ERROR },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const { identifier, activationCode } = parsed.data;
  const cleanTarget = normalizeRateLimitIdentifier(sanitizeLogInput(identifier));

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { nip: identifier },
        { email: { equals: identifier, mode: 'insensitive' } },
      ],
    },
    include: {
      roles: {
        where: { isActive: true },
      },
    },
  });

  const activeRoles = user ? user.roles.map((r) => r.role) : [];
  if (
    !user ||
    !user.isActive ||
    user.verificationStatus !== 'VERIFIED' ||
    user.availabilityStatus === 'NONAKTIF' ||
    activeRoles.length === 0
  ) {
    recordScopedFailedAttempt('activate', clientIp, cleanTarget);
    return NextResponse.json(
      { error: UNIFORM_ACTIVATION_ERROR },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const redeemResult = await redeemActivationCode({
    userId: user.id,
    nip: user.nip,
    email: user.email,
    activationCode,
    clientIp,
  });

  if (!redeemResult.valid) {
    recordScopedFailedAttempt('activate', clientIp, cleanTarget);

    await logAuditEvent({
      actorId: user.id,
      activeRole: null,
      action: 'ACTIVATION_REDEEM_FAILED',
      targetType: 'ACTIVATION',
      targetId: user.id,
      metadata: { reason: redeemResult.reason ?? 'INVALID_OR_EXPIRED' },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: UNIFORM_ACTIVATION_ERROR },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  resetScopedRateLimit('activate', clientIp, cleanTarget);

  // ASVS v5.0.0-7.2.4: Cabut sesi lama pada request jika ada sebelum menerbitkan sesi baru
  const existingToken = extractSessionTokenFromRequest(request);
  if (existingToken) {
    await destroySession(existingToken);
  }

  const defaultRole: Role = activeRoles.includes(Role.PEMOHON)
    ? Role.PEMOHON
    : activeRoles[0];

  const { token, session } = await createSession(user.id, defaultRole, {
    ipAddress: clientIp,
    userAgent: request.headers.get('user-agent'),
  });

  await setSessionCookie(token);

  await logAuditEvent({
    actorId: user.id,
    activeRole: defaultRole,
    action: 'ACTIVATION_LOGIN_SUCCESS',
    targetType: 'SESSION',
    targetId: session.id,
    fromStatus: null,
    toStatus: 'MUST_CHANGE_PASSWORD',
    metadata: { nip: user.nip },
    ipAddress: clientIp,
  });

  const response = NextResponse.json(
    {
      success: true,
      message:
        'Kode aktivasi berhasil diverifikasi. Anda wajib mengganti kata sandi sebelum mengakses fitur SIM-PKM.',
      mustChangePassword: true,
      user: {
        id: user.id,
        nip: user.nip,
        email: user.email,
        namaLengkap: user.namaLengkap,
        roles: activeRoles,
        activeRole: defaultRole,
        mustChangePassword: true,
      },
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );

  response.cookies.set(getSessionCookieName(), token, getSessionCookieOptions());

  return response;
}
