import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireAuth } from '@/lib/rbac/requireRole';
import { pegawaiDirectoryQuerySchema } from '@/lib/rbac/dto';
import { NO_CACHE_HEADERS } from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';

/**
 * GET /api/directory/pegawai?q=...&limit=20
 * Pencarian ringan direktori pegawai/dosen aktif untuk pemilih anggota tim ProposalModal.
 * - Terautentikasi (`requireAuth`)
 * - Validasi query ketat dengan Zod (maks. 20 hasil)
 * - DTO minimal (id, nip, namaLengkap, gelar, prodi, jabatan) — tanpa passwordHash, email, noHp, atau token.
 */
export async function GET(request: NextRequest) {
  const authResult = await requireAuth(request, 'SEARCH_PEGAWAI_DIRECTORY');
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = pegawaiDirectoryQuerySchema.safeParse({
    q: searchParams.get('q') ?? '',
    limit: searchParams.get('limit') ?? 20,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Parameter pencarian direktori tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const cleanQ = sanitizePlainText(parsed.data.q).slice(0, 80);
  const whereClause: Prisma.UserWhereInput = {
    isActive: true,
    verificationStatus: 'VERIFIED',
    availabilityStatus: { not: 'NONAKTIF' },
  };

  if (cleanQ) {
    whereClause.OR = [
      { nip: { contains: cleanQ, mode: 'insensitive' } },
      { namaLengkap: { contains: cleanQ, mode: 'insensitive' } },
      { prodi: { contains: cleanQ, mode: 'insensitive' } },
      { jabatan: { contains: cleanQ, mode: 'insensitive' } },
    ];
  }

  const users = await prisma.user.findMany({
    where: whereClause,
    select: {
      id: true,
      nip: true,
      namaLengkap: true,
      gelar: true,
      prodi: true,
      jabatan: true,
    },
    orderBy: { namaLengkap: 'asc' },
    take: parsed.data.limit,
  });

  return NextResponse.json(
    {
      success: true,
      data: users.map((u) => ({
        id: u.id,
        nip: u.nip,
        namaLengkap: u.namaLengkap,
        gelar: u.gelar ?? null,
        prodi: u.prodi ?? null,
        jabatan: u.jabatan ?? null,
      })),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
