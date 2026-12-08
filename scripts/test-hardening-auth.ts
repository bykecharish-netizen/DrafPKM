/**
 * SIM-PPM POLTEK SSN - AUTH & RBAC HARDENING TEST SUITE
 * Memvalidasi Kontrol V1 (Sanitization) dan V2/V3/V5 (OWASP ASVS Level 1)
 * Diselaraskan dengan SOP 28/PS/09/2026 Poltek SSN
 */

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { POST as switchRoleHandler } from '@/app/api/auth/switch-role/route';
import { POST as validateRipHandler } from '@/app/api/proposals/[id]/validate-rip/route';
import { sanitizeLogInput } from '@/lib/security/audit';

const DEMO_PASSWORD = 'PoltekSSN#Ppm2026!';

interface TestResult {
  code: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

const results: TestResult[] = [];

function recordTest(code: string, name: string, passed: boolean, details: string) {
  results.push({
    code,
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

async function runHardeningTests() {
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║       SIM-PPM POLTEK SSN - AUTH & RBAC HARDENING TEST SUITE          ║');
  console.log('║       Pengujian Kontrol V1, V2, V3, & V5 (OWASP ASVS Level 1)        ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

  // TEST 1: XSS Payload pada Login
  const xssRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
      identifier: '<script>alert(1)</script>',
      password: DEMO_PASSWORD,
    })
  );
  const xssBody = await xssRes.json();
  recordTest(
    'HARDEN-01',
    'Mitigasi XSS Payload pada Login (<script>alert(1)</script>)',
    xssRes.status === 401 && xssBody.error === 'NIP/email atau kata sandi salah',
    `HTTP ${xssRes.status}: "${xssBody.error}"`
  );

  // TEST 2: SQL Injection Payload pada Login
  const sqliRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
      identifier: "' OR '1'='1",
      password: DEMO_PASSWORD,
    })
  );
  const sqliBody = await sqliRes.json();
  recordTest(
    'HARDEN-02',
    "Mitigasi SQL Injection pada Login (' OR '1'='1)",
    sqliRes.status === 401 && sqliBody.error === 'NIP/email atau kata sandi salah',
    `HTTP ${sqliRes.status}: "${sqliBody.error}"`
  );

  // TEST 3: Mass Assignment Injeksi Field Ilegal ({"role": "DIREKTUR"}) pada Login
  const massAssignRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
      identifier: '198503152010121001',
      password: DEMO_PASSWORD,
      role: 'DIREKTUR',
    })
  );
  const massAssignBody = await massAssignRes.json();
  recordTest(
    'HARDEN-03',
    'Pencegahan Mass Assignment via Zod .strict() (Injeksi {"role": "DIREKTUR"})',
    massAssignRes.status === 400 || massAssignRes.status === 401,
    `HTTP ${massAssignRes.status}: "${massAssignBody.error}"`
  );

  // TEST 4: Manipulasi Peran ({"targetRole": "DIREKTUR"}) oleh Akun PEMOHON
  const pemohonLoginRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
      identifier: '199004122017031005',
      password: DEMO_PASSWORD,
    })
  );
  const pemohonCookie = pemohonLoginRes.headers.get('set-cookie') || '';
  const pemohonToken = (pemohonCookie.match(/(?:__Secure-)?session_token=([^;]+)/) || [])[1];

  const pemohonSwitchRes = await switchRoleHandler(
    createJsonRequest(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'DIREKTUR' },
      pemohonToken
    )
  );
  const pemohonSwitchBody = await pemohonSwitchRes.json();
  recordTest(
    'HARDEN-04',
    'Pencegahan Manipulasi Peran Ilegal oleh Akun Non-Direktur (PEMOHON -> DIREKTUR)',
    pemohonSwitchRes.status === 403 &&
      pemohonSwitchBody.error === 'Peran tidak diizinkan atau tidak aktif untuk akun ini',
    `HTTP ${pemohonSwitchRes.status}: "${pemohonSwitchBody.error}"`
  );

  // TEST 5: Valid Multi-Role Switcher (Dr. Budi: PEMOHON -> KAPRODI)
  const budiLoginRes = await loginHandler(
    createJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
      identifier: '198503152010121001',
      password: DEMO_PASSWORD,
    })
  );
  const budiCookie = budiLoginRes.headers.get('set-cookie') || '';
  const budiToken = (budiCookie.match(/(?:__Secure-)?session_token=([^;]+)/) || [])[1];

  const budiSwitchKaprodiRes = await switchRoleHandler(
    createJsonRequest(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'KAPRODI' },
      budiToken
    )
  );
  const budiSwitchKaprodiBody = await budiSwitchKaprodiRes.json();
  recordTest(
    'HARDEN-05',
    'Pergantian Peran Sah Multi-Role (Dr. Budi Santoso: PEMOHON -> KAPRODI)',
    budiSwitchKaprodiRes.status === 200 && budiSwitchKaprodiBody.activeRole === 'KAPRODI',
    `HTTP ${budiSwitchKaprodiRes.status} (activeRole: "${budiSwitchKaprodiBody.activeRole}")`
  );

  // TEST 6: Budi mencoba beralih ke DIREKTUR -> ditolak 403
  const budiSwitchDirRes = await switchRoleHandler(
    createJsonRequest(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'DIREKTUR' },
      budiToken
    )
  );
  const budiSwitchDirBody = await budiSwitchDirRes.json();
  recordTest(
    'HARDEN-06',
    'Pencegahan Eskalasi Peran ke DIREKTUR oleh Dosen Non-Direktur',
    budiSwitchDirRes.status === 403 &&
      budiSwitchDirBody.error === 'Peran tidak diizinkan atau tidak aktif untuk akun ini',
    `HTTP ${budiSwitchDirRes.status}: "${budiSwitchDirBody.error}"`
  );

  // TEST 7: Penguncian Urutan Alur (Akses API Kaprodi saat activeRole = PEMOHON)
  await switchRoleHandler(
    createJsonRequest(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'PEMOHON' },
      budiToken
    )
  );
  const sampleProp = await prisma.proposal.findFirst({ select: { id: true } });
  const skipStepRes = await validateRipHandler(
    createJsonRequest(
      `http://localhost:3000/api/proposals/${sampleProp?.id || '00000000-0000-4000-8000-000000000001'}/validate-rip`,
      'POST',
      { approved: true, kesesuaianRipRipkm: true, catatan: 'Uji', password: DEMO_PASSWORD },
      budiToken
    ),
    {
      params: Promise.resolve({
        id: sampleProp?.id || '00000000-0000-4000-8000-000000000001',
      }),
    }
  );
  recordTest(
    'HARDEN-07',
    'Penguncian Peran Aktif (Akses API Kaprodi saat activeRole = PEMOHON ditolak 403)',
    skipStepRes.status === 403,
    `HTTP ${skipStepRes.status}`
  );

  // TEST 8: Anti-Log Injection ([\r\n\t])
  const logPayload = '198503152010121001\r\n[FAKE] DIREKTUR LOGIN\tSUCCESS';
  const sanitizedLog = sanitizeLogInput(logPayload);
  const noControlChars = !/[\r\n\t]/.test(sanitizedLog);
  recordTest(
    'HARDEN-08',
    'Anti-Log Injection ([\\r\\n\\t]) pada Audit Logger',
    noControlChars,
    `Sanitized: "${sanitizedLog}"`
  );

  console.log('\n======================================================================');
  console.log('                 RINGKASAN HASIL AUDIT & HARDENING                    ');
  console.log('======================================================================');

  let passedCount = 0;
  for (const r of results) {
    if (r.status === 'PASS') passedCount++;
    console.log(`[${r.status}] [${r.code}] ${r.name}`);
    console.log(`       -> ${r.details}\n`);
  }

  console.log(`TOTAL: ${results.length}, PASS: ${passedCount}, FAIL: ${results.length - passedCount}`);
  if (passedCount !== results.length) process.exit(1);
}

runHardeningTests().catch((err) => {
  console.error('Unhandled test suite error:', err);
  process.exit(1);
});
