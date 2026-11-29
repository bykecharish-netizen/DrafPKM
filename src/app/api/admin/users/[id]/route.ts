import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { requireRole } from '@/lib/rbac/requireRole';
import { invalidateUserSessions } from '@/lib/auth/session';
import { adminManageUserSchema } from '@/lib/rbac/dto';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';
import { Role } from '@prisma/client';

/**
 * PATCH /api/admin/users/[id]
 * Modul Manajemen Akun & Peran oleh SEKRETARIS_PPM / ADMIN (P08):
 * - Memverifikasi registrasi akun (PENDING_VERIFICATION -> VERIFIED | REJECTED)
 * - Memperbarui kelompok_keilmuan, jabatan, prodi, dan availability_status (AKTIF | TUGAS_BELAJAR | NONAKTIF)
 * - Menetapkan atau mencabut peran (termasuk pergantian KAPRODI)
 * - Secara otomatis memutus/memperbarui sesi aktif pengguna terkait saat peran berubah,
 *   akun dinonaktifkan, atau status verifikasi ditolak.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const authResult = await requireRole(
    request,
    [Role.SEKRETARIS_PPM, Role.ADMIN],
    `ADMIN_UPDATE_USER_${id}`
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user: actor, activeRole, clientIp } = authResult;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid' }, { status: 400 });
  }

  const parsed = adminManageUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          'Data pembaruan akun tidak valid atau mengandung kolom terlarang',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const payload = parsed.data;
  if (Object.keys(payload).length === 0) {
    return NextResponse.json(
      { error: 'Minimal satu atribut pembaruan wajib dikirimkan' },
      { status: 400 }
    );
  }

  const cleanKelompok =
    payload.kelompok_keilmuan !== undefined
      ? payload.kelompok_keilmuan === null
        ? null
        : sanitizePlainText(payload.kelompok_keilmuan)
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

  const uniqueRoles = payload.roles ? Array.from(new Set(payload.roles)) : undefined;

  let updatedUser: any = null;
  let previousRoles: string[] = [];

  try {
    const existing = await prisma.user.findUnique({
      where: { id },
      include: { roles: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pengguna tidak ditemukan' }, { status: 404 });
    }

    previousRoles = existing.roles.map((r) => r.role);

    const updateData = {
      ...(payload.verification_status !== undefined
        ? { verification_status: payload.verification_status }
        : {}),
      ...(payload.availability_status !== undefined
        ? { availability_status: payload.availability_status }
        : {}),
      ...(cleanKelompok !== undefined ? { kelompok_keilmuan: cleanKelompok } : {}),
      ...(cleanJabatan !== undefined ? { jabatan: cleanJabatan } : {}),
      ...(cleanProdi !== undefined ? { prodi: cleanProdi } : {}),
      ...(payload.is_active !== undefined ? { is_active: payload.is_active } : {}),
    };

    const userSelect = {
      id: true,
      nip_npm: true,
      email: true,
      nama_lengkap: true,
      gelar: true,
      jabatan: true,
      prodi: true,
      kelompok_keilmuan: true,
      is_active: true,
      verification_status: true,
      availability_status: true,
      roles: { select: { role: true } },
    };

    if (uniqueRoles) {
      // Gunakan batch transaction array (100% aman di PgBouncer transaction pooler Supabase)
      const [, , updated] = await prisma.$transaction([
        prisma.userRole.deleteMany({ where: { user_id: id } }),
        prisma.userRole.createMany({
          data: uniqueRoles.map((r) => ({ user_id: id, role: r })),
        }),
        prisma.user.update({
          where: { id },
          data: updateData,
          select: userSelect,
        }),
      ]);
      updatedUser = updated;
    } else {
      updatedUser = await prisma.user.update({
        where: { id },
        data: updateData,
        select: userSelect,
      });
    }
  } catch (dbErr) {
    console.error('Fallback mockStore pada PATCH /api/admin/users/[id]:', dbErr);
    const mockTarget = mockStore.users.find((u) => u.id === id);
    if (!mockTarget) {
      return NextResponse.json({ error: 'Pengguna tidak ditemukan' }, { status: 404 });
    }

    previousRoles = mockTarget.roles.map((r) => r.role);

    if (payload.verification_status !== undefined) {
      mockTarget.verification_status = payload.verification_status;
    }
    if (payload.availability_status !== undefined) {
      mockTarget.availability_status = payload.availability_status;
    }
    if (cleanKelompok !== undefined) {
      mockTarget.kelompok_keilmuan = cleanKelompok;
    }
    if (cleanJabatan !== undefined) {
      mockTarget.jabatan = cleanJabatan;
    }
    if (cleanProdi !== undefined) {
      mockTarget.prodi = cleanProdi;
    }
    if (payload.is_active !== undefined) {
      mockTarget.is_active = payload.is_active;
    }
    if (uniqueRoles) {
      mockTarget.roles = uniqueRoles.map((r, idx) => ({
        id: `r-upd-${Date.now()}-${idx}`,
        user_id: mockTarget.id,
        role: r,
      }));
    }

    updatedUser = {
      id: mockTarget.id,
      nip_npm: mockTarget.nip_npm,
      email: mockTarget.email,
      nama_lengkap: mockTarget.nama_lengkap,
      gelar: mockTarget.gelar,
      jabatan: mockTarget.jabatan,
      prodi: mockTarget.prodi,
      kelompok_keilmuan: mockTarget.kelompok_keilmuan,
      is_active: mockTarget.is_active,
      verification_status: mockTarget.verification_status,
      availability_status: mockTarget.availability_status,
      roles: mockTarget.roles.map((r) => ({ role: r.role })),
    };
  }

  // Putus sesi aktif pengguna secara instan jika peran berubah, akun dinonaktifkan, atau verifikasi bukan VERIFIED
  const rolesChanged = Boolean(uniqueRoles);
  const shouldInvalidateSessions =
    rolesChanged ||
    payload.is_active === false ||
    (payload.verification_status !== undefined && payload.verification_status !== 'VERIFIED');

  let invalidatedSessions = 0;
  if (shouldInvalidateSessions) {
    invalidatedSessions = await invalidateUserSessions(id);
  }

  const nextRoles = updatedUser.roles.map((r: any) => r.role || r);

  await logAuditEvent({
    actor_id: actor.id,
    active_role: activeRole,
    ip_address: clientIp,
    action_type: 'ADMIN_USER_MANAGEMENT_UPDATE',
    target_id: id,
    status_code: 200,
    details: `${activeRole} (${actor.nama_lengkap}) memperbarui akun '${updatedUser.nama_lengkap}' (${updatedUser.nip_npm}). Peran: [${previousRoles.join(', ')}] -> [${nextRoles.join(', ')}], Verifikasi: ${updatedUser.verification_status}, Ketersediaan: ${updatedUser.availability_status}, Keilmuan: ${updatedUser.kelompok_keilmuan || '-'}. Sesi diputus: ${invalidatedSessions}.`,
  });

  return NextResponse.json({
    success: true,
    message: shouldInvalidateSessions
      ? `Data akun & peran berhasil diperbarui. ${invalidatedSessions} sesi aktif pengguna terkait telah diputus.`
      : 'Data akun pengguna berhasil diperbarui.',
    sessions_invalidated: invalidatedSessions,
    data: {
      ...updatedUser,
      roles: nextRoles,
    },
  });
}
