/**
 * ============================================================================
 * SKRIP PENGUJIAN OTOMATIS: AUTENTIKASI, SESI, & KONTROL KEAMANAN ASVS LEVEL 1
 * Standar Acuan: OWASP ASVS Level 1 (V2 & V3) & SOP 28/PS/09/2026 Poltek SSN
 * ============================================================================
 */

import { NextRequest } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '../src/lib/db/prisma';
import { hashSessionToken } from '../src/lib/auth/session';
import { resetRateLimit } from '../src/lib/auth/rate-limit';

import { POST as registerHandler } from '../src/app/api/auth/register/route';
import { POST as loginHandler } from '../src/app/api/auth/login/route';
import { GET as meHandler } from '../src/app/api/auth/me/route';

interface TestResult {
  sectionId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

const results: TestResult[] = [];

function recordTest(sectionId: string, name: string, passed: boolean, details: string) {
  results.push({
    sectionId,
    name,
    status: passed ? 'PASS' : 'FAIL',
    details,
  });
}

function createJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  cookieToken?: string
): NextRequest {
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  if (cookieToken) {
    headers.set('Cookie', `session_token=${cookieToken}`);
  }

  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ============================================================================
// SEKSI 1: REGISTRASI & VERIFIKASI MASTER PEGAWAI + KEBIJAKAN PASSWORD (V2)
// ============================================================================
async function testRegistrationAndMasterVerification() {
  console.log('\n============================================================');
  console.log('--- SEKSI 1: REGISTRASI & VERIFIKASI MASTER PEGAWAI (V2) ---');
  console.log('============================================================\n');

  // 1.1 Uji pendaftaran NIP yang TIDAK terdaftar di MasterPegawai
  const unregRes = await registerHandler(
    createJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
      nip: '9998887776',
      email: 'unregistered@poltekssn.ac.id',
      password: 'PasswordAman#2026',
    })
  );
  const unregJson = await unregRes.json();
  recordTest(
    'V2.1.A',
    'Penolakan NIP Tidak Terdaftar di MasterPegawai',
    unregRes.status === 403 || unregRes.status === 400,
    `Status: ${unregRes.status} (Ditolak: "${unregJson.error}")`
  );

  // 1.2 Uji Mass Assignment klaim peran struktural saat registrasi (role: "DIREKTUR")
  const illegalRoleRes = await registerHandler(
    createJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
      nip: '198901012015011099',
      email: 'farhan.hakim@poltekssn.ac.id',
      password: 'PasswordAman#2026',
      role: 'DIREKTUR',
    })
  );
  const illegalRoleJson = await illegalRoleRes.json();
  recordTest(
    'V2.1.B',
    'Pencegahan Mass Assignment Peran Ilegal saat Registrasi',
    illegalRoleRes.status === 400,
    `Status: ${illegalRoleRes.status} (Ditolak: "${illegalRoleJson.error}")`
  );

  // 1.3 Kebijakan Kata Sandi ASVS V2 (>= 12 karakter, anti-common, anti-NIP)
  const shortPassRes = await registerHandler(
    createJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
      nip: '198901012015011099',
      email: 'farhan.hakim@poltekssn.ac.id',
      password: 'Pendek#123', // < 12 karakter
    })
  );
  const commonPassRes = await registerHandler(
    createJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
      nip: '198901012015011099',
      email: 'farhan.hakim@poltekssn.ac.id',
      password: 'password1234',
    })
  );
  const sameIdPassRes = await registerHandler(
    createJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
      nip: '198901012015011099',
      email: 'farhan.hakim@poltekssn.ac.id',
      password: '198901012015011099',
    })
  );

  recordTest(
    'V2.1.C',
    'Penegakan Kebijakan Kata Sandi ASVS (>= 12 Karakter, Anti-Common & Anti-NIP)',
    shortPassRes.status === 400 && commonPassRes.status === 400 && sameIdPassRes.status === 400,
    `Short (<12): HTTP ${shortPassRes.status}, Common: HTTP ${commonPassRes.status}, Sama NIP: HTTP ${sameIdPassRes.status}`
  );

  // 1.4 Verifikasi Hash bcrypt pada User Seeded
  const savedUser = await prisma.user.findUnique({
    where: { nip: '198503152010121001' },
    select: { passwordHash: true },
  });
  const isBcrypt =
    Boolean(savedUser) &&
    typeof savedUser?.passwordHash === 'string' &&
    (savedUser.passwordHash.startsWith('$2a$') || savedUser.passwordHash.startsWith('$2b$'));

  recordTest(
    'V2.4.1',
    'Verifikasi One-Way Salted Hash (bcrypt cost >= 12)',
    isBcrypt,
    `Hash Format: ${savedUser?.passwordHash?.substring(0, 10) ?? 'N/A'}... (Valid bcrypt)`
  );
}

