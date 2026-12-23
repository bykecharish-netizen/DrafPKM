import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { issueActivationCode } from '@/lib/auth/activation';
import { logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';
import { issueActivationCodeSchema } from '@/lib/validation/authSchemas';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

/**
 * POST /api/auth/activation-code
 * OWASP ASVS v5.0.0-6.4.1, 8.2.1, 8.2.2, 8.3.1:
 * Menerbitkan kode aktivasi / faktor awal CSPRNG yang berumur pendek (default 15 menit)
 * dan hanya berlaku satu kali pakai untuk akun pengguna target oleh pejabat berwenang,
 * dengan pencegahan privilege escalation lintas-hierarki peran.
 */
export async function POST(request: NextRequest) {
  const authResult = await requireRole(
    request,
    [Role.KAPUS_PPM, Role.DIREKTUR, Role.ADMIN_UMUM_PPM],
    'ISSUE_ACTIVATION_CODE'
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = issueActivationCodeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Permintaan penerbitan kode aktivasi tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  try {
    const targetUser = await prisma.user.findFirst({
      where: parsed.data.userId
        ? { id: parsed.data.userId }
        : { nip: parsed.data.nip },
      select: {
        id: true,
        nip: true,
        namaLengkap: true,
        email: true,
        isActive: true,
        verificationStatus: true,
        roles: {
          where: { isActive: true },
          select: { role: true },
        },
      },
    });

    if (!targetUser || !targetUser.isActive || targetUser.verificationStatus !== 'VERIFIED') {
      return NextResponse.json(
        { error: 'Akun target tidak ditemukan atau tidak aktif.' },
        { status: 404, headers: NO_CACHE_HEADERS }
      );
    }

    // ASVS v5.0.0-8.2.2: Cegah privilege escalation (aktor berwenang lebih rendah tidak boleh
    // menerbitkan kode aktivasi / reset faktor awal untuk akun pimpinan yang lebih tinggi).
    const targetRoles = targetUser.roles.map((r) => r.role);
    const targetIsDirektur = targetRoles.includes(Role.DIREKTUR);
    const targetIsKapus = targetRoles.includes(Role.KAPUS_PPM);

    const forbiddenEscalation =
      (targetIsDirektur && authResult.activeRole !== Role.DIREKTUR) ||
      (targetIsKapus &&
        authResult.activeRole !== Role.DIREKTUR &&
        authResult.activeRole !== Role.KAPUS_PPM);

    if (forbiddenEscalation) {
      await logAuditEvent({
        actorId: authResult.user.id,
        activeRole: authResult.activeRole,
        action: 'ACTIVATION_CODE_ESCALATION_BLOCKED',
        targetType: 'AUTHZ',
        targetId: targetUser.id,
        metadata: {
          actorRole: authResult.activeRole,
          targetRoles,
        },
        ipAddress: authResult.clientIp,
      });

      return NextResponse.json(
        { error: 'Akses ditolak: Anda tidak berwenang menerbitkan kode aktivasi untuk akun pimpinan tersebut.' },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }

    const ttlMs = parsed.data.ttlMinutes ? parsed.data.ttlMinutes * 60 * 1000 : undefined;

    const issued = await issueActivationCode({
      actorId: authResult.user.id,
      actorRole: authResult.activeRole,
      targetUserId: targetUser.id,
      targetNip: targetUser.nip,
      clientIp: authResult.clientIp,
      ttlMs,
    });

    return NextResponse.json(
      {
        success: true,
        message:
          'Kode aktivasi sekali pakai berhasil diterbitkan. Wajib ditebus sebelum kedaluwarsa dan diganti dengan kata sandi baru.',
        data: {
          targetUserId: targetUser.id,
          targetNip: targetUser.nip,
          targetNama: targetUser.namaLengkap,
          activationCode: issued.activationCode,
          expiresAt: issued.expiresAt.toISOString(),
          expiresInSeconds: issued.expiresInSeconds,
        },
      },
      { status: 201, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    console.error(
      '[AUTH_ACTIVATION_CODE_ERROR]',
      sanitizeLogInput(err instanceof Error ? err.message : 'Unknown activation code error')
    );
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat menerbitkan kode aktivasi.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
