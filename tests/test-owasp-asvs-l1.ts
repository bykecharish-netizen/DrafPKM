/**
 * ============================================================================
 * SUITE VERIFIKASI FASE 3 — PENGUATAN OWASP ASVS LEVEL 1 (V1, V2, V3, V5, V6-V8)
 * ============================================================================
 */
import { NextRequest } from 'next/server';
import nextConfig from '../next.config';
import { proxy } from '@/proxy';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { POST as registerHandler } from '@/app/api/auth/register/route';
import { POST as switchRoleHandler } from '@/app/api/auth/switch-role/route';
import { GET as adminUsersHandler } from '@/app/api/admin/users/route';
import { POST as validateCplHandler } from '@/app/api/proposals/[id]/validate-cpl/route';
import { POST as approveFundingHandler } from '@/app/api/proposals/[id]/approve-funding/route';
import { POST as registerProposalHandler } from '@/app/api/proposals/[id]/register/route';
import { POST as assignReviewersHandler } from '@/app/api/proposals/[id]/assign-reviewers/route';
import { POST as kapusApproveHandler } from '@/app/api/proposals/[id]/kapus-approve/route';
import { getSessionCookieName, getSessionCookieOptions } from '@/lib/auth/session';
import { saveProposalFile } from '@/lib/security/storage';
import fs from 'fs';

