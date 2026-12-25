import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { DUMMY_PASSWORD_HASH, verifyPassword } from '@/lib/auth/password';
import {
  checkRateLimit,
  checkRateLimitPersistent,
  normalizeRateLimitIdentifier,
  recordAccountFailedAttempt,
  recordFailedAttempt,
  resetAccountFailedAttempts,
  resetRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSession,
  destroySession,
  extractSessionTokenFromRequest,
  getSessionCookieName,
  getSessionCookieOptions,
  setSessionCookie,
} from '@/lib/auth/session';
import { isPasswordChangeRequired } from '@/lib/auth/activation';
import { extractClientIp, logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';
import { loginSchema } from '@/lib/validation/authSchemas';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const UNIFORM_AUTH_ERROR = 'NIP/email atau kata sandi salah';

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

  // 1. Pemeriksaan cepat in-memory rate limit sebelum Zod (0 ms, tanpa query DB duplikat).
  // Pengecekan persisten di DB hanya dijalankan sekali pada cabang yang relevan di bawah.
  const fastMemLimit = checkRateLimit(clientIp, rateLimitTarget);
  if (fastMemLimit.isBlocked) {
    const retrySec = fastMemLimit.retryAfterSeconds ?? 60;
    await logAuditEvent({
      actorId: null,
      activeRole: null,
      action: 'LOGIN_BLOCKED_RATE_LIMIT',
      targetType: 'AUTH',
      targetId: rateLimitTarget,
      metadata: {
        retryAfterSeconds: retrySec,
        reason: fastMemLimit.reason ?? 'PAIR_WINDOW_LIMIT',
      },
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

  // 2. Validasi Zod ketat (.strict()) — password mentah tanpa trim/modifikasi (ASVS v5.0.0-6.2.8)
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    const invalidPayloadLimit = await checkRateLimitPersistent(clientIp, rateLimitTarget, {
      onlyInvalidPayload: true,
    });
    if (invalidPayloadLimit.isBlocked) {
      const retrySec = invalidPayloadLimit.retryAfterSeconds ?? 60;
      await logAuditEvent({
        actorId: null,
        activeRole: null,
        action: 'LOGIN_BLOCKED_RATE_LIMIT',
        targetType: 'AUTH',
        targetId: rateLimitTarget,
        metadata: {
          retryAfterSeconds: retrySec,
          reason: invalidPayloadLimit.reason ?? 'PAIR_WINDOW_LIMIT',
        },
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
    // 3. ASVS v5.0.0-6.1.1 & 6.3.1: Cek rate limit & progressive cooldown per (IP, identifier)
    // tanpa global account lockout sehingga tidak menyebabkan malicious account lockout DoS.
    const rateLimitStatus = await checkRateLimitPersistent(clientIp, sanitizedIdentifier);
    if (rateLimitStatus.isBlocked) {
      const retrySec = rateLimitStatus.retryAfterSeconds ?? 60;
      await logAuditEvent({
        actorId: null,
        activeRole: null,
        action: 'LOGIN_BLOCKED_RATE_LIMIT',
        targetType: 'AUTH',
        targetId: sanitizedIdentifier,
        metadata: {
          retryAfterSeconds: retrySec,
          reason: rateLimitStatus.reason ?? 'PAIR_WINDOW_LIMIT',
        },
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

    // 4. Cari akun pengguna di PostgreSQL (Prisma parameterized query)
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

    // 5. Verifikasi kata sandi eksak konstan-waktu (ASVS v5.0.0-6.2.8: tanpa trim/lowercase/truncation)
    const isPasswordValid = user
      ? await verifyPassword(parsed.data.password, user.passwordHash)
      : await verifyPassword(parsed.data.password, DUMMY_PASSWORD_HASH).then(() => false);

    const activeRoles = user ? user.roles.map((r) => r.role) : [];
    const canAuthenticate =
      !!user &&
      user.isActive &&
      user.verificationStatus === 'VERIFIED' &&
      user.availabilityStatus !== 'NONAKTIF' &&
      activeRoles.length > 0 &&
      isPasswordValid;

    if (!canAuthenticate) {
      const limitAfterFailure = recordFailedAttempt(clientIp, sanitizedIdentifier);
      if (user) {
        await recordAccountFailedAttempt(user.id);
      }

      await logAuditEvent({
        actorId: user?.id ?? null,
        activeRole: null,
        action: 'LOGIN_FAILED',
        targetType: 'AUTH',
        targetId: sanitizedIdentifier,
        metadata: {
          reason: 'AUTHENTICATION_FAILED',
          remainingAttempts: limitAfterFailure.remainingAttempts,
        },
        ipAddress: clientIp,
      });

      // Pesan error generik identik (Anti-Enumerasi)
      return NextResponse.json(
        { error: UNIFORM_AUTH_ERROR },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    // 6. Login berhasil: reset rate limiter untuk pasangan (IP, identifier) & hindari write DB no-op
    resetRateLimit(clientIp, sanitizedIdentifier);
    if (user.failedLoginAttempts > 0 || user.lockedUntil !== null) {
      await resetAccountFailedAttempts(user.id);
    }

    // 7. ASVS v5.0.0-7.2.4: Regenerasi sesi — cabut token sesi lama pada request (jika ada)
    const existingToken = extractSessionTokenFromRequest(request);
    if (existingToken) {
      await destroySession(existingToken);
    }

    // Tentukan peran aktif awal (prioritaskan PEMOHON bila memiliki multi-peran)
    const defaultRole: Role = activeRoles.includes(Role.PEMOHON)
      ? Role.PEMOHON
      : activeRoles[0];

    const userAgent = request.headers.get('user-agent');
    const [{ token, session }, mustChangePassword] = await Promise.all([
      createSession(user.id, defaultRole, {
        ipAddress: clientIp,
        userAgent,
      }),
      isPasswordChangeRequired(user.id),
    ]);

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
        sessionRegenerated: Boolean(existingToken),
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
          mustChangePassword,
        },
      },
      { status: 200 }
    );

    response.cookies.set(getSessionCookieName(), token, getSessionCookieOptions());
    response.headers.set('Cache-Control', NO_CACHE_HEADERS['Cache-Control']);

    return response;
  } catch (err) {
    // ASVS v5.0.0-13.4.2 & 15.2.3: Sanitasi log error tanpa membocorkan stack trace / detail DB mentah
    console.error(
      '[AUTH_LOGIN_ERROR]',
      sanitizeLogInput(err instanceof Error ? err.message : 'Unknown login error')
    );
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses login' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
