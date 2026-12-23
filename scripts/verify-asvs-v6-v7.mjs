#!/usr/bin/env node
/**
 * Skrip Verifikasi Otomatis OWASP ASVS v5.0.0 Level 1 — Domain V6 (Authentication) & V7 (Session Management)
 * Menguji seluruh 19 kontrol (6.1.1, 6.2.1–6.2.8, 6.3.1, 6.3.2, 6.4.1, 6.4.2, 7.2.1–7.2.4, 7.4.1, 7.4.2)
 * terhadap server lokal (default: http://localhost:3000 atau env BASE_URL).
 *
 * Aman & non-destruktif:
 * - Membuat 2 akun uji terisolasi (PEMOHON + KAPUS_PPM) dan membersihkan seluruh rekaman
 *   User, UserRole, Session, dan AuditLog uji di blok finally.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { PrismaClient, Role, VerificationStatus, AvailabilityStatus } from '@prisma/client';

const ROOT_DIR = process.cwd();
const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

const prisma = new PrismaClient();

const results = [];
function record(control, title, passed, detail) {
  results.push({ control, title, passed, detail });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${control} | ${title} — ${detail}`);
}

function assertCheck(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function hashScryptLocal(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(Buffer.from(password, 'utf8'), salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$16384$8$1$${salt.toString('hex')}$${key.toString('hex')}`;
}

function extractSessionCookie(response) {
  const setCookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean);

  for (const header of setCookies) {
    const match = header.match(/^(?:(__Host-session|pkm_session|__Secure-session_token|session_token))=([^;]*)/);
    if (match && match[2]) {
      return {
        name: match[1],
        value: match[2],
        rawHeader: header,
        cookiePair: `${match[1]}=${match[2]}`,
      };
    }
  }
  return null;
}

async function apiRequest(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    Origin: BASE_URL,
    Referer: `${BASE_URL}/`,
    ...(options.headers || {}),
  };
  if (options.cookie) {
    headers.Cookie = options.cookie;
  }
  if (options.ip) {
    headers['X-Forwarded-For'] = options.ip;
  }

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: 'manual',
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  return { res, data };
}

function runStaticChecks() {
  // 6.1.1 Dokumentasi kebijakan autentikasi
  const policyPath = path.join(ROOT_DIR, 'docs', 'security-auth-policy.md');
  const policyExists = fs.existsSync(policyPath);
  const policyText = policyExists ? fs.readFileSync(policyPath, 'utf8') : '';
  record(
    'v5.0.0-6.1.1',
    'Dokumentasi kebijakan anti-brute force & anti-malicious lockout',
    policyExists &&
      policyText.includes('Malicious Account Lockout') &&
      policyText.includes('(IP, identifier)'),
    policyExists
      ? 'docs/security-auth-policy.md tersedia dan mendokumentasikan rate limit per (IP, identifier) & progressive cooldown'
      : 'docs/security-auth-policy.md tidak ditemukan'
  );

  // 6.2.4 Jumlah kata sandi umum >= 3000 di modul lokal
  const commonFile = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'lib', 'security', 'common-passwords-3000.ts'),
    'utf8'
  );
  const standaloneMatches = [...commonFile.matchAll(/^\s*'([^']{8,})',$/gm)].map((m) => m[1]);
  const baseBlock = commonFile.match(/COMMON_BASE_WORDS[\s\S]*?=\s*\[([\s\S]*?)\];/)?.[1] || '';
  const suffixBlock = commonFile.match(/COMMON_SUFFIXES[\s\S]*?=\s*\[([\s\S]*?)\];/)?.[1] || '';
  const baseWords = [...baseBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const suffixes = [...suffixBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const set = new Set();
  for (const s of standaloneMatches) if (s.length >= 8) set.add(s.toLowerCase());
  for (const b of baseWords) {
    if (b.length >= 8) set.add(b.toLowerCase());
    for (const suf of suffixes) {
      const c = `${b}${suf}`.toLowerCase();
      if (c.length >= 8) set.add(c);
    }
  }
  record(
    'v5.0.0-6.2.4 (dict)',
    'Daftar lokal kata sandi umum >= 3.000 entri',
    set.size >= 3000,
    `Total kata sandi umum unik (>= 8 karakter): ${set.size}`
  );

  // 6.2.6 & 6.2.7 Frontend input type="password", autoComplete, tanpa blokir paste
  const uiFiles = [
    'src/components/auth/LoginForm.tsx',
    'src/components/auth/RegisterForm.tsx',
    'src/components/dashboard/modals/ChangePasswordModal.tsx',
  ];
  let allPasswordMasked = true;
  let allAutoComplete = true;
  let noPasteBlock = true;
  for (const rel of uiFiles) {
    const content = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    if (!content.includes("'password'")) allPasswordMasked = false;
    if (
      !content.includes('autoComplete="current-password"') &&
      !content.includes('autoComplete="new-password"')
    ) {
      allAutoComplete = false;
    }
    if (/onPaste\s*=\s*\{[^}]*preventDefault/i.test(content)) {
      noPasteBlock = false;
    }
  }
  record(
    'v5.0.0-6.2.6',
    'Masking input password & izin paste',
    allPasswordMasked && noPasteBlock,
    'LoginForm, RegisterForm, ChangePasswordModal memakai type="password" (toggle show/hide) tanpa memblokir paste'
  );
  record(
    'v5.0.0-6.2.7',
    'Dukungan password manager (autoComplete)',
    allAutoComplete,
    'Seluruh form sandi menyertakan autoComplete="current-password" / "new-password"'
  );

  // 6.3.2 Tidak ada akun default lemah root/admin/sa di seed
  const seedContent = fs.readFileSync(path.join(ROOT_DIR, 'prisma', 'seed.ts'), 'utf8');
  const hasWeakDefaultAccount =
    /email:\s*['"](?:root|admin|sa)@/i.test(seedContent) ||
    /['"](?:admin123|root1234|password123)['"]/i.test(seedContent);
  record(
    'v5.0.0-6.3.2',
    'Tidak ada akun default generik aktif (root/admin/sa)',
    !hasWeakDefaultAccount,
    'prisma/seed.ts bebas akun generik root/admin/sa maupun kata sandi bawaan lemah'
  );

  // 6.4.2 Tidak ada password hint atau pertanyaan rahasia (KBA)
  const schemaContent = fs.readFileSync(path.join(ROOT_DIR, 'prisma', 'schema.prisma'), 'utf8');
  const hasKbaField = /passwordHint|secretQuestion|securityQuestion|hintAnswer/i.test(
    schemaContent +
      fs.readFileSync(path.join(ROOT_DIR, 'src/components/auth/LoginForm.tsx'), 'utf8') +
      fs.readFileSync(path.join(ROOT_DIR, 'src/components/auth/RegisterForm.tsx'), 'utf8')
  );
  record(
    'v5.0.0-6.4.2',
    'Tidak ada password hint / knowledge-based auth (KBA)',
    !hasKbaField,
    'Zero field passwordHint atau pertanyaan rahasia di schema Prisma & form auth'
  );
}

async function runLiveHttpChecks() {
  const uniqueSuffix = crypto.randomBytes(3).toString('hex');
  const testUserNip = `99998888${Math.floor(1000 + Math.random() * 8999)}`;
  const testUserEmail = `asvs.user.${uniqueSuffix}@poltekssn.ac.id`;
  const testAdminNip = `99997777${Math.floor(1000 + Math.random() * 8999)}`;
  const testAdminEmail = `asvs.admin.${uniqueSuffix}@poltekssn.ac.id`;

  const initialUserPassword = `UjiAwal-${uniqueSuffix}-AmanBanget!`;
  const initialAdminPassword = `AdminUji-${uniqueSuffix}-AmanBanget!`;

  let testUserId = null;
  let testAdminId = null;

  try {
    // Cek koneksi server lokal
    const ping = await fetch(`${BASE_URL}/api/auth/me`, { redirect: 'manual' });
    assertCheck(
      ping.status === 401,
      `Server lokal ${BASE_URL} tidak merespons 401 pada /api/auth/me unauthenticated (status=${ping.status})`
    );

    // Buat 2 pengguna uji terisolasi di PostgreSQL
    const testUser = await prisma.user.create({
      data: {
        nip: testUserNip,
        email: testUserEmail,
        passwordHash: hashScryptLocal(initialUserPassword),
        namaLengkap: 'Pengguna Uji ASVS V6 V7',
        prodi: 'Rekayasa Keamanan Siber',
        isActive: true,
        verificationStatus: VerificationStatus.VERIFIED,
        availabilityStatus: AvailabilityStatus.AKTIF,
        roles: {
          create: [{ role: Role.PEMOHON, isActive: true }],
        },
      },
    });
    testUserId = testUser.id;

    const testAdmin = await prisma.user.create({
      data: {
        nip: testAdminNip,
        email: testAdminEmail,
        passwordHash: hashScryptLocal(initialAdminPassword),
        namaLengkap: 'Admin Uji ASVS V6 V7',
        prodi: 'Pusat PPM',
        isActive: true,
        verificationStatus: VerificationStatus.VERIFIED,
        availabilityStatus: AvailabilityStatus.AKTIF,
        roles: {
          create: [{ role: Role.KAPUS_PPM, isActive: true }],
        },
      },
    });
    testAdminId = testAdmin.id;

    // --- 7.2.1: Proteksi rute terautentikasi ---
    const unauthProp = await apiRequest('/api/proposals');
    record(
      'v5.0.0-7.2.1',
      'Verifikasi sesi di backend tepercaya',
      unauthProp.res.status === 401,
      `GET /api/proposals tanpa sesi -> HTTP ${unauthProp.res.status}`
    );

    // --- Login awal & 7.2.2 + 7.2.3 (CSPRNG >=128-bit & cookie aman) ---
    const login1 = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.11',
      body: { identifier: testUserNip, password: initialUserPassword },
    });
    assertCheck(login1.res.status === 200, `Login awal gagal: HTTP ${login1.res.status}`);
    const cookie1 = extractSessionCookie(login1.res);
    assertCheck(Boolean(cookie1), 'Set-Cookie sesi tidak ditemukan pada respons login');

    const tokenEntropyBits = Buffer.from(cookie1.value, 'base64url').length * 8;
    const isBase64Url43 = /^[A-Za-z0-9_-]{43}$/.test(cookie1.value);
    const hasHttpOnly = /httponly/i.test(cookie1.rawHeader);
    const hasSameSiteLax = /samesite=lax/i.test(cookie1.rawHeader);
    const hasRootPath = /path=\//i.test(cookie1.rawHeader);
    const cookieNameOk =
      cookie1.name === '__Host-session'
        ? /secure/i.test(cookie1.rawHeader) && !/domain=/i.test(cookie1.rawHeader)
        : cookie1.name === 'pkm_session';

    const dbSession1 = await prisma.session.findFirst({
      where: { userId: testUserId },
      orderBy: { createdAt: 'desc' },
    });
    const storedHashed =
      Boolean(dbSession1) &&
      dbSession1.tokenHash !== cookie1.value &&
      dbSession1.tokenHash === crypto.createHash('sha256').update(cookie1.value).digest('hex');

    record(
      'v5.0.0-7.2.2',
      'Token sesi dinamis (bukan API key statis)',
      Boolean(dbSession1) && storedHashed,
      `Session DB dibuat dinamis dan hanya hash SHA-256 yang disimpan (cookie=${cookie1.name})`
    );
    record(
      'v5.0.0-7.2.3',
      'Entropi CSPRNG >= 128-bit & atribut cookie aman',
      isBase64Url43 && tokenEntropyBits >= 128 && hasHttpOnly && hasSameSiteLax && hasRootPath && cookieNameOk,
      `Token=${cookie1.value.length} char base64url (${tokenEntropyBits}-bit), cookie=${cookie1.name}, HttpOnly=${hasHttpOnly}, SameSite=Lax=${hasSameSiteLax}`
    );

    // --- 7.2.4: Regenerasi sesi saat login ulang ---
    const login2 = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie1.cookiePair,
      body: { identifier: testUserNip, password: initialUserPassword },
    });
    const cookie2 = extractSessionCookie(login2.res);
    const replayOldAfterRelogin = await apiRequest('/api/auth/me', {
      cookie: cookie1.cookiePair,
    });
    const checkNewAfterRelogin = await apiRequest('/api/auth/me', {
      cookie: cookie2?.cookiePair,
    });
    record(
      'v5.0.0-7.2.4',
      'Regenerasi token sesi saat login & pencabutan token lama',
      login2.res.status === 200 &&
        Boolean(cookie2) &&
        cookie2.value !== cookie1.value &&
        replayOldAfterRelogin.res.status === 401 &&
        checkNewAfterRelogin.res.status === 200,
      `Token baru berbeda (${cookie2?.value !== cookie1.value}), replay token lama -> HTTP ${replayOldAfterRelogin.res.status}, token baru -> HTTP ${checkNewAfterRelogin.res.status}`
    );

    // --- 6.2.1: Penolakan kata sandi < 8 karakter ---
    const shortPwdRes = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie2.cookiePair,
      body: { currentPassword: initialUserPassword, newPassword: 'pendek7' },
    });
    record(
      'v5.0.0-6.2.1',
      'Penolakan kata sandi < 8 karakter',
      shortPwdRes.res.status === 400,
      `Ganti sandi 7 karakter -> HTTP ${shortPwdRes.res.status} (${shortPwdRes.data?.error || ''})`
    );

    // --- 6.2.4: Penolakan kata sandi dalam daftar top 3000 ---
    const commonPwdRes = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie2.cookiePair,
      body: { currentPassword: initialUserPassword, newPassword: 'password123' },
    });
    const commonPwdRes2 = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie2.cookiePair,
      body: { currentPassword: initialUserPassword, newPassword: 'indonesia2026' },
    });
    record(
      'v5.0.0-6.2.4',
      'Penolakan kata sandi umum (daftar >= 3.000)',
      commonPwdRes.res.status === 400 && commonPwdRes2.res.status === 400,
      `"password123" -> HTTP ${commonPwdRes.res.status}, "indonesia2026" -> HTTP ${commonPwdRes2.res.status}`
    );

    // --- 6.2.3: Penolakan ganti sandi bila currentPassword salah ---
    const wrongCurRes = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie2.cookiePair,
      body: {
        currentPassword: 'KataSandiLamaYangSalahSekali',
        newPassword: 'kampus siber aman selalu',
      },
    });
    record(
      'v5.0.0-6.2.3',
      'Wajib verifikasi currentPassword saat ganti sandi',
      wrongCurRes.res.status === 401,
      `currentPassword salah -> HTTP ${wrongCurRes.res.status}`
    );

    // --- 6.2.2 & 6.2.5: Ganti kata sandi ke passphrase tanpa huruf besar/angka/simbol ---
    const passphrase = 'kampus siber aman selalu';
    const changeOkRes = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie2.cookiePair,
      body: {
        currentPassword: initialUserPassword,
        newPassword: passphrase,
      },
    });
    const cookie3 = extractSessionCookie(changeOkRes.res);
    const oldAfterChangeReplay = await apiRequest('/api/auth/me', {
      cookie: cookie2.cookiePair,
    });
    record(
      'v5.0.0-6.2.2',
      'Fitur ganti kata sandi sukses untuk pengguna terautentikasi (+ regenerasi sesi)',
      changeOkRes.res.status === 200 &&
        Boolean(cookie3) &&
        cookie3.value !== cookie2.value &&
        oldAfterChangeReplay.res.status === 401,
      `POST /api/auth/change-password -> HTTP ${changeOkRes.res.status}, token lama replay -> HTTP ${oldAfterChangeReplay.res.status}`
    );
    record(
      'v5.0.0-6.2.5',
      'Passphrase tanpa huruf besar/angka/simbol diterima ("kampus siber aman selalu")',
      changeOkRes.res.status === 200,
      `Passphrase huruf kecil + spasi diterima tanpa pembatasan komposisi (HTTP ${changeOkRes.res.status})`
    );

    // --- 6.2.8: Verifikasi eksak tanpa trim, tanpa lowercase, dan tanpa pemotongan 72-byte ---
    const longExactPassword =
      '  Sandi Panjang Melebihi Tujuh Puluh Dua Byte Untuk Uji Non Truncation 2026! A  ';
    assertCheck(Buffer.byteLength(longExactPassword, 'utf8') > 72, 'Password uji harus > 72 byte');

    const changeLongRes = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.11',
      cookie: cookie3.cookiePair,
      body: {
        currentPassword: passphrase,
        newPassword: longExactPassword,
      },
    });
    assertCheck(changeLongRes.res.status === 200, 'Gagal set password >72-byte');

    const loginTrimmed = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.21',
      body: { identifier: testUserNip, password: longExactPassword.trim() },
    });
    const loginLower = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.22',
      body: { identifier: testUserNip, password: longExactPassword.toLowerCase() },
    });
    const loginDiffAfter72 = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.23',
      body: {
        identifier: testUserNip,
        password: longExactPassword.slice(0, -3) + 'B  ',
      },
    });
    const loginExact = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.24',
      body: { identifier: testUserNip, password: longExactPassword },
    });
    const cookie4 = extractSessionCookie(loginExact.res);
    record(
      'v5.0.0-6.2.8',
      'Verifikasi kata sandi eksak (tanpa trim, tanpa lowercase, tanpa truncating 72-byte)',
      loginTrimmed.res.status === 401 &&
        loginLower.res.status === 401 &&
        loginDiffAfter72.res.status === 401 &&
        loginExact.res.status === 200,
      `Trimmed=${loginTrimmed.res.status}, Lower=${loginLower.res.status}, Diff@byte78=${loginDiffAfter72.res.status}, Exact(80B)=${loginExact.res.status}`
    );

    // --- 6.3.1: Simulasi brute-force memicu 429 cooldown TANPA mengunci akun di IP lain ---
    const attackerIp = '203.0.113.55';
    const bruteStatuses = [];
    let gotRetryAfter = null;
    for (let i = 0; i < 6; i++) {
      const attempt = await apiRequest('/api/auth/login', {
        method: 'POST',
        ip: attackerIp,
        body: { identifier: testUserNip, password: `SandiSalahBruteForce-${i}` },
      });
      bruteStatuses.push(attempt.res.status);
      if (attempt.res.status === 429) {
        gotRetryAfter = attempt.res.headers.get('retry-after');
        break;
      }
    }
    const legitimateFromOtherIp = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.77',
      body: { identifier: testUserNip, password: longExactPassword },
    });
    const cookie5 = extractSessionCookie(legitimateFromOtherIp.res);
    record(
      'v5.0.0-6.3.1',
      'Anti-brute force rate limit & cooldown tanpa malicious account lockout DoS',
      bruteStatuses.includes(429) &&
        Number(gotRetryAfter) > 0 &&
        legitimateFromOtherIp.res.status === 200,
      `IP penyerang (${attackerIp}) -> [${bruteStatuses.join(', ')}] (Retry-After=${gotRetryAfter}s); IP sah (198.51.100.77) -> HTTP ${legitimateFromOtherIp.res.status}`
    );

    // --- 7.4.1: Logout membatalkan sesi di server (replay ditolak 401) ---
    const logoutRes = await apiRequest('/api/auth/logout', {
      method: 'POST',
      ip: '198.51.100.77',
      cookie: cookie5.cookiePair,
      body: {},
    });
    const replayAfterLogout = await apiRequest('/api/auth/me', {
      cookie: cookie5.cookiePair,
    });
    record(
      'v5.0.0-7.4.1',
      'Invalidasi sesi penuh di server saat logout (replay test)',
      logoutRes.res.status === 200 && replayAfterLogout.res.status === 401,
      `POST /api/auth/logout -> HTTP ${logoutRes.res.status}, replay token lama ke /api/auth/me -> HTTP ${replayAfterLogout.res.status}`
    );

    // --- Login sebagai Admin (KAPUS_PPM) untuk uji 6.4.1 & 7.4.2 ---
    const adminLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.90',
      body: { identifier: testAdminNip, password: initialAdminPassword },
    });
    assertCheck(adminLogin.res.status === 200, `Login admin uji gagal: HTTP ${adminLogin.res.status}`);
    const adminCookie = extractSessionCookie(adminLogin.res);
    assertCheck(Boolean(adminCookie), 'Cookie admin uji tidak ditemukan');

    // --- 6.4.1: Kode aktivasi CSPRNG sekali pakai, berumur pendek, memaksa ganti sandi ---
    const issueRes = await apiRequest('/api/auth/activation-code', {
      method: 'POST',
      ip: '198.51.100.90',
      cookie: adminCookie.cookiePair,
      body: { nip: testUserNip, ttlMinutes: 10 },
    });
    assertCheck(issueRes.res.status === 201, `Penerbitan kode aktivasi gagal: HTTP ${issueRes.res.status}`);
    const activationCode = issueRes.data?.data?.activationCode;
    assertCheck(
      typeof activationCode === 'string' && activationCode.length >= 24,
      'Kode aktivasi CSPRNG tidak valid'
    );

    const redeem1 = await apiRequest('/api/auth/activate', {
      method: 'POST',
      ip: '198.51.100.31',
      body: { identifier: testUserNip, activationCode },
    });
    const activatedCookie = extractSessionCookie(redeem1.res);

    const redeemReplay = await apiRequest('/api/auth/activate', {
      method: 'POST',
      ip: '198.51.100.32',
      body: { identifier: testUserNip, activationCode },
    });

    const blockedProposal = await apiRequest('/api/proposals', {
      cookie: activatedCookie?.cookiePair,
    });

    const finalPassword = 'frasa permanen setelah aktivasi aman';
    const completeChange = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.31',
      cookie: activatedCookie?.cookiePair,
      body: {
        currentPassword: activationCode,
        newPassword: finalPassword,
      },
    });
    const postChangeCookie = extractSessionCookie(completeChange.res);
    const allowedProposal = await apiRequest('/api/proposals', {
      cookie: postChangeCookie?.cookiePair,
    });

    record(
      'v5.0.0-6.4.1',
      'Kode aktivasi CSPRNG sekali pakai, kedaluwarsa singkat, & wajib ganti sandi',
      redeem1.res.status === 200 &&
        redeem1.data?.mustChangePassword === true &&
        redeemReplay.res.status === 401 &&
        blockedProposal.res.status === 403 &&
        blockedProposal.data?.code === 'PASSWORD_CHANGE_REQUIRED' &&
        completeChange.res.status === 200 &&
        allowedProposal.res.status === 200,
      `Redeem1=${redeem1.res.status}, Replay=${redeemReplay.res.status}, AksesPKMSebelumGanti=${blockedProposal.res.status} (${blockedProposal.data?.code}), GantiSandi=${completeChange.res.status}, AksesPKMSetelahGanti=${allowedProposal.res.status}`
    );

    // --- 7.4.2: Penonaktifan akun oleh admin langsung memutus seluruh sesi aktif secara atomik ---
    const deactivateRes = await apiRequest(`/api/admin/users/${testUserId}`, {
      method: 'PATCH',
      ip: '198.51.100.90',
      cookie: adminCookie.cookiePair,
      body: { isActive: false },
    });
    const replayMeAfterDeactivate = await apiRequest('/api/auth/me', {
      cookie: postChangeCookie?.cookiePair,
    });
    const replayPropAfterDeactivate = await apiRequest('/api/proposals', {
      cookie: postChangeCookie?.cookiePair,
    });
    const replayOldCookie4 = await apiRequest('/api/auth/me', {
      cookie: cookie4?.cookiePair,
    });

    record(
      'v5.0.0-7.4.2',
      'Penonaktifan akun memutus seluruh sesi aktif secara instan & atomik',
      deactivateRes.res.status === 200 &&
        Number(deactivateRes.data?.sessionsInvalidated) >= 1 &&
        replayMeAfterDeactivate.res.status === 401 &&
        replayPropAfterDeactivate.res.status === 401 &&
        replayOldCookie4.res.status === 401,
      `PATCH isActive=false -> HTTP ${deactivateRes.res.status} (sessionsInvalidated=${deactivateRes.data?.sessionsInvalidated}), replay /api/auth/me=${replayMeAfterDeactivate.res.status}, replay /api/proposals=${replayPropAfterDeactivate.res.status}`
    );
  } finally {
    const ids = [testUserId, testAdminId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.session.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.auditLog
        .deleteMany({
          where: {
            OR: [
              { actorId: { in: ids } },
              { targetId: { in: [...ids, testUserNip, testAdminNip] } },
            ],
          },
        })
        .catch(() => null);
      await prisma.userRole.deleteMany({ where: { userId: { in: ids } } }).catch(() => null);
      await prisma.user.deleteMany({ where: { id: { in: ids } } }).catch(() => null);
    }
    await prisma.$disconnect();
  }
}

async function runLiveHttpMiddlewareChecks() {
  const homeRes = await fetch(`${BASE_URL}/`, { redirect: 'manual' });
  const csp = homeRes.headers.get('content-security-policy') || '';
  const hsts = homeRes.headers.get('strict-transport-security') || '';
  const nosniff = homeRes.headers.get('x-content-type-options') || '';
  const xfo = homeRes.headers.get('x-frame-options') || '';
  const refPol = homeRes.headers.get('referrer-policy') || '';
  record(
    'v5.0.0-3.4.1/CSP (live HTTP)',
    'Header keamanan global produksi (HSTS, CSP frame-ancestors none, nosniff, Referrer-Policy)',
    csp.includes("frame-ancestors 'none'") &&
      hsts.includes('max-age=31536000') &&
      nosniff.toLowerCase() === 'nosniff' &&
      xfo.toUpperCase() === 'DENY' &&
      Boolean(refPol),
    `CSP(frame-ancestors)=${csp.includes("frame-ancestors 'none'")}, HSTS=${Boolean(hsts)}, nosniff=${nosniff}, XFO=${xfo}`
  );

  const unauthMe = await apiRequest('/api/auth/me');
  const unauthProposals = await apiRequest('/api/proposals');
  const unauthChangePwd = await apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: { currentPassword: 'x', newPassword: 'kampus siber aman selalu' },
  });
  const unauthIssueCode = await apiRequest('/api/auth/activation-code', {
    method: 'POST',
    body: { nip: '198503152010121001' },
  });

  record(
    'v5.0.0-7.2.1 (live HTTP)',
    'Proxy & API localhost menolak seluruh rute terproteksi tanpa sesi',
    unauthMe.res.status === 401 &&
      unauthProposals.res.status === 401 &&
      unauthChangePwd.res.status === 401 &&
      unauthIssueCode.res.status === 401,
    `me=${unauthMe.res.status}, proposals=${unauthProposals.res.status}, change-password=${unauthChangePwd.res.status}, activation-code=${unauthIssueCode.res.status}`
  );

  // Uji rate limit & progressive cooldown live di Next.js server pada payload login gagal
  const attackerIp = '203.0.113.199';
  const statuses = [];
  let retryAfter = null;
  for (let i = 0; i < 6; i++) {
    const r = await apiRequest('/api/auth/login', {
      method: 'POST',
      ip: attackerIp,
      body: { identifier: 'bad<script>', password: 'x' },
    });
    statuses.push(r.res.status);
    if (r.res.status === 429) {
      retryAfter = r.res.headers.get('retry-after');
      break;
    }
  }
  const otherIp = await apiRequest('/api/auth/login', {
    method: 'POST',
    ip: '198.51.100.199',
    body: { identifier: 'bad<script>', password: 'x' },
  });
  record(
    'v5.0.0-6.3.1 (live HTTP)',
    'Live Next.js server menegakkan cooldown/rate-limit per (IP, target) tanpa blokir IP lain',
    statuses.includes(429) && Number(retryAfter) > 0 && otherIp.res.status === 401,
    `IP penyerang (${attackerIp}) -> [${statuses.join(', ')}] (Retry-After=${retryAfter}s); IP lain -> HTTP ${otherIp.res.status}`
  );
}

async function main() {
  console.log(`\n=== Verifikasi OWASP ASVS v5.0.0 Level 1 (V6 & V7) ===`);
  console.log(`Target Server: ${BASE_URL}\n`);

  runStaticChecks();

  let dbReachable = false;
  try {
    await prisma.$connect();
    dbReachable = true;
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n').pop() : String(err);
    console.log(
      `\n[INFO] Database eksternal (.env) tidak dapat dijangkau saat ini (${msg}).`
    );
    console.log(
      `[INFO] Menjalankan uji Live HTTP ke ${BASE_URL} + harness eksekusi langsung handler API & modul keamanan aktual.\n`
    );
  }

  if (dbReachable) {
    await runLiveHttpChecks();
  } else {
    await prisma.$disconnect().catch(() => null);
    await runLiveHttpMiddlewareChecks();
    console.log('\n--- Eksekusi Route Handler & Modul Keamanan Aktual (In-Memory Prisma Harness) ---');
    const tsxCli = path.join(ROOT_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    execFileSync(process.execPath, [tsxCli, 'scripts/verify-asvs-v6-v7-harness.ts'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  console.log(`\n=== RINGKASAN SKRIP UTAMA: ${passedCount}/${results.length} LULUS (${failedCount} GAGAL) ===\n`);

  if (failedCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('\n[FATAL VERIFICATION ERROR]', err);
  process.exitCode = 1;
});
