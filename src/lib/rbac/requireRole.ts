import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import {
  extractSessionTokenFromRequest,
  getCurrentSession,
  SessionWithUser,
} from '@/lib/auth/session';
import { verifyPassword } from '@/lib/auth/password';
import { isPasswordChangeRequired } from '@/lib/auth/activation';
import { extractClientIp, logAuditEvent } from '@/lib/security/audit';

export const ALL_SOP_ROLES: Role[] = [
  Role.PEMOHON,
  Role.KAPRODI,
  Role.STAF_DATA_PPM,
  Role.SEKRETARIS_PPM,
  Role.KAPUS_PPM,
  Role.ADMIN_UMUM_PPM,
  Role.REVIEWER,
  Role.DIREKTUR,
];

export interface RoleAuthSuccess {
  authorized: true;
  session: SessionWithUser;
  user: SessionWithUser['user'];
  activeRole: Role;
  clientIp: string;
}

export interface RoleAuthFailure {
  authorized: false;
  response: NextResponse;
  clientIp: string;
}

export type RoleAuthResult = RoleAuthSuccess | RoleAuthFailure;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

/**
 * Guard terpusat berprinsip Default Deny:
 * Memvalidasi sesi server, keabsahan activeRole pada tabel UserRole (isActive = true),
 * dan pencocokan terhadap daftar peran yang diizinkan (allowedRoles).
 */
export async function requireRole(
  request: NextRequest | Request,
  allowedRoles: Role[],
  actionContext?: string
): Promise<RoleAuthResult> {
  const clientIp = extractClientIp(request);
  const tokenFromReq = extractSessionTokenFromRequest(request);

  // 1. Validasi sesi server
  const session = await getCurrentSession(tokenFromReq);
  if (!session) {
    await logAuditEvent({
      actorId: null,
      activeRole: null,
      action: 'UNAUTHORIZED_ACCESS_ATTEMPT',
      targetType: 'AUTHZ',
      targetId: actionContext ?? request.url,
      metadata: { reason: 'MISSING_OR_EXPIRED_SESSION' },
      ipAddress: clientIp,
    });

    return {
      authorized: false,
      clientIp,
      response: NextResponse.json(
        { error: 'Sesi telah kedaluwarsa atau tidak terautentikasi' },
        { status: 401, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  const activeRole = session.activeRole;

  // 2. Verifikasi langsung terhadap tabel UserRole di DB bahwa peran masih dimiliki & aktif
  const activeAssignment = await prisma.userRole
    .findFirst({
      where: {
        userId: session.user.id,
        role: activeRole,
        isActive: true,
      },
      select: { id: true },
    })
    .catch(() => null);

  if (!activeAssignment) {
    await logAuditEvent({
      actorId: session.user.id,
      activeRole,
      action: 'ROLE_SPOOFING_OR_REVOKED_DETECTED',
      targetType: 'AUTHZ',
      targetId: actionContext ?? request.url,
      metadata: { attemptedRole: activeRole },
      ipAddress: clientIp,
    });

    return {
      authorized: false,
      clientIp,
      response: NextResponse.json(
        { error: 'Akses ditolak: integritas atau status aktif peran tidak valid' },
        { status: 403, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  // 2.5 ASVS v5.0.0-6.4.1: Paksa penggantian kata sandi awal sebelum akses fitur operasional PKM
  const mustChangePassword = await isPasswordChangeRequired(session.user.id);
  if (mustChangePassword) {
    return {
      authorized: false,
      clientIp,
      response: NextResponse.json(
        {
          error: 'Anda wajib mengganti kata sandi awal sebelum mengakses fitur SIM-PKM.',
          code: 'PASSWORD_CHANGE_REQUIRED',
        },
        { status: 403, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  // 3. Penegakan RBAC berbasis activeRole (Default Deny)
  if (!allowedRoles.includes(activeRole)) {
    await logAuditEvent({
      actorId: session.user.id,
      activeRole,
      action: 'ACCESS_DENIED_RBAC',
      targetType: 'AUTHZ',
      targetId: actionContext ?? request.url,
      metadata: {
        activeRole,
        allowedRoles,
      },
      ipAddress: clientIp,
    });

    return {
      authorized: false,
      clientIp,
      response: NextResponse.json(
        { error: 'Akses ditolak: Anda tidak memiliki wewenang untuk tindakan ini' },
        { status: 403, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  return {
    authorized: true,
    session,
    user: session.user,
    activeRole,
    clientIp,
  };
}

/**
 * Alias guard autentikasi untuk endpoint yang dapat diakses seluruh 8 peran SOP
 * (tetap menyaring data di tingkat query berdasarkan activeRole).
 */
export async function requireAuth(
  request: NextRequest | Request,
  actionContext?: string
): Promise<RoleAuthResult> {
  return requireRole(request, ALL_SOP_ROLES, actionContext);
}

/**
 * Verifikasi ulang kata sandi pengguna untuk aksi pengesahan/TTE/kunci reviu sensitif.
 */
export async function verifyActionPassword(
  userId: string,
  password: string,
  activeRole: Role,
  targetId: string,
  clientIp: string,
  actionName: string
): Promise<{ valid: boolean; response?: NextResponse }> {
  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });

  const ok = dbUser ? await verifyPassword(password, dbUser.passwordHash) : false;
  if (!ok) {
    await logAuditEvent({
      actorId: userId,
      activeRole,
      action: `${actionName}_AUTH_FAILED`,
      targetType: 'AUTHZ',
      targetId,
      metadata: { reason: 'INVALID_CONFIRMATION_PASSWORD' },
      ipAddress: clientIp,
    });

    return {
      valid: false,
      response: NextResponse.json(
        { error: 'Kata sandi konfirmasi salah. Tindakan pengesahan ditolak.' },
        { status: 401, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  return { valid: true };
}
