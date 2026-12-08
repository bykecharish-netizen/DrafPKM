import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { requireAuth } from '@/lib/rbac/requireRole';
import { userSelfUpdateSchema } from '@/lib/rbac/dto';
import { NO_CACHE_HEADERS } from '@/lib/rbac/proposalHelpers';
import { logAuditEvent } from '@/lib/security/audit';

export async function GET(request: NextRequest) {
  const authResult = await requireAuth(request, 'GET_OWN_PROFILE');
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, activeRole } = authResult;
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      nip: true,
      email: true,
      namaLengkap: true,
      gelar: true,
      jabatan: true,
      prodi: true,
      kelompokKeilmuan: true,
      noHp: true,
      isActive: true,
      verificationStatus: true,
      availabilityStatus: true,
      roles: {
        where: { isActive: true },
        select: { role: true },
      },
    },
  });

  if (!dbUser) {
    return NextResponse.json(
      { error: 'Pengguna tidak ditemukan' },
      { status: 404, headers: NO_CACHE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        ...dbUser,
        roles: dbUser.roles.map((r) => r.role),
        activeRole,
      },
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}

export async function PATCH(request: NextRequest) {
  const authResult = await requireAuth(request, 'UPDATE_OWN_PROFILE');
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, activeRole, clientIp } = authResult;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const obj = body as Record<string, unknown>;
    if (obj.noHp === undefined && typeof obj.no_hp === 'string') {
      obj.noHp = obj.no_hp;
      delete obj.no_hp;
    }
  }

  const parsed = userSelfUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          'Hanya atribut noHp yang diizinkan diperbarui secara mandiri.',
      },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { noHp: parsed.data.noHp },
    select: {
      id: true,
      nip: true,
      email: true,
      namaLengkap: true,
      gelar: true,
      jabatan: true,
      prodi: true,
      kelompokKeilmuan: true,
      noHp: true,
      verificationStatus: true,
      availabilityStatus: true,
    },
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole,
    action: 'USER_PROFILE_UPDATED',
    targetType: 'USER',
    targetId: user.id,
    metadata: { updatedFields: ['noHp'] },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: 'Nomor HP berhasil diperbarui.',
      data: updated,
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
