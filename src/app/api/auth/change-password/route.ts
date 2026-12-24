import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import {
  extractSessionTokenFromRequest,
  getCurrentSession,
  getSessionCookieName,
  getSessionCookieOptions,
  invalidateUserSessions,
  regenerateSession,
  setSessionCookie,
} from '@/lib/auth/session';
import { hashPassword, validatePassword, verifyPassword } from '@/lib/auth/password';
import {
  checkScopedRateLimit,
  recordScopedFailedAttempt,
  resetScopedRateLimit,
} from '@/lib/auth/rate-limit';
import {
  ACTION_PASSWORD_CHANGED,
  getNextPasswordChangedTimestamp,
} from '@/lib/auth/activation';
import { extractClientIp, logAuditEvent } from '@/lib/security/audit';
import { changePasswordSchema } from '@/lib/validation/authSchemas';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

/**
 * POST /api/auth/change-password
 * OWASP ASVS v5.0.0-6.2.2, 6.2.3, 6.2.4, 6.2.5, 6.2.8, 6.3.1, 6.4.1, 7.2.4:
 * - Tersedia untuk seluruh pengguna terautentikasi (termasuk pengguna dengan mustChangePassword = true).
 * - Wajib memverifikasi currentPassword mentah (tanpa trim/case-folding) & newPassword terhadap kebijakan modern.
 * - Menyimpan hash scrypt baru, menghapus status mustChangePassword, meregenerasi sesi saat ini,
 *   dan memutus seluruh sesi lain milik akun tersebut.
 */
export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);

  const tokenFromReq = extractSessionTokenFromRequest(request);
  const session = await getCurrentSession(tokenFromReq);
  if (!session) {
    return NextResponse.json(
      { error: 'Sesi telah kedaluwarsa atau tidak terautentikasi' },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const rateLimitId = session.user.nip || session.user.id;
  const limitStatus = checkScopedRateLimit('change-password', clientIp, rateLimitId);
  if (limitStatus.isBlocked) {
    const retrySec = limitStatus.retryAfterSeconds ?? 60;
    return NextResponse.json(
      {
        error: 'Terlalu banyak percobaan penggantian kata sandi. Silakan coba lagi nanti.',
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format permintaan tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || 'Data perubahan kata sandi tidak valid',
      },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { currentPassword, newPassword } = parsed.data;

  // ASVS v5.0.0-6.2.3 & 6.2.8: Verifikasi currentPassword mentah tanpa trim/modifikasi
  const isCurrentValid = await verifyPassword(currentPassword, session.user.passwordHash);
  if (!isCurrentValid) {
    recordScopedFailedAttempt('change-password', clientIp, rateLimitId);

    await logAuditEvent({
      actorId: session.user.id,
      activeRole: session.activeRole,
      action: 'PASSWORD_CHANGE_FAILED',
      targetType: 'AUTH',
      targetId: session.user.id,
      metadata: { reason: 'INVALID_CURRENT_PASSWORD' },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      { error: 'Kata sandi saat ini tidak sesuai.' },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  if (currentPassword === newPassword) {
    return NextResponse.json(
      { error: 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  // ASVS v5.0.0-6.2.1, 6.2.4, 6.2.5: Validasi panjang >= 12, bukan top 3000, tanpa batasan komposisi
  const policyCheck = validatePassword(newPassword, session.user.nip, session.user.email);
  if (!policyCheck.isValid) {
    return NextResponse.json(
      { error: policyCheck.error || 'Kata sandi baru tidak memenuhi kebijakan keamanan.' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  // ASVS v5.0.0-6.2.8: Hash scrypt tanpa pemotongan 72-byte
  const newPasswordHash = await hashPassword(newPassword, session.user.nip, session.user.email);
  const changedAt = await getNextPasswordChangedTimestamp(session.user.id);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: session.user.id },
      data: {
        passwordHash: newPasswordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        activeRole: session.activeRole,
        action: ACTION_PASSWORD_CHANGED,
        targetType: 'AUTH',
        targetId: session.user.id,
        fromStatus: 'ACTIVE',
        toStatus: 'PASSWORD_UPDATED',
        metadata: {
          nip: session.user.nip,
          hashAlgorithm: 'scrypt',
        },
        ipAddress: clientIp.slice(0, 64),
        createdAt: changedAt,
      },
    });
  });

  resetScopedRateLimit('change-password', clientIp, rateLimitId);

  // ASVS v5.0.0-7.2.4: Regenerasi token sesi saat ini & cabut seluruh sesi lain milik akun ini
  const { token: newToken, session: newSession } = await regenerateSession(
    session.id,
    session.user.id,
    session.activeRole,
    {
      ipAddress: clientIp,
      userAgent: request.headers.get('user-agent'),
    }
  );
  const revokedOtherSessions = await invalidateUserSessions(session.user.id, newSession.id);

  await setSessionCookie(newToken);

  const response = NextResponse.json(
    {
      success: true,
      message: 'Kata sandi berhasil diperbarui dan sesi Anda telah diregenerasi.',
      mustChangePassword: false,
      revokedOtherSessions,
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );

  response.cookies.set(getSessionCookieName(), newToken, getSessionCookieOptions());

  return response;
}
