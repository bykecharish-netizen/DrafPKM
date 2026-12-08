import { NextRequest, NextResponse } from 'next/server';
import { Prisma, Role, VerificationStatus, AvailabilityStatus } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { NO_CACHE_HEADERS } from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';

/**
 * GET /api/admin/users
 * Manajemen peran & akun pengguna khusus KAPUS_PPM dan DIREKTUR (ASVS V1).
 */
export async function GET(request: NextRequest) {
  const authResult = await requireRole(
    request,
    [Role.KAPUS_PPM, Role.DIREKTUR],
    'ADMIN_LIST_USERS'
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { searchParams } = new URL(request.url);
  const verificationFilter = searchParams.get('verificationStatus');
  const availabilityFilter = searchParams.get('availabilityStatus');
  const searchQuery = searchParams.get('q');

  const whereClause: Prisma.UserWhereInput = {};

  if (
    verificationFilter &&
    Object.values(VerificationStatus).includes(verificationFilter as VerificationStatus)
  ) {
    whereClause.verificationStatus = verificationFilter as VerificationStatus;
  }

  if (
    availabilityFilter &&
    Object.values(AvailabilityStatus).includes(availabilityFilter as AvailabilityStatus)
  ) {
    whereClause.availabilityStatus = availabilityFilter as AvailabilityStatus;
  }

  if (searchQuery && searchQuery.trim() !== '') {
    const q = sanitizePlainText(searchQuery).slice(0, 80);
    if (q) {
      whereClause.OR = [
        { nip: { contains: q, mode: 'insensitive' } },
        { namaLengkap: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { prodi: { contains: q, mode: 'insensitive' } },
      ];
    }
  }

  const users = await prisma.user.findMany({
    where: whereClause,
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
      createdAt: true,
      roles: {
        where: { isActive: true },
        select: {
          role: true,
          skPenunjukan: true,
          assignedAt: true,
        },
      },
      _count: {
        select: { sessions: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  return NextResponse.json(
    {
      success: true,
      data: users.map((u) => ({
        id: u.id,
        nip: u.nip,
        email: u.email,
        namaLengkap: u.namaLengkap,
        gelar: u.gelar,
        jabatan: u.jabatan,
        prodi: u.prodi,
        kelompokKeilmuan: u.kelompokKeilmuan,
        noHp: u.noHp,
        isActive: u.isActive,
        verificationStatus: u.verificationStatus,
        availabilityStatus: u.availabilityStatus,
        createdAt: u.createdAt,
        roles: u.roles.map((r) => r.role),
        roleAssignments: u.roles,
        activeSessions: u._count.sessions,
      })),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
