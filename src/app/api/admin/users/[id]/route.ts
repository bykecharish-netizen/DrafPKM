import { NextRequest, NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { adminManageUserSchema } from '@/lib/rbac/dto';
import { NO_CACHE_HEADERS, validateUuidParam } from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * PATCH /api/admin/users/[id]
 * Pengelolaan peran, SK penunjukan, ketersediaan, & aktivasi akun khusus KAPUS_PPM dan DIREKTUR.
 * Seluruh perubahan dicatat ke AuditLog dan memutus sesi aktif jika hak akses berubah.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.KAPUS_PPM, Role.DIREKTUR],
    `ADMIN_UPDATE_USER_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user: actor, activeRole, clientIp } = authResult;
  const idCheck = validateUuidParam(id);
  if (!idCheck.valid) {
    return idCheck.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = adminManageUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          'Data pembaruan akun tidak valid atau mengandung kolom terlarang',
      },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const payload = parsed.data;
  if (Object.keys(payload).length === 0) {
    return NextResponse.json(
      { error: 'Minimal satu atribut pembaruan wajib dikirimkan' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const existing = await prisma.user.findUnique({
    where: { id: idCheck.id },
    include: { roles: { where: { isActive: true } } },
  });

  if (!existing) {
    return NextResponse.json(
      { error: 'Pengguna tidak ditemukan' },
      { status: 404, headers: NO_CACHE_HEADERS }
    );
  }

  const previousRoles = existing.roles.map((r) => r.role);

  const normalizedRoleSpecs = payload.roles
    ? Array.from(
        new Map(
          payload.roles.map((item) => {
            if (typeof item === 'string') {
              return [item, { role: item as Role, skPenunjukan: null as string | null }];
            }
            return [
              item.role,
              {
                role: item.role,
                skPenunjukan: item.skPenunjukan ? sanitizePlainText(item.skPenunjukan) : null,
              },
            ];
          })
        ).values()
      )
    : undefined;

  // Penunjukan peran SEKRETARIS_PPM atau REVIEWER wajib dilakukan oleh DIREKTUR atau KAPUS_PPM berwenang
  if (
    normalizedRoleSpecs &&
    normalizedRoleSpecs.some(
      (r) =>
        (r.role === Role.SEKRETARIS_PPM || r.role === Role.REVIEWER) &&
        !previousRoles.includes(r.role)
    ) &&
    activeRole !== Role.DIREKTUR &&
    activeRole !== Role.KAPUS_PPM
  ) {
    return NextResponse.json(
      { error: 'Penunjukan peran Sekretaris PPM / Pereviu Internal ditolak.' },
      { status: 403, headers: NO_CACHE_HEADERS }
    );
  }

  const cleanKelompok =
    payload.kelompokKeilmuan !== undefined
      ? payload.kelompokKeilmuan === null
        ? null
        : sanitizePlainText(payload.kelompokKeilmuan)
      : undefined;
  const cleanJabatan =
    payload.jabatan !== undefined
      ? payload.jabatan === null
        ? null
        : sanitizePlainText(payload.jabatan)
      : undefined;
  const cleanProdi =
    payload.prodi !== undefined
      ? payload.prodi === null
        ? null
        : sanitizePlainText(payload.prodi)
      : undefined;

  const updateData = {
    ...(payload.verificationStatus !== undefined
      ? { verificationStatus: payload.verificationStatus }
      : {}),
    ...(payload.availabilityStatus !== undefined
      ? { availabilityStatus: payload.availabilityStatus }
      : {}),
    ...(cleanKelompok !== undefined ? { kelompokKeilmuan: cleanKelompok } : {}),
    ...(cleanJabatan !== undefined ? { jabatan: cleanJabatan } : {}),
    ...(cleanProdi !== undefined ? { prodi: cleanProdi } : {}),
    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
  };

  const userSelect = {
    id: true,
    nip: true,
    email: true,
    namaLengkap: true,
    gelar: true,
    jabatan: true,
    prodi: true,
    kelompokKeilmuan: true,
    isActive: true,
    verificationStatus: true,
    availabilityStatus: true,
    roles: {
      where: { isActive: true },
      select: { role: true, skPenunjukan: true },
    },
  };

  const shouldInvalidate =
    Boolean(normalizedRoleSpecs) ||
    payload.isActive === false ||
    (payload.verificationStatus !== undefined && payload.verificationStatus !== 'VERIFIED') ||
    payload.availabilityStatus === 'NONAKTIF';

  // ASVS v5.0.0-7.4.2: Pembaruan status/penonaktifan akun dan penghapusan SELURUH sesi aktif
  // dijalankan secara atomik dalam satu transaksi database.
  const { updatedUser, invalidatedSessions } = await prisma.$transaction(async (tx) => {
    if (normalizedRoleSpecs) {
      await tx.userRole.deleteMany({
        where: { userId: idCheck.id },
      });

      await tx.userRole.createMany({
        data: normalizedRoleSpecs.map((spec) => ({
          userId: idCheck.id,
          role: spec.role,
          isActive: true,
          assignedBy: actor.id,
          skPenunjukan: spec.skPenunjukan,
        })),
      });
    }

    const nextUser = await tx.user.update({
      where: { id: idCheck.id },
      data: updateData,
      select: userSelect,
    });

    let deletedCount = 0;
    if (shouldInvalidate) {
      const del = await tx.session.deleteMany({
        where: { userId: idCheck.id },
      });
      deletedCount = del.count;
    }

    return { updatedUser: nextUser, invalidatedSessions: deletedCount };
  });

  const nextRoles = updatedUser.roles.map((r) => r.role);

  await logAuditEvent({
    actorId: actor.id,
    activeRole,
    action: 'ADMIN_USER_ROLE_MANAGEMENT_UPDATE',
    targetType: 'USER_ROLE',
    targetId: idCheck.id,
    fromStatus: previousRoles.join(','),
    toStatus: nextRoles.join(','),
    metadata: {
      targetNip: updatedUser.nip,
      previousRoles,
      nextRoles,
      isActive: updatedUser.isActive,
      verificationStatus: updatedUser.verificationStatus,
      availabilityStatus: updatedUser.availabilityStatus,
      invalidatedSessions,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: shouldInvalidate
        ? `Peran & akun berhasil diperbarui. ${invalidatedSessions} sesi aktif terkait telah diputus.`
        : 'Data akun pengguna berhasil diperbarui.',
      sessionsInvalidated: invalidatedSessions,
      data: {
        ...updatedUser,
        roles: nextRoles,
      },
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