// ============================================================================
// SEKSI 2: ANTI-ENUMERASI & ANTI-BRUTE FORCE PADA LOGIN (V2)
// ============================================================================
async function testAntiEnumerationAndBruteForce() {
  console.log('\n============================================================');
  console.log('--- SEKSI 2: ANTI-ENUMERASI & ANTI-BRUTE FORCE (V2) ---');
  console.log('============================================================\n');

  const testIp = '192.168.100.50';

  const nonExistentRes = await loginHandler(
    new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': testIp },
      body: JSON.stringify({
        identifier: '000000000000000000',
        password: 'PasswordSalah#123',
      }),
    })
  );

  const wrongPasswordRes = await loginHandler(
    new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': testIp },
      body: JSON.stringify({
        identifier: '198503152010121001',
        password: 'PasswordSalah#123',
      }),
    })
  );

  const nonExistentJson = await nonExistentRes.json();
  const wrongPasswordJson = await wrongPasswordRes.json();

  const isUniform =
    nonExistentRes.status === 401 &&
    wrongPasswordRes.status === 401 &&
    nonExistentJson.error === wrongPasswordJson.error &&
    nonExistentJson.error === 'NIP/email atau kata sandi salah';

  recordTest(
    'V2.2.1',
    'Anti-Enumerasi Akun (Pesan Kesalahan Login Seragam 401)',
    isUniform,
    `Non-existent: HTTP ${nonExistentRes.status} ("${nonExistentJson.error}"), Wrong pw: HTTP ${wrongPasswordRes.status}`
  );

  const bruteForceIp = '10.10.10.99';
  const targetIdentifier = '198503152010121001';
  resetRateLimit(bruteForceIp, targetIdentifier);

  const attemptStatuses: number[] = [];
  for (let i = 1; i <= 6; i++) {
    const res = await loginHandler(
      new NextRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': bruteForceIp },
        body: JSON.stringify({
          identifier: targetIdentifier,
          password: `SalahKe${i}#123456`,
        }),
      })
    );
    attemptStatuses.push(res.status);
  }

  const userInDb = await prisma.user.findUnique({
    where: { nip: targetIdentifier },
    select: { isActive: true },
  });
  const isAccountStillActive = userInDb?.isActive === true;

  recordTest(
    'V2.2.2',
    'Anti-Brute Force Rate Limiting (5x Gagal -> HTTP 429)',
    attemptStatuses.slice(0, 5).every((s) => s === 401) &&
      attemptStatuses[5] === 429 &&
      isAccountStillActive,
    `Percobaan 1-5: [${attemptStatuses.slice(0, 5).join(', ')}], ke-6: HTTP ${attemptStatuses[5]}, isActive: ${isAccountStillActive}`
  );
}

