import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { requireRole } from '@/lib/rbac/requireRole';
import { Prisma, Role, VerificationStatus, AvailabilityStatus } from '@prisma/client';

/**
 * GET /api/admin/users
 * Modul Manajemen Akun & Peran khusus SEKRETARIS_PPM dan ADMIN (P08).
 * Mengembalikan daftar akun lengkap dengan status verifikasi, ketersediaan dosen,
 * kelompok keilmuan, dan peran (tanpa mengekspos password_hash).
 */
export async function GET(request: NextRequest) {
  const authResult = await requireRole(
    request,
    [Role.SEKRETARIS_PPM, Role.ADMIN],
    'ADMIN_LIST_USERS'
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  const { searchParams } = new URL(request.url);
  const verificationFilter = searchParams.get('verification_status');
  const availabilityFilter = searchParams.get('availability_status');
  const searchQuery = searchParams.get('q');

  try {
    const whereClause: Prisma.UserWhereInput = {};

    if (
      verificationFilter &&
      ['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED'].includes(verificationFilter)
    ) {
      whereClause.verification_status = verificationFilter as VerificationStatus;
    }

    if (
      availabilityFilter &&
      ['AKTIF', 'TUGAS_BELAJAR', 'NONAKTIF'].includes(availabilityFilter)
    ) {
      whereClause.availability_status = availabilityFilter as AvailabilityStatus;
    }

    if (searchQuery && searchQuery.trim() !== '') {
      const q = searchQuery.trim();
      whereClause.OR = [
        { nip_npm: { contains: q, mode: 'insensitive' } },
        { nama_lengkap: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { prodi: { contains: q, mode: 'insensitive' } },
      ];
    }

    const users = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        nip_npm: true,
        email: true,
        nama_lengkap: true,
        gelar: true,
        jabatan: true,
        prodi: true,
        kelompok_keilmuan: true,
        kelas: true,
        no_hp: true,
        is_active: true,
        verification_status: true,
        availability_status: true,
        created_at: true,
        roles: { select: { role: true } },
        _count: { select: { sessions: true } },
      },
      orderBy: [{ created_at: 'desc' }],
    });

    return NextResponse.json({
      success: true,
      data: users.map((u) => ({
        id: u.id,
        nip_npm: u.nip_npm,
        email: u.email,
        nama_lengkap: u.nama_lengkap,
        gelar: u.gelar,
        jabatan: u.jabatan,
        prodi: u.prodi,
        kelompok_keilmuan: u.kelompok_keilmuan,
        kelas: u.kelas,
        no_hp: u.no_hp,
        is_active: u.is_active,
        verification_status: u.verification_status,
        availability_status: u.availability_status,
        created_at: u.created_at,
        roles: u.roles.map((r) => r.role),
        active_sessions: u._count.sessions,
      })),
    });
  } catch {
    let users = [...mockStore.users];

    if (
      verificationFilter &&
      ['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED'].includes(verificationFilter)
    ) {
      users = users.filter((u) => u.verification_status === verificationFilter);
    }

    if (
      availabilityFilter &&
      ['AKTIF', 'TUGAS_BELAJAR', 'NONAKTIF'].includes(availabilityFilter)
    ) {
      users = users.filter((u) => u.availability_status === availabilityFilter);
    }

    if (searchQuery && searchQuery.trim() !== '') {
      const q = searchQuery.trim().toLowerCase();
      users = users.filter(
        (u) =>
          u.nip_npm.toLowerCase().includes(q) ||
          u.nama_lengkap.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.prodi || '').toLowerCase().includes(q)
      );
    }

    return NextResponse.json({
      success: true,
      data: users.map((u) => {
        let activeSessions = 0;
        for (const sess of mockStore.sessions.values()) {
          if (sess.user_id === u.id) activeSessions++;
        }
        return {
          id: u.id,
          nip_npm: u.nip_npm,
          email: u.email,
          nama_lengkap: u.nama_lengkap,
          gelar: u.gelar,
          jabatan: u.jabatan,
          prodi: u.prodi,
          kelompok_keilmuan: u.kelompok_keilmuan,
          kelas: u.kelas,
          no_hp: u.no_hp,
          is_active: u.is_active,
          verification_status: u.verification_status,
          availability_status: u.availability_status,
          created_at: u.created_at,
          roles: u.roles.map((r) => r.role),
          active_sessions: activeSessions,
        };
      }),
    });
  }
}