function reqJson(
  url: string,
  method: string,
  body?: unknown,
  token?: string,
  extraHeaders?: Record<string, string>
): NextRequest {
  const headers = new Headers(extraHeaders || {});
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Cookie', `session_token=${token}`);
  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function loginAs(identifier: string) {
  const res = await loginHandler(
    reqJson('http://localhost:3000/api/auth/login', 'POST', {
      identifier,
      password: 'Password123!#',
    })
  );
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(/(?:__Secure-)?session_token=([^;]+)/);
  return { res, token: match ? match[1] : '', setCookie };
}

async function main() {
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, label: string, detail = '') {
    if (condition) {
      console.log(`✅ [PASS] ${label}${detail ? ` (${detail})` : ''}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${label}${detail ? ` (${detail})` : ''}`);
      failed++;
    }
  }

  console.log('🛡️ Verifikasi Penguatan OWASP ASVS Level 1 (Fase 3)\n');

  // 1. Login dengan payload SQLi & kredensial salah -> pesan error seragam 401
  const sqliRes = await loginHandler(
    reqJson('http://localhost:3000/api/auth/login', 'POST', {
      identifier: "' OR '1'='1",
      password: 'PasswordSalah#99',
    })
  );
  const wrongCredRes = await loginHandler(
    reqJson('http://localhost:3000/api/auth/login', 'POST', {
      identifier: '198503152010121001',
      password: 'PasswordSalah#99',
    })
  );
  const sqliJson = await sqliRes.json();
  const wrongJson = await wrongCredRes.json();
  assert(
    sqliRes.status === 401 &&
      wrongCredRes.status === 401 &&
      sqliJson.error === wrongJson.error &&
      sqliJson.error === 'NIP/NPM atau kata sandi salah',
    'V1/V6: Login payload SQLi & kredensial salah ditolak dengan HTTP 401 seragam',
    `msg="${sqliJson.error}"`
  );

  // 2. Manipulasi role saat registrasi (role: "ADMIN") -> ditolak 400 oleh Zod .strict()
  const regInjectRes = await registerHandler(
    reqJson('http://localhost:3000/api/auth/register', 'POST', {
      nip_npm: '222110099',
      email: 'nabila.test@poltekssn.ac.id',
      password: 'PasswordAman#2026',
      role: 'ADMIN',
    })
  );
  assert(
    regInjectRes.status === 400,
    'V2 (2.2.1/2.2.2): Manipulasi field ilegal role:"ADMIN" saat registrasi ditolak HTTP 400'
  );

  // 3. Manipulasi role saat switch-role -> ditolak 400 (luar allowlist) & 403 (tidak dimiliki)
  const taruna = await loginAs('2120014');
  const switchInvalidRes = await switchRoleHandler(
    reqJson('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'SUPERADMIN' }, taruna.token)
  );
  const switchUnownedRes = await switchRoleHandler(
    reqJson('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'ADMIN' }, taruna.token)
  );
  assert(
    switchInvalidRes.status === 400 && switchUnownedRes.status === 403,
    'V2/V8: Manipulasi switch-role ditolak (luar allowlist -> 400, peran bukan miliknya -> 403)',
    `invalid=${switchInvalidRes.status}, unowned=${switchUnownedRes.status}`
  );

  // 4. Akses langsung endpoint peran lain tanpa otorisasi -> ditolak 403
  const adminByTaruna = await adminUsersHandler(
    reqJson('http://localhost:3000/api/admin/users', 'GET', undefined, taruna.token)
  );
  assert(
    adminByTaruna.status === 403,
    'V8: Pengusul mengakses GET /api/admin/users ditolak HTTP 403 Forbidden'
  );

  // 5. Proxy guard /api/admin tanpa cookie -> 401; CORS asing -> 403; CSRF cross-site -> 403; form-urlencoded -> 415
  const proxyAdminNoAuth = proxy(reqJson('http://localhost:3000/api/admin/users', 'GET'));
  const proxyEvilCors = proxy(
    reqJson('http://localhost:3000/api/auth/login', 'POST', { a: 1 }, undefined, {
      Origin: 'https://evil-attacker.example',
    })
  );
  const proxyCrossSiteCsrf = proxy(
    reqJson('http://localhost:3000/api/auth/logout', 'POST', undefined, taruna.token, {
      'Sec-Fetch-Site': 'cross-site',
    })
  );
  const proxyFormCsrf = proxy(
    new NextRequest(new URL('http://localhost:3000/api/auth/switch-role'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: `session_token=${taruna.token}` },
      body: 'targetRole=ADMIN',
    })
  );
  const proxyRefererCsrf = proxy(
    reqJson('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'PENGUSUL' }, taruna.token, {
      Referer: 'https://evil-attacker.example/csrf.html',
    })
  );
  const proxyNoCtWithBody = proxy(
    new NextRequest(new URL('http://localhost:3000/api/auth/switch-role'), {
      method: 'POST',
      headers: { 'Content-Length': '25', Cookie: `session_token=${taruna.token}` },
    })
  );
  assert(
    proxyAdminNoAuth.status === 401 &&
      proxyEvilCors.status === 403 &&
      !proxyEvilCors.headers.get('access-control-allow-origin') &&
      proxyCrossSiteCsrf.status === 403 &&
      proxyRefererCsrf.status === 403 &&
      proxyFormCsrf.status === 415 &&
      proxyNoCtWithBody.status === 415,
    'V2/V3 (2.3.1, 3.4.2, 3.5.1-3.5.3): Proxy menolak /api/admin tanpa sesi (401), CORS asing (403), CSRF Sec-Fetch-Site/Referer (403), & form-urlencoded/tanpa Content-Type (415)'
  );

  // 6. Kaprodi Anti-COI & Workflow Step Lock (2.3.1 & V8)
  const budi = await loginAs('198503152010121001'); // Dr. Budi: KAPRODI RK & Pembimbing di prop-3 & Ketua di prop-1
  await switchRoleHandler(
    reqJson('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'KAPRODI' }, budi.token)
  );
  const kaprodiSelfCpl = await validateCplHandler(
    reqJson(
      'http://localhost:3000/api/proposals/prop-3/validate-cpl',
      'POST',
      { password: 'Password123!#', is_approved: true },
      budi.token
    ),
    { params: Promise.resolve({ id: 'prop-3' }) }
  );
  assert(
    kaprodiSelfCpl.status === 403,
    'V8: Kaprodi diblokir (403) memvalidasi CPL pada usulan yang mencantumkan dirinya sebagai Pembimbing (Anti-COI Kaprodi)',
    `HTTP ${kaprodiSelfCpl.status}`
  );

  const direktur = await loginAs('197205201998031001');
  const skipApproveRes = await approveFundingHandler(
    reqJson(
      'http://localhost:3000/api/proposals/prop-3/approve-funding',
      'POST',
      { password: 'Password123!#' },
      direktur.token
    ),
    { params: Promise.resolve({ id: 'prop-3' }) }
  );
  assert(
    skipApproveRes.status === 409,
    'V2 (2.3.1): Penetapan pendanaan langsung atas proposal MENUNGGU_VALIDASI_PRODI ditolak HTTP 409 (No Skipping Steps)',
    `HTTP ${skipApproveRes.status}`
  );

  // 7. Header keamanan & Cookie __Secure- di production + HSTS + Content-Disposition
  const originalEnv = process.env.NODE_ENV;
  (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
  const prodCookieName = getSessionCookieName();
  const prodCookieOpts = getSessionCookieOptions();
  const prodHeadersList = await nextConfig.headers!();
  (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;

  const globalHeaderRule = prodHeadersList.find((h) => h.source === '/:path*');
  const uploadsHeaderRule = prodHeadersList.find((h) => h.source === '/uploads/:path*');
  const hasHstsInProd = Boolean(
    globalHeaderRule?.headers.some(
      (hdr) =>
        hdr.key === 'Strict-Transport-Security' &&
        hdr.value.includes('max-age=31536000') &&
        hdr.value.includes('includeSubDomains')
    )
  );
  const hasNosniff = Boolean(
    globalHeaderRule?.headers.some(
      (hdr) => hdr.key === 'X-Content-Type-Options' && hdr.value === 'nosniff'
    )
  );
  const hasAttachmentOnUploads = Boolean(
    uploadsHeaderRule?.headers.some(
      (hdr) => hdr.key === 'Content-Disposition' && hdr.value === 'attachment'
    )
  );
  assert(
    prodCookieName === '__Secure-session_token' &&
      prodCookieOpts.httpOnly &&
      prodCookieOpts.secure &&
      prodCookieOpts.sameSite === 'lax' &&
      taruna.setCookie.toLowerCase().includes('httponly') &&
      (taruna.res.headers.get('cache-control') || '').includes('no-store') &&
      hasHstsInProd &&
      hasNosniff &&
      hasAttachmentOnUploads,
    'V3 & V5 (3.3.1, 3.4.1, 5.3.1): Cookie __Secure- (prod), HttpOnly/SameSite, Cache-Control: no-store, HSTS (prod), nosniff, & Content-Disposition: attachment terverifikasi'
  );

  // 8. V5 L1: Nama file UUID v4 pada saveProposalFile
  const pdfBuf = Buffer.from('%PDF-1.4\n%test\n%%EOF');
  const saved = await saveProposalFile(pdfBuf, 'test-proposal.pdf', 'proposals', 'application/pdf');
  const isUuidName = /^doc-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/i.test(
    saved.fileName
  );
  if (fs.existsSync(saved.filePath)) {
    fs.unlinkSync(saved.filePath);
  }
  assert(
    isUuidName,
    'V5 L1 (5.3.1): Unggahan PDF disimpan dengan nama acak UUID v4 non-prediktif',
    `fileName="${saved.fileName}"`
  );

  // 9. V6: Brute-Force menggunakan kata sandi pendek (<8 karakter) tetap memicu 429 pada percobaan ke-6
  const shortPwStatuses: number[] = [];
  let retryAfterHdr: string | null = null;
  for (let i = 1; i <= 6; i++) {
    const r = await loginHandler(
      reqJson('http://localhost:3000/api/auth/login', 'POST', {
        identifier: '199911112222333344',
        password: `pw${i}`,
      })
    );
    shortPwStatuses.push(r.status);
    if (r.status === 429) retryAfterHdr = r.headers.get('retry-after');
  }
  assert(
    shortPwStatuses.slice(0, 5).every((s) => s === 401) &&
      shortPwStatuses[5] === 429 &&
      Boolean(retryAfterHdr),
    'V6: Brute-Force sandi pendek (<8 char) tetap terhitung rate limit -> percobaan ke-6 HTTP 429 + Retry-After',
    `statuses=[${shortPwStatuses.join(',')}], Retry-After=${retryAfterHdr}`
  );

  // 10. V2 (2.3.1): Kunci Urutan Alur Penuh pada register, assign-reviewers, dan kapus-approve (prop-3 MENUNGGU_VALIDASI_PRODI -> 409)
  const stafPpm = await loginAs('199305102016031004');
  const kapusPpm = await loginAs('197801012003121002');
  const skipRegRes = await registerProposalHandler(
    reqJson('http://localhost:3000/api/proposals/prop-3/register', 'POST', undefined, stafPpm.token),
    { params: Promise.resolve({ id: 'prop-3' }) }
  );
  const skipAssignRes = await assignReviewersHandler(
    reqJson(
      'http://localhost:3000/api/proposals/prop-3/assign-reviewers',
      'POST',
      { assignments: [{ reviewer_id: 'u-rev-1', reviewer_slot: 1 }] },
      kapusPpm.token
    ),
    { params: Promise.resolve({ id: 'prop-3' }) }
  );
  const skipKapusRes = await kapusApproveHandler(
    reqJson(
      'http://localhost:3000/api/proposals/prop-3/kapus-approve',
      'POST',
      { decision: 'FORWARD_DIREKTUR', password: 'Password123!#', catatan: 'skip' },
      kapusPpm.token
    ),
    { params: Promise.resolve({ id: 'prop-3' }) }
  );
  assert(
    skipRegRes.status === 409 && skipAssignRes.status === 409 && skipKapusRes.status === 409,
    'V2 (2.3.1): Lompat tahap validasi Prodi pada /register, /assign-reviewers, & /kapus-approve ditolak HTTP 409',
    `reg=${skipRegRes.status}, assign=${skipAssignRes.status}, kapus=${skipKapusRes.status}`
  );

  console.log(`\n========================================`);
  console.log(`Hasil Verifikasi OWASP ASVS L1: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