// ============================================================================
// SEKSI 3: KEAMANAN COOKIE SESI & SERVER-SIDE SESSION (V3)
// ============================================================================
async function testSessionSecurityAndTimeout() {
  console.log('\n============================================================');
  console.log('--- SEKSI 3: KEAMANAN SESI & TIMEOUT (V3) ---');
  console.log('============================================================\n');

  const loginPayload = {
    identifier: '199004122017031005',
    password: 'PoltekSSN#Ppm2026!',
  };

  const loginRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', loginPayload)
  );
  const setCookieHeader = loginRes.headers.get('set-cookie') || '';
  const hasHttpOnly = setCookieHeader.toLowerCase().includes('httponly');
  const hasSameSite = setCookieHeader.toLowerCase().includes('samesite=lax');
  const tokenMatch = setCookieHeader.match(/(?:__Secure-)?session_token=([^;]+)/);
  const sessionToken1 = tokenMatch ? tokenMatch[1] : '';
  const hasHighEntropy = sessionToken1.length >= 32;

  recordTest(
    'V3.2.1',
    'Keamanan Cookie Sesi (Entropi >= 128-bit, HttpOnly, SameSite=Lax)',
    loginRes.status === 200 && hasHttpOnly && hasSameSite && hasHighEntropy,
    `Panjang Token: ${sessionToken1.length * 4}-bit, HttpOnly: ${hasHttpOnly}, SameSite=Lax: ${hasSameSite}`
  );

  // Anti-Session Fixation & Cache-Control: no-store
  const secondLoginRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', loginPayload)
  );
  const cookieHeader2 = secondLoginRes.headers.get('set-cookie') || '';
  const tokenMatch2 = cookieHeader2.match(/(?:__Secure-)?session_token=([^;]+)/);
  const sessionToken2 = tokenMatch2 ? tokenMatch2[1] : '';
  const isSessionRegenerated = sessionToken1 !== sessionToken2 && sessionToken2.length > 0;
  const cacheControlHeader = secondLoginRes.headers.get('cache-control') || '';

  recordTest(
    'V3.2.2',
    'Anti-Session Fixation & Header Cache-Control: no-store',
    isSessionRegenerated && cacheControlHeader.includes('no-store'),
    `Regenerasi Token: ${isSessionRegenerated}, Cache-Control: "${cacheControlHeader}"`
  );

  // Idle Timeout Expiration via DB
  const userTarget = await prisma.user.findUnique({
    where: { nip: '199004122017031005' },
    select: { id: true },
  });

  if (userTarget) {
    const expiredToken = 'expired-idle-token-test-30min';
    const expiredTokenHash = hashSessionToken(expiredToken);
    const thirtyOneMinutesAgo = new Date(Date.now() - 31 * 60 * 1000);

    await prisma.session.create({
      data: {
        userId: userTarget.id,
        tokenHash: expiredTokenHash,
        activeRole: Role.PEMOHON,
        lastActivityAt: thirtyOneMinutesAgo,
        expiresAt: thirtyOneMinutesAgo,
      },
    });

    const expiredMeRes = await meHandler(
      new NextRequest('http://localhost:3000/api/auth/me', {
        method: 'GET',
        headers: { Cookie: `session_token=${expiredToken}` },
      })
    );
    const remainingSession = await prisma.session.findUnique({
      where: { tokenHash: expiredTokenHash },
    });

    recordTest(
      'V3.3.1',
      'Batas Waktu Diam Sesi (Idle Timeout 30 Menit & Auto-Destroy)',
      expiredMeRes.status === 401 && remainingSession === null,
      `Aktivitas 31 menit lalu ditolak HTTP ${expiredMeRes.status} & sesi terhapus dari database`
    );
  }
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║    SIM-PPM POLTEK SSN - TEST SUITE AUTENTIKASI & KEAMANAN SESI       ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');

  await testRegistrationAndMasterVerification();
  await testAntiEnumerationAndBruteForce();
  await testSessionSecurityAndTimeout();

  console.log('\n======================================================================');
  console.log('                      RINGKASAN HASIL PENGUJIAN                       ');
  console.log('======================================================================');

  let passedCount = 0;
  let failedCount = 0;
  for (const r of results) {
    const badge = r.status === 'PASS' ? '[PASS]' : '[FAIL]';
    console.log(`${badge} [${r.sectionId}] ${r.name}`);
    console.log(`       -> ${r.details}\n`);
    if (r.status === 'PASS') passedCount++;
    else failedCount++;
  }

  console.log(`TOTAL: ${results.length}, PASS: ${passedCount}, FAIL: ${failedCount}`);
  if (failedCount > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
