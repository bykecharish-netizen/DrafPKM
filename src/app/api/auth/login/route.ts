import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { verifyPassword } from '@/lib/auth/password';
import {
  checkRateLimitPersistent,
  normalizeRateLimitIdentifier,
  recordFailedAttempt,
  resetRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSession,
  getSessionCookieName,
  getSessionCookieOptions,
  setSessionCookie,
} from '@/lib/auth/session';
import { extractClientIp, logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';
import { loginSchema } from '@/lib/validation/authSchemas';

const UNIFORM_AUTH_ERROR = 'NIP/NPM atau kata sandi salah';

export { loginSchema };

export async function POST(request: NextRequest) {
  const clientIp = extractClientIp(request);

  // 1. Parsing body
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format permintaan tidak valid' },
      {
        status: 400,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      }
    );
  }

  // Izinkan variasi field 'nip_npm' atau 'email' jika klien mengirimkannya
  if (typeof body === 'object' && body !== null) {
    const rawBody = body as Record<string, unknown>;
    if (!rawBody.identifier && (rawBody.nip_npm || rawBody.email)) {
      rawBody.identifier = rawBody.nip_npm || rawBody.email;
      delete rawBody.nip_npm;
      delete rawBody.email;
    }
  }

  // 1b. Ekstrak identifier mentah untuk Rate Limiting persisten SEBELUM validasi Zod
  // agar percobaan brute-force memakai kata sandi pendek (<8 karakter) atau payload tidak valid
  // tetap dihitung dan diblokir HTTP 429 pada percobaan ke-6 (OWASP ASVS V6).
  const rawIdentifierCandidate =
    typeof body === 'object' && body !== null
      ? String((body as Record<string, unknown>).identifier || '')
      : '';
  const sanitizedRawId = sanitizeLogInput(rawIdentifierCandidate);
  const rateLimitTarget = normalizeRateLimitIdentifier(sanitizedRawId || clientIp);

  const preCheckLimit = await checkRateLimitPersistent(clientIp, rateLimitTarget);
  if (preCheckLimit.isBlocked) {
    const retrySec = preCheckLimit.retryAfterSeconds ?? 900;
    await logAuditEvent({
      actor_id: null,
      active_role: null,
      ip_address: clientIp,
      action_type: 'LOGIN_BLOCKED_RATE_LIMIT',
      target_id: rateLimitTarget,
      status_code: 429,
      details: `Percobaan login diblokir karena melebihi batas 5x gagal per 15 menit. Retry in ${retrySec}s.`,
    });

    return NextResponse.json(
      {
        error: 'Terlalu banyak percobaan login gagal. Silakan coba lagi dalam 15 menit.',
        retryAfterSeconds: retrySec,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retrySec),
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        },
      }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    // Catat kegagalan payload tidak valid ke rate limiter & audit log persisten (anti-bypass brute force)
    recordFailedAttempt(clientIp, rateLimitTarget);

    await logAuditEvent({
      actor_id: null,
      active_role: null,
      ip_address: clientIp,
      action_type: 'LOGIN_INVALID_PAYLOAD',
      target_id: rateLimitTarget,
      status_code: 401,
      details: 'Payload login tidak memenuhi format skema Zod (anti-enumeration).',
    });

    return NextResponse.json(
      { error: UNIFORM_AUTH_ERROR },
      {
        status: 401,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      }
    );
  }

  const inputIdentifier = parsed.data.identifier;
  const sanitizedIdentifier = normalizeRateLimitIdentifier(sanitizeLogInput(inputIdentifier));

  // 2. Pemeriksaan Rate Limiting Persisten (Maks 5 gagal per 15 menit per IP + identifier)
  const rateLimitStatus = await checkRateLimitPersistent(clientIp, sanitizedIdentifier);
  if (rateLimitStatus.isBlocked) {
    const retrySec = rateLimitStatus.retryAfterSeconds ?? 900;
    await logAuditEvent({
      actor_id: null,
      active_role: null,
      ip_address: clientIp,
      action_type: 'LOGIN_BLOCKED_RATE_LIMIT',
      target_id: sanitizedIdentifier,
      status_code: 429,
      details: `Percobaan login diblokir karena melebihi batas 5x gagal per 15 menit. Retry in ${retrySec}s.`,
    });

    return NextResponse.json(
      {
        error: 'Terlalu banyak percobaan login gagal. Silakan coba lagi dalam 15 menit.',
        retryAfterSeconds: retrySec,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(retrySec),
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        },
      }
    );
  }

  // 3. Pencarian Akun Pengguna via Prisma ORM (Parameterized Query - ASVS v5.0.0-1.2.4)
  type AuthUserRecord = {
    id: string;
    nip_npm: string;
    email: string;
    password_hash: string;
    nama_lengkap: string;
    gelar: string | null;
    jabatan?: string | null;
    prodi: string | null;
    kelompok_keilmuan: string | null;
    kelas: string | null;
    no_hp: string | null;
    is_active: boolean;
    verification_status?: string;
    availability_status?: string;
    roles: Array<{ role: string }>;
  };

  let user: AuthUserRecord | null = null;
  try {
    user = await prisma.user.findFirst({
      where: {
        OR: [
          { nip_npm: inputIdentifier },
          { email: { equals: inputIdentifier, mode: 'insensitive' } },
        ],
      },
      include: {
        roles: true,
      },
    });
  } catch {
    // Fallback in-memory mock store
    user =
      mockStore.users.find(
        (u) =>
          u.nip_npm === inputIdentifier ||
          u.email.toLowerCase() === inputIdentifier.toLowerCase()
      ) ?? null;
  }

  // 4. Verifikasi Akun is_active === true dan bcrypt.compare
  const isPasswordValid =
    user && user.is_active
      ? await verifyPassword(parsed.data.password, user.password_hash)
      : false;

  if (!user || !user.is_active || !isPasswordValid) {
    // Catat kegagalan ke in-memory rate limiter (kunci ternormalisasi)
    recordFailedAttempt(clientIp, sanitizedIdentifier);

    // Catat kegagalan login ke audit log persisten dengan sanitasi Log Injection
    await logAuditEvent({
      actor_id: user?.id ?? null,
      active_role: null,
      ip_address: clientIp,
      action_type: 'LOGIN_FAILED',
      target_id: sanitizedIdentifier,
      status_code: 401,
      details: `Percobaan login gagal untuk identifier: ${sanitizedIdentifier}. Kredensial tidak cocok atau akun nonaktif.`,
    });

    // Pesan kesalahan seragam untuk mencegah Enumerasi Akun (OWASP ASVS V2.2.2)
    return NextResponse.json(
      { error: UNIFORM_AUTH_ERROR },
      {
        status: 401,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      }
    );
  }

  // 4b. Pemeriksaan Status Verifikasi Registrasi Sekretaris PPM (P08)
  // Dilakukan HANYA setelah kata sandi cocok agar anti-enumerasi tetap terjaga (OWASP ASVS V2.2.2)
  const verificationStatus = user.verification_status || 'VERIFIED';
  if (verificationStatus === 'PENDING_VERIFICATION') {
    await logAuditEvent({
      actor_id: user.id,
      active_role: null,
      ip_address: clientIp,
      action_type: 'LOGIN_BLOCKED_PENDING_VERIFICATION',
      target_id: user.id,
      status_code: 403,
      details: `Login ditolak: Akun ${user.nip_npm} masih berstatus PENDING_VERIFICATION menunggu persetujuan Sekretaris PPM.`,
    });

    return NextResponse.json(
      {
        error:
          'Akun Anda sedang menunggu verifikasi Sekretaris PPM. Hubungi Pusat PPM untuk aktivasi.',
        verification_status: 'PENDING_VERIFICATION',
      },
      {
        status: 403,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      }
    );
  }

  if (verificationStatus === 'REJECTED') {
    await logAuditEvent({
      actor_id: user.id,
      active_role: null,
      ip_address: clientIp,
      action_type: 'LOGIN_BLOCKED_REJECTED',
      target_id: user.id,
      status_code: 403,
      details: `Login ditolak: Registrasi akun ${user.nip_npm} berstatus REJECTED.`,
    });

    return NextResponse.json(
      {
        error:
          'Pendaftaran akun Anda ditolak oleh Sekretaris PPM. Hubungi Pusat PPM untuk informasi lebih lanjut.',
        verification_status: 'REJECTED',
      },
      {
        status: 403,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      }
    );
  }

  // 5. Login Berhasil: Reset Rate Limiting
  resetRateLimit(clientIp, inputIdentifier);

  // Tentukan peran aktif awal (prioritaskan PENGUSUL jika multi-peran agar konsisten saat masuk)
  const userRoles = user.roles.map((r) => r.role);
  const defaultRole = userRoles.includes('PENGUSUL')
    ? 'PENGUSUL'
    : userRoles[0] || 'PENGUSUL';

  // 6. Terbitkan Sesi Baru (CSPRNG 256-bit / 32 bytes) untuk mencegah Session Fixation
  const { token, session } = await createSession(user.id, defaultRole);

  // 7. Tanamkan Token Sesi ke Cookie HTTP-Only (SameSite=Lax, Path=/, Secure di production)
  await setSessionCookie(token);

  // 8. Catat Audit Log Keberhasilan Login
  await logAuditEvent({
    actor_id: user.id,
    active_role: defaultRole,
    ip_address: clientIp,
    action_type: 'LOGIN_SUCCESS',
    target_id: session.id,
    status_code: 200,
    details: `Pengguna ${user.nama_lengkap} (${user.nip_npm}) berhasil masuk dengan peran ${defaultRole}.`,
  });

  // 9. Kembalikan Respons Profil & Peran Sesi dengan Set-Cookie dan Cache-Control: no-store
  const response = NextResponse.json(
    {
      message: 'Login berhasil',
      user: {
        id: user.id,
        nip_npm: user.nip_npm,
        email: user.email,
        nama_lengkap: user.nama_lengkap,
        gelar: user.gelar,
        jabatan: user.jabatan ?? null,
        prodi: user.prodi,
        kelompok_keilmuan: user.kelompok_keilmuan,
        kelas: user.kelas,
        no_hp: user.no_hp,
        verification_status: verificationStatus,
        availability_status: user.availability_status || 'AKTIF',
        roles: userRoles,
        active_role: defaultRole,
      },
    },
    { status: 200 }
  );

  response.cookies.set(getSessionCookieName(), token, getSessionCookieOptions());

  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

  return response;
}
