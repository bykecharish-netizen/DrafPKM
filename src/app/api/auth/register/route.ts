import { NextRequest, NextResponse } from 'next/server';
import { Prisma, Role, VerificationStatus, AvailabilityStatus } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { hashPassword, validatePassword } from '@/lib/auth/password';
import {
  checkScopedRateLimit,
  normalizeRateLimitIdentifier,
  recordScopedFailedAttempt,
  resetScopedRateLimit,
} from '@/lib/auth/rate-limit';
import { extractClientIp, logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';
import { registerSchema } from '@/lib/validation/authSchemas';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const GENERIC_REGISTER_ERROR =
  'Data registrasi tidak dapat diverifikasi atau tidak memenuhi syarat pendaftaran. Hubungi Pusat PPM.';

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);

  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Format permintaan tidak valid' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    // Normalisasi ringan hanya jika client lama mengirim nip_npm tanpa nip;
    // field role / role_type / isActive sengaja dibiarkan agar ditolak .strict() (anti Mass Assignment).
    if (typeof rawBody === 'object' && rawBody !== null && !Array.isArray(rawBody)) {
      const obj = rawBody as Record<string, unknown>;
      if (obj.nip === undefined && typeof obj.nip_npm === 'string') {
        obj.nip = obj.nip_npm;
        delete obj.nip_npm;
      }
      if (obj.noHp === undefined && typeof obj.no_hp === 'string') {
        obj.noHp = obj.no_hp;
        delete obj.no_hp;
      }
    }

    const rawNipCandidate =
      typeof rawBody === 'object' && rawBody !== null && !Array.isArray(rawBody)
        ? String((rawBody as Record<string, unknown>).nip || '')
        : '';
    const rateLimitTarget = normalizeRateLimitIdentifier(
      sanitizeLogInput(rawNipCandidate) || clientIp
    );

    // ASVS v5.0.0-6.3.1: Rate limiting per (IP, identifier) pada endpoint registrasi/aktivasi
    const rateStatus = checkScopedRateLimit('register', clientIp, rateLimitTarget);
    if (rateStatus.isBlocked) {
      const retrySec = rateStatus.retryAfterSeconds ?? 60;
      return NextResponse.json(
        {
          error: 'Terlalu banyak percobaan registrasi gagal. Silakan coba lagi nanti.',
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

    const parseResult = registerSchema.safeParse(rawBody);
    if (!parseResult.success) {
      recordScopedFailedAttempt('register', clientIp, rateLimitTarget);
      return NextResponse.json(
        {
          error: parseResult.error.issues[0]?.message || 'Data registrasi tidak valid',
        },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const { nip, email, noHp, password } = parseResult.data;
    const cleanNip = sanitizeLogInput(nip);

    // 1. Validasi kebijakan kata sandi ASVS v5.0.0-6.2.1, 6.2.4, 6.2.5 (>= 12 karakter, anti-3000-common, tanpa aturan komposisi)
    const passValidation = validatePassword(password, nip, email);
    if (!passValidation.isValid) {
      recordScopedFailedAttempt('register', clientIp, cleanNip);
      return NextResponse.json(
        { error: passValidation.error || 'Kata sandi tidak memenuhi syarat keamanan.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    // 2. Verifikasi kecocokan nip + email terhadap MasterPegawai yang statusAktif = true
    const masterPegawai = await prisma.masterPegawai.findUnique({
      where: { nip },
    });

    const isMasterMatch =
      !!masterPegawai &&
      masterPegawai.statusAktif === true &&
      masterPegawai.isDosen === true &&
      masterPegawai.email.toLowerCase() === email.toLowerCase();

    if (!isMasterMatch) {
      recordScopedFailedAttempt('register', clientIp, cleanNip);
      await logAuditEvent({
        actorId: null,
        activeRole: null,
        action: 'REGISTER_REJECTED',
        targetType: 'AUTH',
        targetId: cleanNip,
        metadata: {
          reason: !masterPegawai
            ? 'NIP_NOT_IN_MASTER_PEGAWAI'
            : !masterPegawai.statusAktif
            ? 'MASTER_PEGAWAI_INACTIVE'
            : !masterPegawai.isDosen
            ? 'NOT_DOSEN'
            : 'EMAIL_MISMATCH',
        },
        ipAddress: clientIp,
      });

      return NextResponse.json(
        { error: GENERIC_REGISTER_ERROR },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }

    // 3. Periksa duplikasi akun terdaftar tanpa membocorkan status enumerasi keluar
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { nip },
          { email: { equals: masterPegawai.email, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });

    if (existingUser) {
      recordScopedFailedAttempt('register', clientIp, cleanNip);
      await logAuditEvent({
        actorId: null,
        activeRole: null,
        action: 'REGISTER_REJECTED',
        targetType: 'AUTH',
        targetId: cleanNip,
        metadata: { reason: 'ALREADY_REGISTERED' },
        ipAddress: clientIp,
      });

      return NextResponse.json(
        { error: GENERIC_REGISTER_ERROR },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }

    // 4. Hash kata sandi dengan scrypt tanpa pemotongan 72-byte (ASVS v5.0.0-6.2.8)
    const passwordHash = await hashPassword(password, nip, masterPegawai.email);
    resetScopedRateLimit('register', clientIp, cleanNip);

    // 5. Tetapkan peran awal secara otomatis di server (PEMOHON untuk dosen)
    const newUser = await prisma.user.create({
      data: {
        nip: masterPegawai.nip,
        email: masterPegawai.email.toLowerCase(),
        passwordHash,
        namaLengkap: masterPegawai.namaLengkap,
        gelar: masterPegawai.gelar,
        jabatan: masterPegawai.jabatan,
        prodi: masterPegawai.prodi,
        kelompokKeilmuan: masterPegawai.kelompokKeilmuan,
        noHp: noHp || null,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        verificationStatus: VerificationStatus.VERIFIED,
        availabilityStatus: AvailabilityStatus.AKTIF,
        roles: {
          create: [
            {
              role: Role.PEMOHON,
              isActive: true,
            },
          ],
        },
      },
      select: {
        id: true,
        nip: true,
        email: true,
        namaLengkap: true,
        gelar: true,
        jabatan: true,
        prodi: true,
      },
    });

    await logAuditEvent({
      actorId: newUser.id,
      activeRole: Role.PEMOHON,
      action: 'USER_REGISTERED',
      targetType: 'AUTH',
      targetId: newUser.id,
      fromStatus: null,
      toStatus: Role.PEMOHON,
      metadata: {
        nip: newUser.nip,
        prodi: newUser.prodi,
        assignedRole: Role.PEMOHON,
      },
      ipAddress: clientIp,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Registrasi akun dosen berhasil diverifikasi. Silakan masuk menggunakan NIP dan kata sandi Anda.',
        data: {
          id: newUser.id,
          nip: newUser.nip,
          namaLengkap: newUser.namaLengkap,
          prodi: newUser.prodi,
          roles: [Role.PEMOHON],
        },
      },
      { status: 201, headers: NO_CACHE_HEADERS }
    );
  } catch (error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json(
        { error: GENERIC_REGISTER_ERROR },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }

    console.error(
      '[AUTH_REGISTER_ERROR]',
      sanitizeLogInput(error instanceof Error ? error.message : 'Unknown registration error')
    );

    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses registrasi' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
