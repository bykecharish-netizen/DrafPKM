/**
 * ============================================================================
 * SUITE VERIFIKASI FASE 3 — PENGUATAN OWASP ASVS LEVEL 1 (V1, V2, V3, V5)
 * Diselaraskan dengan SOP 28/PS/09/2026 Poltek SSN
 * ============================================================================
 */
import { NextRequest } from 'next/server';
import fs from 'fs';
import nextConfig from '../next.config';
import { proxy } from '@/proxy';
import { prisma } from '@/lib/db/prisma';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { POST as registerHandler } from '@/app/api/auth/register/route';
import { POST as switchRoleHandler } from '@/app/api/auth/switch-role/route';
import { GET as adminUsersHandler } from '@/app/api/admin/users/route';
import { POST as validateRipHandler } from '@/app/api/proposals/[id]/validate-rip/route';
import { POST as disposisiHandler } from '@/app/api/proposals/[id]/disposisi/route';
import { POST as verifyCompletenessHandler } from '@/app/api/proposals/[id]/verify-completeness/route';
import { POST as assignReviewersHandler } from '@/app/api/proposals/[id]/assign-reviewers/route';
import { POST as kapusDecisionHandler } from '@/app/api/proposals/[id]/kapus-decision/route';
import { getSessionCookieName, getSessionCookieOptions } from '@/lib/auth/session';
import { saveProposalFile } from '@/lib/security/storage';

