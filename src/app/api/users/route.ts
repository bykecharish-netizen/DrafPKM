import { NextRequest, NextResponse } from 'next/server';
import { Prisma, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { NO_CACHE_HEADERS } from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';

/**
 * GET /api/users
 * Direktori minimal pegawai/dosen terverifikasi untuk pemilihan anggota tim atau pereviu.
 * Dibatasi ketat pada PEMOHON, KAPUS_PPM, dan DIREKTUR (Prinsip Least Privilege).
 */
export async function GET(request: NextRequest) {
  const authResult = await requireRole(
    request,
    [Role.PEMOHON, Role.KAPUS_PPM, Role.DIREKTUR],
    'LIST_USERS_DIRECTORY'
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { searchParams } = new URL(request.url);
  const roleQuery = searchParams.get('role');
  const searchQuery = searchParams.get('q');

  const whereClause: Prisma.UserWhereInput = {
    isActive: true,
    verificationStatus: 'VERIFIED',
  };

  if (roleQuery && Object.values(Role).includes(roleQuery as Role)) {
    whereClause.roles = {
      some: {
        role: roleQuery as Role,
        isActive: true,
      },
    };
  }

  if (searchQuery && searchQuery.trim() !== '') {
    const q = sanitizePlainText(searchQuery).slice(0, 80);
    if (q) {
      whereClause.OR = [
        { nip: { contains: q, mode: 'insensitive' } },
        { namaLengkap: { contains: q, mode: 'insensitive' } },
      ];
    }
  }

  const users = await prisma.user.findMany({
    where: whereClause,
    select: {
      id: true,
      nip: true,
      namaLengkap: true,
      gelar: true,
      jabatan: true,
      prodi: true,
      kelompokKeilmuan: true,
      availabilityStatus: true,
      roles: {
        where: { isActive: true },
        select: { role: true },
      },
    },
    orderBy: { namaLengkap: 'asc' },
    take: 50,
  });

  return NextResponse.json(
    {
      success: true,
      data: users.map((u) => ({
        id: u.id,
        nip: u.nip,
        namaLengkap: u.namaLengkap,
        gelar: u.gelar,
        jabatan: u.jabatan,
        prodi: u.prodi,
        kelompokKeilmuan: u.kelompokKeilmuan,
        availabilityStatus: u.availabilityStatus,
        roles: u.roles.map((r) => r.role),
      })),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
