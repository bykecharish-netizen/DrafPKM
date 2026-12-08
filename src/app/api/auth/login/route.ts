import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { verifyPassword } from '@/lib/auth/password';
import {
  checkAccountLockout,
  checkRateLimitPersistent,
  normalizeRateLimitIdentifier,
  recordAccountFailedAttempt,
  recordFailedAttempt,
  resetAccountFailedAttempts,
  resetRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSession,
  getSessionCookieName,
  getSessionCookieOptions,
  setSessionCookie,
} from '@/lib/auth/session';
import { extractClientIp, logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';
import { loginSchema } from '@/lib/validation/authSchemas';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const UNIFORM_AUTH_ERROR = 'NIP/email atau kata sandi salah';
// Hash dummy valid untuk mitigasi perbedaan waktu komputasi saat akun tidak ditemukan
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKcEeO7H0xR2sW8f9x3x6V5r7n1n9o2p3q4r.';

export { loginSchema };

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

  // Izinkan alias nip / nip_npm / email ke identifier hanya jika identifier belum diisi
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const rawBody = body as Record<string, unknown>;
    if (rawBody.identifier === undefined) {
      if (typeof rawBody.nip === 'string') {
        rawBody.identifier = rawBody.nip;
        delete rawBody.nip;
      } else if (typeof rawBody.nip_npm === 'string') {
        rawBody.identifier = rawBody.nip_npm;
        delete rawBody.nip_npm;
      } else if (typeof rawBody.email === 'string') {
        rawBody.identifier = rawBody.email;
        delete rawBody.email;
      }
    }
  }

  const rawIdentifierCandidate =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? String((body as Record<string, unknown>).identifier || '')
      : '';
  const sanitizedRawId = sanitizeLogInput(rawIdentifierCandidate);
  const rateLimitTarget = normalizeRateLimitIdentifier(sanitizedRawId || clientIp);

  // 1. Pemeriksaan Rate Limit payload ilegal per target SEBELUM validasi Zod
  const preCheckLimit = await checkRateLimitPersistent(clientIp, rateLimitTarget, {
    onlyInvalidPayload: true,
  });
  if (preCheckLimit.isBlocked) {
    const retrySec = preCheckLimit.retryAfterSeconds ?? 900;
    await logAuditEvent({
      actorId: null,
      activeRole: null,
      action: 'LOGIN_BLOCKED_RATE_LIMIT',
      targetType: 'AUTH',
      targetId: rateLimitTarget,
      metadata: { retryAfterSeconds: retrySec },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        error: 'Terlalu banyak percobaan login gagal. Silakan coba lagi nanti.',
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

  // 2. Validasi Zod ketat (.strict())
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    recordFailedAttempt(clientIp, rateLimitTarget);

    await logAuditEvent({
      actorId: null,
      activeRole: null,
      action: 'LOGIN_INVALID_PAYLOAD',
      targetType: 'AUTH',
      targetId: rateLimitTarget,
      metadata: { reason: 'SCHEMA_VALIDATION_FAILED' },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: UNIFORM_AUTH_ERROR },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const inputIdentifier = parsed.data.identifier;
  const sanitizedIdentifier = normalizeRateLimitIdentifier(sanitizeLogInput(inputIdentifier));

  try {
    // 3. Cari akun pengguna di PostgreSQL (Prisma parameterized query)
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { nip: inputIdentifier },
          { email: { equals: inputIdentifier, mode: 'insensitive' } },
        ],
      },
      include: {
        roles: {
          where: { isActive: true },
        },
      },
    });

    // 4. Batas maksimal 5 kali gagal login PER AKUN (atau per identifier jika akun tidak terdaftar)
    if (user) {
      const lockStatus = checkAccountLockout({
        failedLoginAttempts: user.failedLoginAttempts,
        lockedUntil: user.lockedUntil,
      });

      if (lockStatus.isBlocked) {
        const retrySec = lockStatus.retryAfterSeconds ?? 900;
        await logAuditEvent({
          actorId: user.id,
          activeRole: null,
          action: 'LOGIN_BLOCKED_LOCKOUT',
          targetType: 'AUTH',
          targetId: sanitizedIdentifier,
          metadata: { retryAfterSeconds: retrySec },
          ipAddress: clientIp,
        });

        return NextResponse.json(
          {
            error: 'Terlalu banyak percobaan login gagal. Silakan coba lagi nanti.',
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
    } else {
      const rateLimitStatus = await checkRateLimitPersistent(clientIp, sanitizedIdentifier);
      if (rateLimitStatus.isBlocked) {
        const retrySec = rateLimitStatus.retryAfterSeconds ?? 900;
        await logAuditEvent({
          actorId: null,
          activeRole: null,
          action: 'LOGIN_BLOCKED_RATE_LIMIT',
          targetType: 'AUTH',
          targetId: sanitizedIdentifier,
          metadata: { retryAfterSeconds: retrySec },
          ipAddress: clientIp,
        });

        return NextResponse.json(
          {
            error: 'Terlalu banyak percobaan login gagal. Silakan coba lagi nanti.',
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
    }

  // 5. Verifikasi kata sandi konstan-waktu (memakai hash dummy jika user tidak ada)
  const isPasswordValid = user
    ? await verifyPassword(parsed.data.password, user.passwordHash)
    : await verifyPassword(parsed.data.password, DUMMY_BCRYPT_HASH).then(() => false);

  const activeRoles = user ? user.roles.map((r) => r.role) : [];
  const canAuthenticate =
    !!user &&
    user.isActive &&
    user.verificationStatus === 'VERIFIED' &&
    activeRoles.length > 0 &&
    isPasswordValid;

  if (!canAuthenticate) {
    if (user) {
      await recordAccountFailedAttempt(user.id);
    } else {
      recordFailedAttempt(clientIp, sanitizedIdentifier);
    }

    await logAuditEvent({
      actorId: user?.id ?? null,
      activeRole: null,
      action: 'LOGIN_FAILED',
      targetType: 'AUTH',
      targetId: sanitizedIdentifier,
      metadata: { reason: 'AUTHENTICATION_FAILED' },
      ipAddress: clientIp,
    });

    // Pesan error generik identik (Anti-Enumerasi ASVS V2)
    return NextResponse.json(
      { error: UNIFORM_AUTH_ERROR },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  // 6. Login berhasil: reset rate limiter & counter lockout database
  resetRateLimit(clientIp, sanitizedIdentifier);
  await resetAccountFailedAttempts(user.id);

  // Tentukan peran aktif awal (prioritaskan PEMOHON bila memiliki multi-peran)
  const defaultRole: Role = activeRoles.includes(Role.PEMOHON)
    ? Role.PEMOHON
    : activeRoles[0];

  // 7. Regenerasi ID sesi baru dengan CSPRNG 256-bit (anti Session Fixation)
  const userAgent = request.headers.get('user-agent');
  const { token, session } = await createSession(user.id, defaultRole, {
    ipAddress: clientIp,
    userAgent,
  });

  await setSessionCookie(token);

  await logAuditEvent({
    actorId: user.id,
    activeRole: defaultRole,
    action: 'LOGIN_SUCCESS',
    targetType: 'AUTH',
    targetId: session.id,
    fromStatus: null,
    toStatus: defaultRole,
    metadata: {
      nip: user.nip,
      activeRole: defaultRole,
    },
    ipAddress: clientIp,
  });

  const response = NextResponse.json(
    {
      message: 'Login berhasil',
      user: {
        id: user.id,
        nip: user.nip,
        email: user.email,
        namaLengkap: user.namaLengkap,
        gelar: user.gelar,
        jabatan: user.jabatan ?? null,
        prodi: user.prodi,
        kelompokKeilmuan: user.kelompokKeilmuan,
        noHp: user.noHp,
        isActive: user.isActive,
        verificationStatus: user.verificationStatus,
        availabilityStatus: user.availabilityStatus,
        roles: activeRoles,
        activeRole: defaultRole,
      },
    },
    { status: 200 }
  );

    response.cookies.set(getSessionCookieName(), token, getSessionCookieOptions());
    response.headers.set('Cache-Control', NO_CACHE_HEADERS['Cache-Control']);

    return response;
  } catch (err) {
    console.error('[AUTH_LOGIN_ERROR]', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses login' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
