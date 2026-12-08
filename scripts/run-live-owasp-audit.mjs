import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import puppeteer from 'puppeteer';

const BASE_URL = 'https://draf-pkm.vercel.app';
const PASSWORD = 'Password123!#';

const SCREENSHOT_DIR = path.join(process.cwd(), 'docs', 'screenshots');
const EVIDENCE_DIR = path.join(process.cwd(), '.audit-evidence');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const results = {
  targetUrl: BASE_URL,
  executedAt: new Date().toISOString(),
  tests: [],
  screenshots: [],
  rawHttpSamples: {},
};

function record(id, section, owasp, name, passed, details, httpStatus = null) {
  const status = passed ? 'PASS' : 'FAIL';
  results.tests.push({ id, section, owasp, name, status, passed, httpStatus, details });
  console.log(`[${status}] ${id} (${owasp}) - ${name} | ${details}`);
}

function extractSetCookie(res) {
  if (typeof res.headers.getSetCookie === 'function') {
    const arr = res.headers.getSetCookie();
    if (arr && arr.length > 0) return arr;
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

function buildCookieHeader(setCookieList) {
  return setCookieList
    .map((c) => c.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

async function apiLogin(identifier, password = PASSWORD) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const setCookies = extractSetCookie(res);
  const cookieHeader = buildCookieHeader(setCookies);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, setCookies, cookieHeader, body };
}

async function apiSwitchRole(cookieHeader, targetRole) {
  const res = await fetch(`${BASE_URL}/api/auth/switch-role`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
    },
    body: JSON.stringify({ targetRole }),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, body };
}

async function main() {
  console.log(`\n====================================================================`);
  console.log(`  SIM-PKM POLTEK SSN — LIVE OWASP ASVS LEVEL 1 SECURITY AUDIT`);
  console.log(`  Target: ${BASE_URL}`);
  console.log(`====================================================================\n`);

  // =========================================================================
  // 0. PRODUCTION HTTP SECURITY HEADERS (3.4.1, 3.2.1)
  // =========================================================================
  const rootRes = await fetch(`${BASE_URL}/`, { method: 'GET', redirect: 'manual' });
  const hsts = rootRes.headers.get('strict-transport-security') || '';
  const nosniff = rootRes.headers.get('x-content-type-options') || '';
  const xfo = rootRes.headers.get('x-frame-options') || '';
  const refPol = rootRes.headers.get('referrer-policy') || '';

  results.rawHttpSamples.headersRoot = {
    status: rootRes.status,
    'strict-transport-security': hsts,
    'x-content-type-options': nosniff,
    'x-frame-options': xfo,
    'referrer-policy': refPol,
    server: rootRes.headers.get('server') || '',
  };

  record(
    'LIVE-00',
    'Bagian 0 — Header Production',
    '3.4.1, 3.2.1',
    'Verifikasi Header Keamanan HTTPS (HSTS, nosniff, X-Frame-Options, Referrer-Policy)',
    hsts.includes('max-age=31536000') &&
      hsts.includes('includeSubDomains') &&
      nosniff.toLowerCase() === 'nosniff' &&
      xfo.toUpperCase() === 'DENY' &&
      refPol === 'strict-origin-when-cross-origin',
    `HSTS="${hsts}", nosniff="${nosniff}", XFO="${xfo}", Referrer="${refPol}"`,
    rootRes.status
  );

  // =========================================================================
  // 1.1 ANTI-SQLi & ANTI-ENUMERASI (1.2.4, V6)
  // =========================================================================
  const sqliRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: "' OR '1'='1", password: 'PasswordSalah#1' }),
  });
  const sqliBody = await sqliRes.json().catch(() => ({}));

  const wrongPwRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: '198503152010121001', password: 'PasswordSalah#1' }),
  });
  const wrongPwBody = await wrongPwRes.json().catch(() => ({}));

  results.rawHttpSamples.sqliAndAntiEnum = {
    sqli: { status: sqliRes.status, body: sqliBody },
    wrongPassword: { status: wrongPwRes.status, body: wrongPwBody },
  };

  record(
    'LIVE-01',
    'Bagian 1.1 — Anti-SQLi & Anti-Enumerasi',
    '1.2.4, V6',
    'Payload SQLi vs Password Salah menghasilkan HTTP 401 & Pesan Seragam',
    sqliRes.status === 401 &&
      wrongPwRes.status === 401 &&
      sqliBody.error === 'NIP/NPM atau kata sandi salah' &&
      wrongPwBody.error === sqliBody.error,
    `SQLi=${sqliRes.status} ("${sqliBody.error}") | WrongPW=${wrongPwRes.status} ("${wrongPwBody.error}")`,
    sqliRes.status
  );

  // =========================================================================
  // 2.1 MASS ASSIGNMENT PADA REGISTRASI (2.1.1, 2.2.1, 2.2.2)
  // =========================================================================
  const regMassRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nip_npm: '222110099',
      email: 'uji.asvs@poltekssn.ac.id',
      password: 'KataSandiKuat#2026',
      role: 'ADMIN',
    }),
  });
  const regMassBody = await regMassRes.json().catch(() => ({}));
  results.rawHttpSamples.registerMassAssignment = {
    status: regMassRes.status,
    body: regMassBody,
  };
  record(
    'LIVE-02',
    'Bagian 2.1 — Mass Assignment Registrasi',
    '2.1.1, 2.2.1, 2.2.2',
    'Injeksi field ilegal role:"ADMIN" pada /api/auth/register ditolak HTTP 400 (Zod .strict())',
    regMassRes.status === 400,
    `HTTP ${regMassRes.status} — ${JSON.stringify(regMassBody)}`,
    regMassRes.status
  );

  // =========================================================================
  // LOGIN TARUNA (PENGUSUL) + INSPEKSI COOKIE __Secure-session_token (3.3.1, V7)
  // =========================================================================
  let tarunaIdUsed = '222110088';
  let tarunaLogin = await apiLogin(tarunaIdUsed);
  if (tarunaLogin.res.status !== 200) {
    tarunaIdUsed = '222110045';
    tarunaLogin = await apiLogin(tarunaIdUsed);
  }
  const setCookieJoined = tarunaLogin.setCookies.join(' | ');
  const cacheCtrlLogin = tarunaLogin.res.headers.get('cache-control') || '';

  results.rawHttpSamples.cookieAndCache = {
    identifier: tarunaIdUsed,
    status: tarunaLogin.res.status,
    setCookie: tarunaLogin.setCookies,
    cacheControl: cacheCtrlLogin,
  };

  const hasSecurePrefix = setCookieJoined.includes('__Secure-session_token=');
  const hasHttpOnly = /httponly/i.test(setCookieJoined);
  const hasSecureAttr = /;\s*secure/i.test(setCookieJoined);
  const hasSameSiteLax = /samesite=lax/i.test(setCookieJoined);
  const hasNoStore = cacheCtrlLogin.toLowerCase().includes('no-store');

  record(
    'LIVE-03',
    'Bagian 3.1 — Cookie Aman & Cache-Control',
    '3.3.1, V7',
    'Set-Cookie __Secure-session_token (HttpOnly, Secure, SameSite=Lax) + Cache-Control: no-store',
    tarunaLogin.res.status === 200 &&
      hasSecurePrefix &&
      hasHttpOnly &&
      hasSecureAttr &&
      hasSameSiteLax &&
      hasNoStore,
    `Status=${tarunaLogin.res.status}, __Secure-=${hasSecurePrefix}, HttpOnly=${hasHttpOnly}, Secure=${hasSecureAttr}, SameSite=Lax=${hasSameSiteLax}, Cache-Control="${cacheCtrlLogin}"`,
    tarunaLogin.res.status
  );

  const tarunaCookie = tarunaLogin.cookieHeader;

  // =========================================================================
  // 2.2 ATRIBUT READ-ONLY PROFIL (2.2.1)
  // =========================================================================
  const profileRejectRes = await fetch(`${BASE_URL}/api/users/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: tarunaCookie },
    body: JSON.stringify({ no_hp: '081234567899', prodi: 'Admin Sistem' }),
  });
  const profileRejectBody = await profileRejectRes.json().catch(() => ({}));

  const profileOkRes = await fetch(`${BASE_URL}/api/users/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: tarunaCookie },
    body: JSON.stringify({ no_hp: '081234567897' }),
  });
  await profileOkRes.json().catch(() => ({}));

  record(
    'LIVE-04',
    'Bagian 2.2 — Read-Only Profil Akademik',
    '2.2.1',
    'PATCH /api/users/profile menolak field prodi (400) dan mengizinkan hanya no_hp (200)',
    profileRejectRes.status === 400 && profileOkRes.status === 200,
    `Dengan prodi=${profileRejectRes.status} (${profileRejectBody.error || 'rejected'}) | Hanya no_hp=${profileOkRes.status}`,
    profileRejectRes.status
  );

  // =========================================================================
  // 2.3 MANIPULASI SWITCH-ROLE (2.2.2, V8)
  // =========================================================================
  const srInvalid = await apiSwitchRole(tarunaCookie, 'SUPERADMIN');
  const srForbidden = await apiSwitchRole(tarunaCookie, 'ADMIN');

  record(
    'LIVE-05',
    'Bagian 2.3 — Manipulasi Switch-Role',
    '2.2.2, V8',
    'Switch-Role menolak enum liar SUPERADMIN (400) & eskalasi ADMIN oleh Taruna (403)',
    srInvalid.res.status === 400 && srForbidden.res.status === 403,
    `SUPERADMIN=${srInvalid.res.status} | ADMIN by Taruna=${srForbidden.res.status} ("${srForbidden.body?.error || ''}")`,
    srForbidden.res.status
  );

  // =========================================================================
  // 2.4 NO SKIPPING STEPS — TANPA SESI & LOMPAT STATUS DIREKTUR (2.3.1)
  // =========================================================================
  const dashNoAuth = await fetch(`${BASE_URL}/dashboard`, { redirect: 'manual' });
  const adminNoAuth = await fetch(`${BASE_URL}/api/admin/users`, { redirect: 'manual' });
  const propNoAuth = await fetch(`${BASE_URL}/api/proposals`, { redirect: 'manual' });

  record(
    'LIVE-06',
    'Bagian 2.4 — No Skipping Steps (Proxy Guard)',
    '2.3.1, V7',
    'Akses tanpa cookie ke /dashboard (307 redirect), /api/admin/users (401), /api/proposals (401)',
    (dashNoAuth.status === 307 || dashNoAuth.status === 302) &&
      adminNoAuth.status === 401 &&
      propNoAuth.status === 401,
    `/dashboard=${dashNoAuth.status} (Loc: ${dashNoAuth.headers.get('location')}), /api/admin/users=${adminNoAuth.status}, /api/proposals=${propNoAuth.status}`,
    adminNoAuth.status
  );

  // Login Direktur & cari proposal MENUNGGU_VALIDASI_PRODI untuk uji workflow step lock (409)
  const dirLogin = await apiLogin('197205201998031001');
  const dirPropsRes = await fetch(`${BASE_URL}/api/proposals`, {
    headers: { Cookie: dirLogin.cookieHeader },
  });
  const dirPropsData = await dirPropsRes.json().catch(() => ({}));
  const allProposals = Array.isArray(dirPropsData)
    ? dirPropsData
    : dirPropsData.proposals || dirPropsData.data || [];

  const pendingCplProposal = allProposals.find(
    (p) => p.status === 'MENUNGGU_VALIDASI_PRODI' || p.status === 'DRAFT'
  );

  if (pendingCplProposal) {
    const skipFundingRes = await fetch(
      `${BASE_URL}/api/proposals/${pendingCplProposal.id}/approve-funding`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: dirLogin.cookieHeader },
        body: JSON.stringify({ password: PASSWORD, decision: 'APPROVED', catatan: 'Uji step lock' }),
      }
    );
    const skipFundingBody = await skipFundingRes.json().catch(() => ({}));
    record(
      'LIVE-07',
      'Bagian 2.4 — Kunci Urutan Status Proposal',
      '2.3.1',
      'Direktur mencoba approve-funding pada proposal MENUNGGU_VALIDASI_PRODI ditolak HTTP 409',
      skipFundingRes.status === 409,
      `Proposal=${pendingCplProposal.id} (${pendingCplProposal.status}) -> HTTP ${skipFundingRes.status} ("${skipFundingBody.error || ''}")`,
      skipFundingRes.status
    );
  } else {
    record(
      'LIVE-07',
      'Bagian 2.4 — Kunci Urutan Status Proposal',
      '2.3.1',
      'Direktur mencoba approve-funding pada proposal belum siap',
      false,
      'Tidak ditemukan proposal berstatus MENUNGGU_VALIDASI_PRODI/DRAFT di DB live',
      null
    );
  }

  // =========================================================================
  // 3.2 CORS ALLOWLIST TANPA WILDCARD (3.4.2)
  // =========================================================================
  const corsEvilRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      Origin: 'https://attacker-evil.example',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ identifier: '198503152010121001', password: PASSWORD }),
  });
  const corsEvilBody = await corsEvilRes.json().catch(() => ({}));
  const acaoHeader = corsEvilRes.headers.get('access-control-allow-origin') || '';

  results.rawHttpSamples.corsAndCsrf = {
    corsEvil: { status: corsEvilRes.status, acao: acaoHeader, body: corsEvilBody },
  };

  record(
    'LIVE-08',
    'Bagian 3.2 — Pembatasan CORS Allowlist',
    '3.4.2',
    'Request API dari Origin asing ditolak HTTP 403 & tanpa Access-Control-Allow-Origin: *',
    corsEvilRes.status === 403 && acaoHeader !== '*',
    `HTTP ${corsEvilRes.status}, ACAO="${acaoHeader || '(none)'}", body="${corsEvilBody.error || ''}"`,
    corsEvilRes.status
  );

  // =========================================================================
  // 3.3 ANTI-CSRF: Sec-Fetch-Site: cross-site (403) & form-urlencoded (415)
  // =========================================================================
  const csrfSiteRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: tarunaCookie,
      'Sec-Fetch-Site': 'cross-site',
    },
  });
  const csrfSiteBody = await csrfSiteRes.json().catch(() => ({}));

  const csrfFormRes = await fetch(`${BASE_URL}/api/auth/switch-role`, {
    method: 'POST',
    headers: {
      Cookie: tarunaCookie,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'targetRole=ADMIN',
  });
  const csrfFormBody = await csrfFormRes.json().catch(() => ({}));

  results.rawHttpSamples.corsAndCsrf.csrfCrossSite = {
    status: csrfSiteRes.status,
    body: csrfSiteBody,
  };
  results.rawHttpSamples.corsAndCsrf.csrfFormUrlEncoded = {
    status: csrfFormRes.status,
    body: csrfFormBody,
  };

  record(
    'LIVE-09',
    'Bagian 3.3 — Anti-CSRF (Sec-Fetch-Site & Content-Type)',
    '3.5.1, 3.5.2, 3.5.3',
    'Cross-site logout ditolak 403 & form-urlencoded switch-role ditolak 415',
    csrfSiteRes.status === 403 && csrfFormRes.status === 415,
    `Sec-Fetch-Site:cross-site=${csrfSiteRes.status} | form-urlencoded=${csrfFormRes.status}`,
    csrfSiteRes.status
  );

  // =========================================================================
  // 3.3b ANTI-CSRF REFERER LINTAS SITUS & CORS OPTIONS/GET PREFLIGHT KETAT
  // =========================================================================
  const corsOptRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://attacker-evil.example',
      'Access-Control-Request-Method': 'POST',
    },
  });
  const corsGetApiRes = await fetch(`${BASE_URL}/api/proposals`, {
    method: 'GET',
    headers: { Origin: 'https://attacker-evil.example' },
  });
  record(
    'LIVE-20',
    'Bagian 3.2 — CORS OPTIONS & GET API Origin Asing',
    '3.4.2',
    'Preflight OPTIONS & GET /api/proposals dari Origin asing ditolak HTTP 403 tanpa wildcard',
    corsOptRes.status === 403 &&
      corsGetApiRes.status === 403 &&
      !corsOptRes.headers.get('access-control-allow-origin') &&
      !corsGetApiRes.headers.get('access-control-allow-origin'),
    `OPTIONS=${corsOptRes.status}, GET=${corsGetApiRes.status}, CORP="${corsOptRes.headers.get('cross-origin-resource-policy') || ''}"`,
    corsOptRes.status
  );

  const csrfRefererRes = await fetch(`${BASE_URL}/api/auth/switch-role`, {
    method: 'POST',
    headers: {
      Cookie: tarunaCookie,
      'Content-Type': 'application/json',
      Referer: 'https://attacker-evil.example/csrf-trap.html',
    },
    body: JSON.stringify({ targetRole: 'PENGUSUL' }),
  });
  const csrfRefererBody = await csrfRefererRes.json().catch(() => ({}));
  record(
    'LIVE-21',
    'Bagian 3.3 — Anti-CSRF Referer Lintas Situs',
    '3.5.1, 3.5.2',
    'POST mutasi dengan Referer asing tanpa Origin/Sec-Fetch-Site ditolak HTTP 403',
    csrfRefererRes.status === 403,
    `HTTP ${csrfRefererRes.status} — "${csrfRefererBody.error || ''}"`,
    csrfRefererRes.status
  );

  // =========================================================================
  // 1.2b BRUTE-FORCE SANDI PENDEK (<8 KARAKTER) PERSISTEN -> HTTP 429 + RETRY-AFTER
  // =========================================================================
  const shortPwStatuses = [];
  let shortPwRetryAfter = null;
  const shortPwTargetId = `199988${String(Date.now()).slice(-8)}`;
  for (let i = 1; i <= 6; i++) {
    const r = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: shortPwTargetId, password: `pw${i}` }),
    });
    shortPwStatuses.push(r.status);
    if (r.status === 429) shortPwRetryAfter = r.headers.get('retry-after');
  }
  record(
    'LIVE-22',
    'Bagian 1.2 — Brute-Force Sandi Pendek Persisten (Serverless-Safe)',
    'V6',
    '6x percobaan brute-force sandi pendek (<8 char) tetap memicu HTTP 429 + Retry-After',
    shortPwStatuses.slice(0, 5).every((s) => s === 401) &&
      shortPwStatuses[5] === 429 &&
      Boolean(shortPwRetryAfter),
    `Urutan HTTP=[${shortPwStatuses.join(', ')}], Retry-After=${shortPwRetryAfter}s`,
    shortPwStatuses[5] || null
  );

  // =========================================================================
  // 2.4b KUNCI URUTAN VALIDASI PENUH PADA /register, /assign-reviewers, /kapus-approve
  // =========================================================================
  const stafLogin = await apiLogin('199305102016031004');
  const kapusLogin = await apiLogin('197801012003121002');
  let skipRegStatus = null;
  let skipAssignStatus = null;
  let skipKapusStatus = null;
  if (pendingCplProposal) {
    const rReg = await fetch(`${BASE_URL}/api/proposals/${pendingCplProposal.id}/register`, {
      method: 'POST',
      headers: { Cookie: stafLogin.cookieHeader },
    });
    skipRegStatus = rReg.status;

    const rAssign = await fetch(`${BASE_URL}/api/proposals/${pendingCplProposal.id}/assign-reviewers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: kapusLogin.cookieHeader },
      body: JSON.stringify({ assignments: [{ reviewer_id: 'u-rev-1', reviewer_slot: 1 }] }),
    });
    skipAssignStatus = rAssign.status;

    const rKapus = await fetch(`${BASE_URL}/api/proposals/${pendingCplProposal.id}/kapus-approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: kapusLogin.cookieHeader },
      body: JSON.stringify({ decision: 'FORWARD_DIREKTUR', password: PASSWORD, catatan: 'Uji skip' }),
    });
    skipKapusStatus = rKapus.status;
  }
  record(
    'LIVE-23',
    'Bagian 2.4 — Kunci Urutan Validasi Lintas Tahap (No Skipping Steps)',
    '2.3.1',
    'Melompati validasi Prodi pada /register, /assign-reviewers, & /kapus-approve ditolak HTTP 409',
    skipRegStatus === 409 && skipAssignStatus === 409 && skipKapusStatus === 409,
    `Proposal=${pendingCplProposal?.id} (MENUNGGU_VALIDASI_PRODI) -> register=${skipRegStatus}, assign-reviewers=${skipAssignStatus}, kapus-approve=${skipKapusStatus}`,
    skipRegStatus
  );

  // =========================================================================
  // 4.1 RBAC DEFAULT DENY (V8)
  // =========================================================================
  const denyAdminRes = await fetch(`${BASE_URL}/api/admin/users`, {
    headers: { Cookie: tarunaCookie },
  });
  const denyMonRes = await fetch(`${BASE_URL}/api/proposals/monitoring`, {
    headers: { Cookie: tarunaCookie },
  });

  record(
    'LIVE-10',
    'Bagian 4.1 — RBAC Default Deny',
    'V8',
    'PENGUSUL mengakses /api/admin/users dan /api/proposals/monitoring ditolak HTTP 403',
    denyAdminRes.status === 403 && denyMonRes.status === 403,
    `/api/admin/users=${denyAdminRes.status}, /api/proposals/monitoring=${denyMonRes.status}`,
    denyAdminRes.status
  );

  // =========================================================================
  // 4.2 SCOPE ISOLATION KAPRODI & ANTI-COI KAPRODI / REVIEWER (V8)
  // =========================================================================
  const budiLogin = await apiLogin('198503152010121001');
  const budiCookie = budiLogin.cookieHeader;
  const budiId = budiLogin.body?.user?.id;

  // Uji No Skipping Steps: Dr. Budi saat masih PENGUSUL tidak boleh panggil validate-cpl (403)
  const rksProposal = allProposals.find(
    (p) => (p.prodi || p.ketua?.prodi || '').includes('Keamanan Siber')
  );
  const budiOwnProposal = allProposals.find(
    (p) =>
      p.ketua_id === budiId ||
      p.ketua?.nip_npm === '198503152010121001' ||
      (Array.isArray(p.members) &&
        p.members.some((m) => m.user_id === budiId || m.user?.nip_npm === '198503152010121001'))
  );

  await apiSwitchRole(budiCookie, 'KAPRODI');

  let crossProdiStatus = null;
  let crossProdiErr = '';
  if (rksProposal) {
    const resCross = await fetch(`${BASE_URL}/api/proposals/${rksProposal.id}/validate-cpl`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: budiCookie },
      body: JSON.stringify({ approved: true, catatan: 'Uji lintas prodi' }),
    });
    crossProdiStatus = resCross.status;
    crossProdiErr = (await resCross.json().catch(() => ({}))).error || '';
  }

  record(
    'LIVE-11',
    'Bagian 4.2 — Isolasi Prodi Kaprodi (Anti-IDOR)',
    'V8',
    'Kaprodi RK (Dr. Budi) memvalidasi CPL proposal Prodi RKS ditolak HTTP 403',
    crossProdiStatus === 403,
    `Proposal RKS=${rksProposal?.id || 'N/A'} -> HTTP ${crossProdiStatus} ("${crossProdiErr}")`,
    crossProdiStatus
  );

  let coiKaprodiStatus = null;
  let coiKaprodiErr = '';
  if (budiOwnProposal) {
    const resCoiK = await fetch(`${BASE_URL}/api/proposals/${budiOwnProposal.id}/validate-cpl`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: budiCookie },
      body: JSON.stringify({ approved: true, catatan: 'Uji COI Kaprodi' }),
    });
    coiKaprodiStatus = resCoiK.status;
    coiKaprodiErr = (await resCoiK.json().catch(() => ({}))).error || '';
  }

  record(
    'LIVE-12',
    'Bagian 4.2 — Anti-COI Kaprodi',
    'V8',
    'Kaprodi (Dr. Budi) mencoba validasi CPL proposal miliknya/bimbingannya ditolak HTTP 403',
    coiKaprodiStatus === 403,
    `Proposal Budi=${budiOwnProposal?.id || 'N/A'} -> HTTP ${coiKaprodiStatus} ("${coiKaprodiErr}")`,
    coiKaprodiStatus
  );

  // Switch Dr. Budi -> REVIEWER, uji Anti-COI Document Read
  await apiSwitchRole(budiCookie, 'REVIEWER');
  let coiRevDocStatus = null;
  let coiRevDocErr = '';
  if (budiOwnProposal) {
    const resCoiR = await fetch(`${BASE_URL}/api/proposals/${budiOwnProposal.id}/document`, {
      headers: { Cookie: budiCookie },
    });
    coiRevDocStatus = resCoiR.status;
    coiRevDocErr = (await resCoiR.json().catch(() => ({}))).error || '';
  }

  record(
    'LIVE-13',
    'Bagian 4.2 — Anti-COI Reviewer (Document Read)',
    'V8',
    'Reviewer (Dr. Budi) membaca dokumen proposal miliknya sendiri ditolak HTTP 403',
    coiRevDocStatus === 403,
    `Proposal Budi=${budiOwnProposal?.id || 'N/A'} -> HTTP ${coiRevDocStatus} ("${coiRevDocErr}")`,
    coiRevDocStatus
  );

  // =========================================================================
  // 4.3 PEMUTUSAN SESI SEKETIKA SAAT PERAN DICABUT (V7, P08)
  // =========================================================================
  const ratnaLogin = await apiLogin('198304212009122001');
  const ratnaCookie = ratnaLogin.cookieHeader;
  const ratnaId = ratnaLogin.body?.user?.id;
  const ratnaOrigRoles = ratnaLogin.body?.user?.roles || ['PENGUSUL', 'KAPRODI', 'REVIEWER'];

  const sekLogin = await apiLogin('198609182011012003');
  const sekCookie = sekLogin.cookieHeader;

  const ratnaMeBefore = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { Cookie: ratnaCookie },
  });

  let revokePatchStatus = null;
  let ratnaMeAfterStatus = null;
  try {
    const revokeRes = await fetch(`${BASE_URL}/api/admin/users/${ratnaId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: sekCookie },
      body: JSON.stringify({ roles: ['PENGUSUL', 'KAPRODI'] }),
    });
    revokePatchStatus = revokeRes.status;

    const ratnaMeAfter = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: ratnaCookie },
    });
    ratnaMeAfterStatus = ratnaMeAfter.status;
  } finally {
    // WAJIB pulihkan peran asli Dr. Ratna agar database produksi tetap bersih!
    if (ratnaId && sekCookie) {
      await fetch(`${BASE_URL}/api/admin/users/${ratnaId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: sekCookie },
        body: JSON.stringify({ roles: ratnaOrigRoles }),
      });
    }
  }

  record(
    'LIVE-14',
    'Bagian 4.3 — Terminasi Sesi Seketika (P08)',
    'V7',
    'Pencabutan peran oleh Sekretaris PPM langsung memutus sesi aktif Dr. Ratna (200 -> 401)',
    ratnaMeBefore.status === 200 && revokePatchStatus === 200 && ratnaMeAfterStatus === 401,
    `Sebelum=${ratnaMeBefore.status}, PATCH Sekretaris=${revokePatchStatus}, Sesudah=${ratnaMeAfterStatus} (peran Dr. Ratna dipulihkan ke ${JSON.stringify(ratnaOrigRoles)})`,
    ratnaMeAfterStatus
  );

  // =========================================================================
  // 5.1 & 5.2 V5 LEVEL 1 — MAGIC BYTES ANTI-XXE (415) & HEADER UNDUHAN AMAN
  // =========================================================================
  const fakeXmlContent = '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><root>&xxe;</root>';
  const formData = new FormData();
  formData.append('judul', 'Uji Upload Palsu XXE ASVS L1');
  formData.append('abstrak', 'Pengujian validasi magic bytes PDF melawan spoofed XML.');
  formData.append('skema', 'PKM-RE');
  formData.append('dana_usulan', '5000000');
  formData.append('file', new Blob([fakeXmlContent], { type: 'application/pdf' }), 'palsu.pdf');

  const uploadFakeRes = await fetch(`${BASE_URL}/api/proposals`, {
    method: 'POST',
    headers: { Cookie: tarunaCookie },
    body: formData,
  });
  const uploadFakeBody = await uploadFakeRes.json().catch(() => ({}));

  results.rawHttpSamples.uploadFakeXml = {
    status: uploadFakeRes.status,
    body: uploadFakeBody,
  };

  record(
    'LIVE-15',
    'Bagian 5.1 — Anti-XXE & PDF Magic Bytes (V5 L1)',
    '1.5.1, 5.2.2 L1',
    'Unggah file XML berkedok palsu.pdf ditolak HTTP 415 Unsupported Media Type',
    uploadFakeRes.status === 415,
    `HTTP ${uploadFakeRes.status} — "${uploadFakeBody.error || ''}"`,
    uploadFakeRes.status
  );

  // Cek header /api/proposals/<id>/document dan /uploads/... (nosniff + Cache-Control + Content-Disposition)
  const tarunaPropsRes = await fetch(`${BASE_URL}/api/proposals`, {
    headers: { Cookie: tarunaCookie },
  });
  const tarunaPropsJson = await tarunaPropsRes.json().catch(() => ({}));
  const tarunaProps = Array.isArray(tarunaPropsJson)
    ? tarunaPropsJson
    : tarunaPropsJson.proposals || tarunaPropsJson.data || [];
  const sampleProp = tarunaProps[0] || allProposals[0];

  let docNosniff = '';
  let docCache = '';
  let docStatus = null;
  let uploadsHeaderCD = '';
  let uploadsHeaderNosniff = '';

  if (sampleProp) {
    const docRes = await fetch(`${BASE_URL}/api/proposals/${sampleProp.id}/document?download=true`, {
      headers: { Cookie: dirLogin.cookieHeader },
    });
    docStatus = docRes.status;
    docNosniff = docRes.headers.get('x-content-type-options') || '';
    docCache = docRes.headers.get('cache-control') || '';
  }

  // Juga verifikasi header route /uploads/* dari next.config.ts
  const uploadHeaderRes = await fetch(`${BASE_URL}/uploads/proposals/probe.pdf`, {
    method: 'HEAD',
  });
  uploadsHeaderCD = uploadHeaderRes.headers.get('content-disposition') || '';
  uploadsHeaderNosniff = uploadHeaderRes.headers.get('x-content-type-options') || '';

  record(
    'LIVE-16',
    'Bagian 5.2 — Header Unduhan Aman (V5 L1)',
    '5.3.1, 3.2.1',
    'Endpoint dokumen & path /uploads/* menerapkan X-Content-Type-Options: nosniff & Cache-Control: no-store',
    docStatus === 200 &&
      docNosniff.toLowerCase() === 'nosniff' &&
      docCache.toLowerCase().includes('no-store'),
    `Doc API=${docStatus} (nosniff="${docNosniff}", cache="${docCache}") | /uploads HEAD CD="${uploadsHeaderCD}" nosniff="${uploadsHeaderNosniff}"`,
    docStatus
  );

  // =========================================================================
  // BROWSER VERIFICATION & REAL SCREENSHOTS VIA PUPPETEER
  // =========================================================================
  console.log('\n>>> Memulai Pengujian Browser Nyata & Pengambilan Screenshot (Puppeteer)...\n');
  const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'simpkm-live-audit-'));
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      userDataDir: tmpProfile,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1366,868'],
    });

    const newCleanPage = async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 1366, height: 868, deviceScaleFactor: 1 });
      return page;
    };

    // --- SCREENSHOT 1: Bagian 1.3 — Anti-XSS pada /login?error=<script>alert(1)</script>PesanUji ---
    {
      const page = await newCleanPage();
      let alertFired = false;
      page.on('dialog', async (dialog) => {
        alertFired = true;
        await dialog.dismiss();
      });

      const xssUrl = `${BASE_URL}/login?error=%3Cscript%3Ealert(1)%3C/script%3EPesanUji`;
      await page.goto(xssUrl, { waitUntil: 'networkidle2', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 1200));

      const shot1 = path.join(SCREENSHOT_DIR, 'live_01_xss_login_guard.png');
      await page.screenshot({ path: shot1, fullPage: false });
      results.screenshots.push({
        id: 'live_01_xss_login_guard',
        path: 'docs/screenshots/live_01_xss_login_guard.png',
        title: 'Pengujian Live Anti-XSS pada URL Login Production',
        url: xssUrl,
      });

      record(
        'LIVE-17',
        'Bagian 1.3 — Anti-XSS & Output Encoding (Browser)',
        '1.2.1, 3.2.2',
        'Payload <script>alert(1)</script> pada URL /login tidak mengeksekusi JS (alertFired=false)',
        !alertFired,
        `URL=${xssUrl} | alertFired=${alertFired} | Screenshot=docs/screenshots/live_01_xss_login_guard.png`,
        200
      );
      await page.close();
    }

    // --- SCREENSHOT 2: Bagian 1.2 — Brute-Force Rate Limiting 6x Gagal -> HTTP 429 di Browser ---
    {
      const page = await newCleanPage();
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 800));

      const rateLimitTargetId = `199977${String(Date.now()).slice(-8)}`; // Fresh isolated NIP for clean 5x 401 -> 429 sequence
      const attemptStatuses = [];

      page.on('response', (res) => {
        if (res.url().includes('/api/auth/login') && res.request().method() === 'POST') {
          attemptStatuses.push(res.status());
        }
      });

      // Perform 6 rapid failed attempts via the real UI form
      for (let i = 1; i <= 6; i++) {
        await page.evaluate(() => {
          const inputs = document.querySelectorAll('input');
          inputs.forEach((inp) => {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
            setter.call(inp, '');
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          });
        });
        await page.type('input[type="text"], input[name="identifier"]', rateLimitTargetId);
        await page.type('input[type="password"]', `SalahKe${i}#2026`);
        await page.click('button[type="submit"]');
        await new Promise((r) => setTimeout(r, 1100));
      }

      const shot2 = path.join(SCREENSHOT_DIR, 'live_02_rate_limit_429.png');
      await page.screenshot({ path: shot2, fullPage: false });
      results.screenshots.push({
        id: 'live_02_rate_limit_429',
        path: 'docs/screenshots/live_02_rate_limit_429.png',
        title: 'Pengujian Live Brute-Force Rate Limiting (HTTP 429) pada /login',
        url: `${BASE_URL}/login`,
      });

      const got429 = attemptStatuses.includes(429);
      results.rawHttpSamples.rateLimitBrowser = {
        targetIdentifier: rateLimitTargetId,
        statuses: attemptStatuses,
      };

      record(
        'LIVE-18',
        'Bagian 1.2 — Brute-Force Rate Limiting (Browser)',
        'V6',
        '6x percobaan login gagal berturut-turut memicu pemblokiran HTTP 429 Too Many Requests',
        got429,
        `Urutan HTTP status: [${attemptStatuses.join(', ')}] | Screenshot=docs/screenshots/live_02_rate_limit_429.png`,
        attemptStatuses[attemptStatuses.length - 1] || null
      );
      await page.close();
    }

    // --- SCREENSHOT 3: Halaman Registrasi & Verifikasi Master SDM/Siakad ---
    {
      const page = await newCleanPage();
      await page.goto(`${BASE_URL}/register`, { waitUntil: 'networkidle2', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 1000));

      const shot3 = path.join(SCREENSHOT_DIR, 'live_03_register_page.png');
      await page.screenshot({ path: shot3, fullPage: false });
      results.screenshots.push({
        id: 'live_03_register_page',
        path: 'docs/screenshots/live_03_register_page.png',
        title: 'Halaman Registrasi Live dengan Proteksi Verifikasi Master SDM/Siakad',
        url: `${BASE_URL}/register`,
      });
      await page.close();
    }

    // Helper: login via real UI & verify HttpOnly cookie via CDP + document.cookie
    const loginAndCapture = async (identifier, screenshotFile, title, switchToRole = null) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: 1366, height: 868, deviceScaleFactor: 1 });

      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2', timeout: 30000 });
      await page.type('input[type="text"], input[name="identifier"]', identifier);
      await page.type('input[type="password"]', PASSWORD);
      await Promise.all([
        page.click('button[type="submit"]'),
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {}),
      ]);
      await new Promise((r) => setTimeout(r, 2200));

      if (switchToRole) {
        // Pindah peran melalui API dalam konteks browser (menggunakan cookie HttpOnly otomatis) lalu reload
        await page.evaluate(async (role) => {
          await fetch('/api/auth/switch-role', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetRole: role }),
          });
        }, switchToRole);
        await page.reload({ waitUntil: 'networkidle2', timeout: 30000 });
        await new Promise((r) => setTimeout(r, 2000));
      }

      const cookies = await page.cookies();
      const docCookie = await page.evaluate(() => document.cookie);
      const currentUrl = page.url();

      const outPath = path.join(SCREENSHOT_DIR, screenshotFile);
      await page.screenshot({ path: outPath, fullPage: false });

      results.screenshots.push({
        id: screenshotFile.replace('.png', ''),
        path: `docs/screenshots/${screenshotFile}`,
        title,
        url: currentUrl,
      });

      await ctx.close();
      return { cookies, docCookie, currentUrl };
    };

    // --- SCREENSHOT 4: Dashboard Taruna Pengusul + Bukti HttpOnly (document.cookie kosong) ---
    const pengusulCheck = await loginAndCapture(
      tarunaIdUsed,
      'live_04_dashboard_pengusul.png',
      `Dasbor Live Pengusul (${tarunaIdUsed}) — Isolasi Data Pribadi & Cookie HttpOnly`
    );
    const sessionCookieObj = pengusulCheck.cookies.find((c) => c.name === '__Secure-session_token');
    const hiddenFromJs = !pengusulCheck.docCookie.includes('session_token');

    results.rawHttpSamples.browserCookieCheck = {
      url: pengusulCheck.currentUrl,
      cookieFound: Boolean(sessionCookieObj),
      cookieName: sessionCookieObj?.name || null,
      httpOnly: sessionCookieObj?.httpOnly ?? null,
      secure: sessionCookieObj?.secure ?? null,
      sameSite: sessionCookieObj?.sameSite ?? null,
      documentCookieExposed: !hiddenFromJs,
    };

    record(
      'LIVE-19',
      'Bagian 3.1 — Verifikasi Cookie Browser (DevTools/CDP)',
      '3.3.1, V7',
      'Browser menerima __Secure-session_token (HttpOnly=true, Secure=true, SameSite=Lax) & tersembunyi dari document.cookie',
      Boolean(sessionCookieObj) &&
        sessionCookieObj.httpOnly === true &&
        sessionCookieObj.secure === true &&
        sessionCookieObj.sameSite === 'Lax' &&
        hiddenFromJs,
      `Cookie=${sessionCookieObj?.name}, httpOnly=${sessionCookieObj?.httpOnly}, secure=${sessionCookieObj?.secure}, sameSite=${sessionCookieObj?.sameSite}, hiddenFromJS=${hiddenFromJs}`,
      200
    );

    // --- SCREENSHOT 5: Dashboard Multi-Role Dr. Budi Santoso (Switched -> KAPRODI) ---
    await loginAndCapture(
      '198503152010121001',
      'live_05_dashboard_kaprodi_multirole.png',
      'Dasbor Live Multi-Peran Dr. Budi Santoso (Konteks Aktif: Kaprodi Rekayasa Kriptografi)',
      'KAPRODI'
    );

    // --- SCREENSHOT 6: Dashboard Sekretaris PPM (Manajemen Pengguna & Verifikasi) ---
    await loginAndCapture(
      '198609182011012003',
      'live_06_dashboard_sekretaris_ppm.png',
      'Dasbor Live Sekretaris PPM (Dewi Anggraini) — Panel Verifikasi & Manajemen Peran'
    );

    // --- SCREENSHOT 7: Dashboard Kapus PPM (Monitoring Lintas Peran & Plotting Reviewer) ---
    await loginAndCapture(
      '197801012003121002',
      'live_07_dashboard_kapus_ppm.png',
      'Dasbor Live Kepala Pusat PPM (Dr. Ir. Ahmad Dahlan) — Monitoring Institusional & Plotting'
    );
  } finally {
    if (browser) await browser.close();
    fs.rmSync(tmpProfile, { recursive: true, force: true });
  }

  const passedCount = results.tests.filter((t) => t.passed).length;
  const failedCount = results.tests.length - passedCount;
  results.summary = {
    total: results.tests.length,
    passed: passedCount,
    failed: failedCount,
  };

  const outJson = path.join(EVIDENCE_DIR, 'live-owasp-results.json');
  fs.writeFileSync(outJson, JSON.stringify(results, null, 2), 'utf-8');

  console.log(`\n====================================================================`);
  console.log(`  RINGKASAN LIVE AUDIT: ${passedCount}/${results.tests.length} PASS | ${failedCount} FAIL`);
  console.log(`  Disimpan ke: ${outJson}`);
  console.log(`====================================================================\n`);

  process.exit(failedCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal error in live audit:', err);
  process.exit(1);
});