const DEMO_PASSWORD = 'PoltekSSN#Ppm2026!';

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
      password: DEMO_PASSWORD,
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

  console.log('🛡️ Verifikasi Penguatan OWASP ASVS Level 1 (SOP 28/PS/09/2026)\n');

  // 1. Login dengan payload SQLi & kredensial salah -> pesan error seragam 401
  const sqliRes = await loginHandler(
    reqJson('http://localhost:3000/api/auth/login', 'POST', {
      identifier: "' OR '1'='1",
      password: 'PasswordSalah#99',
    })
  );
  const wrongCredRes = await loginHandler(
    reqJson('http://localhost:3000/api/auth/login', 'POST', {
      identifier: '199004122017031005',
      password: 'PasswordSalah#99',
    })
  );
  const sqliJson = await sqliRes.json();
  const wrongJson = await wrongCredRes.json();
  assert(
    sqliRes.status === 401 &&
      wrongCredRes.status === 401 &&
      sqliJson.error === wrongJson.error &&
      sqliJson.error === 'NIP/email atau kata sandi salah',
    'V2/V5: Login payload SQLi & kredensial salah ditolak dengan HTTP 401 seragam',
    `msg="${sqliJson.error}"`
  );

  // 2. Manipulasi role saat registrasi (role: "DIREKTUR") -> ditolak 400 oleh Zod .strict()
  const regInjectRes = await registerHandler(
    reqJson('http://localhost:3000/api/auth/register', 'POST', {
      nip: '198901012015011099',
      email: 'farhan.hakim@poltekssn.ac.id',
      password: 'PasswordAman#2026',
      role: 'DIREKTUR',
    })
  );
  assert(
    regInjectRes.status === 400,
    'V1/V5: Manipulasi field ilegal role:"DIREKTUR" saat registrasi ditolak HTTP 400'
  );

  // 3. Manipulasi role saat switch-role -> ditolak 400 (luar allowlist) & 403 (tidak dimiliki)
  const pemohon = await loginAs('199004122017031005');
  const switchInvalidRes = await switchRoleHandler(
    reqJson(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'SUPERADMIN' },
      pemohon.token
    )
  );
  const switchUnownedRes = await switchRoleHandler(
    reqJson(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'DIREKTUR' },
      pemohon.token
    )
  );
  assert(
    switchInvalidRes.status === 400 && switchUnownedRes.status === 403,
    'V1/V3: Manipulasi switch-role ditolak (luar allowlist -> 400, peran bukan miliknya -> 403)',
    `invalid=${switchInvalidRes.status}, unowned=${switchUnownedRes.status}`
  );

  // 4. Akses langsung endpoint peran lain tanpa otorisasi -> ditolak 403
  const adminByPemohon = await adminUsersHandler(
    reqJson('http://localhost:3000/api/admin/users', 'GET', undefined, pemohon.token)
  );
  assert(
    adminByPemohon.status === 403,
    'V1: Pemohon mengakses GET /api/admin/users ditolak HTTP 403 Forbidden'
  );

  // 5. Proxy guard /api/admin tanpa cookie -> 401; CORS asing -> 403; CSRF cross-site -> 403; form-urlencoded -> 415
  const proxyAdminNoAuth = proxy(reqJson('http://localhost:3000/api/admin/users', 'GET'));
  const proxyEvilCors = proxy(
    reqJson('http://localhost:3000/api/auth/login', 'POST', { a: 1 }, undefined, {
      Origin: 'https://evil-attacker.example',
    })
  );
  const proxyCrossSiteCsrf = proxy(
    reqJson('http://localhost:3000/api/auth/logout', 'POST', undefined, pemohon.token, {
      'Sec-Fetch-Site': 'cross-site',
    })
  );
  const proxyFormCsrf = proxy(
    new NextRequest(new URL('http://localhost:3000/api/auth/switch-role'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: `session_token=${pemohon.token}`,
      },
      body: 'targetRole=DIREKTUR',
    })
  );
  const proxyRefererCsrf = proxy(
    reqJson(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'PEMOHON' },
      pemohon.token,
      {
        Referer: 'https://evil-attacker.example/csrf.html',
      }
    )
  );
  const proxyNoCtWithBody = proxy(
    new NextRequest(new URL('http://localhost:3000/api/auth/switch-role'), {
      method: 'POST',
      headers: { 'Content-Length': '25', Cookie: `session_token=${pemohon.token}` },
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
    'V1/V3: Proxy menolak /api/admin tanpa sesi (401), CORS asing (403), CSRF Sec-Fetch-Site/Referer (403), & form-urlencoded/tanpa Content-Type (415)'
  );

  // 6. Kaprodi Anti-COI & Workflow Step Lock
  const budi = await loginAs('198503152010121001');
  const swBudi = await switchRoleHandler(
    reqJson('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'KAPRODI' }, budi.token)
  );
  const swBudiCookie = swBudi.headers.get('set-cookie') || '';
  const swBudiMatch = swBudiCookie.match(/(?:__Secure-)?session_token=([^;]+)/);
  const budiKaprodiToken = swBudiMatch ? swBudiMatch[1] : budi.token;
  const budiProp = await prisma.proposal.findFirst({
    where: { prodi: 'Rekayasa Keamanan Siber' },
    select: { id: true },
  });
  if (budiProp) {
    const kaprodiCrossProdi = await validateRipHandler(
      reqJson(
        `http://localhost:3000/api/proposals/${budiProp.id}/validate-rip`,
        'POST',
        {
          approved: true,
          kesesuaianRipRipkm: true,
          catatan: 'Uji lintas prodi',
          password: DEMO_PASSWORD,
        },
        budiKaprodiToken
      ),
      { params: Promise.resolve({ id: budiProp.id }) }
    );
    assert(
      kaprodiCrossProdi.status === 403 || kaprodiCrossProdi.status === 404,
      'V1: Kaprodi diblokir (403/404 Anti-IDOR) memvalidasi RIP/RIPKM proposal di luar prodinya',
      `HTTP ${kaprodiCrossProdi.status}`
    );
  }

  const propKaprodiPending = await prisma.proposal.findFirst({
    where: { nomorProposal: 'PRP-PKM-2026-004' },
    select: { id: true },
  });

  if (propKaprodiPending) {
    const direktur = await loginAs('197205201998031001');
    const skipDisposisiRes = await disposisiHandler(
      reqJson(
        `http://localhost:3000/api/proposals/${propKaprodiPending.id}/disposisi`,
        'POST',
        { decision: 'SETUJUI_DISPOSISI', catatan: 'Lompat tahap', password: DEMO_PASSWORD },
        direktur.token
      ),
      { params: Promise.resolve({ id: propKaprodiPending.id }) }
    );
    assert(
      skipDisposisiRes.status === 403 ||
        skipDisposisiRes.status === 404 ||
        skipDisposisiRes.status === 409,
      'V1/V5: Disposisi Direktur langsung atas proposal belum ber-Nota Dinas ditolak HTTP 403/404/409',
      `HTTP ${skipDisposisiRes.status}`
    );

    const stafPpm = await loginAs('199305102016031004');
    const kapusPpm = await loginAs('197801012003121002');
    const skipVerifyRes = await verifyCompletenessHandler(
      reqJson(
        `http://localhost:3000/api/proposals/${propKaprodiPending.id}/verify-completeness`,
        'POST',
        { complete: true },
        stafPpm.token
      ),
      { params: Promise.resolve({ id: propKaprodiPending.id }) }
    );
    const skipAssignRes = await assignReviewersHandler(
      reqJson(
        `http://localhost:3000/api/proposals/${propKaprodiPending.id}/assign-reviewers`,
        'POST',
        {
          assignments: [
            { reviewerId: '00000000-0000-4000-8000-000000000001', reviewerSlot: 1 },
            { reviewerId: '00000000-0000-4000-8000-000000000002', reviewerSlot: 2 },
            { reviewerId: '00000000-0000-4000-8000-000000000003', reviewerSlot: 3 },
          ],
        },
        kapusPpm.token
      ),
      { params: Promise.resolve({ id: propKaprodiPending.id }) }
    );
    const skipKapusRes = await kapusDecisionHandler(
      reqJson(
        `http://localhost:3000/api/proposals/${propKaprodiPending.id}/kapus-decision`,
        'POST',
        { approved: true, password: DEMO_PASSWORD, catatan: 'skip' },
        kapusPpm.token
      ),
      { params: Promise.resolve({ id: propKaprodiPending.id }) }
    );
    assert(
      skipVerifyRes.status === 404 &&
        skipAssignRes.status === 404 &&
        skipKapusRes.status === 404,
      'V1 (Anti-IDOR & State Machine): Lompat tahap validasi Kaprodi pada /verify-completeness, /assign-reviewers, & /kapus-decision ditolak HTTP 404',
      `verify=${skipVerifyRes.status}, assign=${skipAssignRes.status}, kapus=${skipKapusRes.status}`
    );
  }

  // 7. Header keamanan & Cookie __Secure- di production + HSTS
  const originalEnv = process.env.NODE_ENV;
  (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
  const prodCookieName = getSessionCookieName();
  const prodCookieOpts = getSessionCookieOptions();
  const prodHeadersList = await nextConfig.headers!();
  (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;

  const globalHeaderRule = prodHeadersList.find((h) => h.source === '/:path*');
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
  assert(
    prodCookieName === '__Secure-session_token' &&
      prodCookieOpts.httpOnly &&
      prodCookieOpts.secure &&
      prodCookieOpts.sameSite === 'lax' &&
      pemohon.setCookie.toLowerCase().includes('httponly') &&
      (pemohon.res.headers.get('cache-control') || '').includes('no-store') &&
      hasHstsInProd &&
      hasNosniff,
    'V3 & V5: Cookie __Secure- (prod), HttpOnly/SameSite, Cache-Control: no-store, HSTS (prod), & nosniff terverifikasi'
  );

  // 8. V5 L1: Nama file UUID v4 pada saveProposalFile di direktori non-publik
  const pdfBuf = Buffer.from('%PDF-1.4\n%test\n%%EOF');
  const saved = await saveProposalFile(pdfBuf, 'test-proposal.pdf', 'proposals', 'application/pdf');
  const isUuidName =
    /^doc-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/i.test(
      saved.fileName
    );
  if (fs.existsSync(saved.filePath)) {
    fs.unlinkSync(saved.filePath);
  }
  assert(
    isUuidName,
    'V5 L1: Unggahan PDF disimpan dengan nama acak UUID v4 non-prediktif di storage terisolasi',
    `fileName="${saved.fileName}"`
  );

  // 9. V2: Brute-Force memicu HTTP 429 + Retry-After
  const bruteTestNip = `199999${Date.now().toString().slice(-12)}`;
  const bruteStatuses: number[] = [];
  let retryAfterHdr: string | null = null;
  for (let i = 1; i <= 6; i++) {
    const r = await loginHandler(
      reqJson('http://localhost:3000/api/auth/login', 'POST', {
        identifier: bruteTestNip,
        password: `PasswordSalahKe${i}#`,
      })
    );
    bruteStatuses.push(r.status);
    if (r.status === 429) retryAfterHdr = r.headers.get('retry-after');
  }
  assert(
    bruteStatuses.slice(0, 5).every((s) => s === 401) &&
      bruteStatuses[5] === 429 &&
      Boolean(retryAfterHdr),
    'V2: Brute-Force memicu HTTP 429 + Retry-After pada percobaan ke-6',
    `statuses=[${bruteStatuses.join(',')}], Retry-After=${retryAfterHdr}`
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
