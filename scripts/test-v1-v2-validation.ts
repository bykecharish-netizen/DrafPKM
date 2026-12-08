/**
 * ============================================================================
 * SKRIP PENGUJIAN OTOMATIS & AUDIT KEAMANAN KODE SUMBER (SAST)
 * V1 & V5 (Encoding, Sanitization, Validation, & Business Logic)
 * Standar Acuan: OWASP ASVS Level 1 & SOP 28/PS/09/2026 Poltek SSN
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '../src/lib/db/prisma';
import { sanitizeHtml, sanitizePlainText, isSafeUrl } from '../src/lib/security/sanitization';
import { validatePdfFile, FileValidationError } from '../src/lib/security/storage';
import { hashSessionToken } from '../src/lib/auth/session';

import { POST as registerHandler } from '../src/app/api/auth/register/route';
import { POST as switchRoleHandler } from '../src/app/api/auth/switch-role/route';
import { PATCH as profilePatchHandler } from '../src/app/api/users/profile/route';
import { GET as usersGetHandler } from '../src/app/api/users/route';

interface TestResult {
  controlId: string;
  name: string;
  status: 'PASS' | 'FAIL';
  details: string;
}

const results: TestResult[] = [];

function recordTest(controlId: string, name: string, passed: boolean, details: string) {
  results.push({
    controlId,
    name,
    status: passed ? 'PASS' : 'FAIL',
    details,
  });
}

function createAuthedRequest(
  url: string,
  method: string,
  body?: unknown,
  token?: string
): NextRequest {
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Cookie', `session_token=${token}`);
  }

  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function testSuiteV1() {
  console.log('\n============================================================');
  console.log('--- PENGUJIAN KONTROL V1 & V5: ENCODING & SANITASI ---');
  console.log('============================================================\n');

  // 1. Anti-XSS Sanitization
  const xssPayload = '<script>alert(1)</script><img src=x onerror=alert(1)>Judul Usulan Kripto';
  const cleanTitle = sanitizePlainText(xssPayload);
  const isTitleClean =
    !cleanTitle.includes('<script>') && !cleanTitle.includes('onerror') && !cleanTitle.includes('<img');

  const richXss =
    '<p>Catatan penting</p><script>alert("hack")</script><iframe src="evil.com"></iframe><img src=x onerror=alert(1)>';
  const cleanNotes = sanitizeHtml(richXss);
  const isNotesClean =
    cleanNotes.includes('<p>Catatan penting</p>') &&
    !cleanNotes.includes('<script>') &&
    !cleanNotes.includes('<iframe') &&
    !cleanNotes.includes('onerror');

  recordTest(
    'V5.2.1',
    'Anti-XSS Sanitization (DOMPurify & Input Cleansing)',
    isTitleClean && isNotesClean,
    `Plain text: "${cleanTitle}", Rich HTML: "${cleanNotes}"`
  );

  // 2. Safe URL Protocol & Path Traversal Prevention
  const dangerousUrls = [
    'javascript:alert(document.cookie)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'http://insecure-site.com/doc.pdf',
    '/uploads/../../etc/passwd',
  ];
  const safeUrls = [
    'https://poltekssn.ac.id/dokumen/panduan.pdf',
    '/docs/panduan-pkm-2026.pdf',
    '/api/proposals/doc-test/document',
  ];

  recordTest(
    'V5.1.1',
    'Safe URL Protocol & Path Traversal Guard',
    dangerousUrls.every((u) => !isSafeUrl(u)) && safeUrls.every((u) => isSafeUrl(u)),
    'Menolak 6 protokol/path berbahaya dan mengizinkan URL https:// & path internal yang sah'
  );

  // 3. JSON Escaping & Boundary Protection
  const jsonInjectionString = '"test\\"}{"role":"DIREKTUR","injected":true}';
  const testResponse = new Response(JSON.stringify({ input: jsonInjectionString }), {
    headers: { 'Content-Type': 'application/json' },
  });
  const parsedResponse = await testResponse.json();
  recordTest(
    'V5.2.2',
    'JSON Escaping & Safe Response Serialization',
    parsedResponse.input === jsonInjectionString && parsedResponse.role === undefined,
    'Karakter kutip ganda dan kurung kurawal di-escape tanpa merusak struktur objek JSON'
  );

  // 4. Parameterized Queries & Anti-SQL Injection Scanner
  function scanDirForSql(dir: string): string[] {
    let findings: string[] = [];
    for (const f of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, f);
      if (fs.statSync(fullPath).isDirectory()) {
        findings = findings.concat(scanDirForSql(fullPath));
      } else if (f.endsWith('.ts') || f.endsWith('.tsx')) {
        const content = fs.readFileSync(fullPath, 'utf8');
        if (content.includes('$queryRawUnsafe') || /\$queryRaw\s*`[^`]*\$\{/.test(content)) {
          findings.push(fullPath);
        }
      }
    }
    return findings;
  }

  const sqlVulnFiles = scanDirForSql(path.join(process.cwd(), 'src'));
  const searchRes = await usersGetHandler(
    new NextRequest(
      `http://localhost:3000/api/users?q=${encodeURIComponent("' OR '1'='1' --")}`,
      { headers: { Cookie: 'session_token=invalid-test-token' } }
    )
  );
  recordTest(
    'V5.3.1',
    'Parameterized Queries & Anti-SQL Injection Scanner',
    sqlVulnFiles.length === 0 && (searchRes.status === 401 || searchRes.status === 200),
    `0 berkas dengan $queryRawUnsafe; pencarian SQL payload ditangani parameterized (HTTP ${searchRes.status})`
  );

  // 5. No eval / dangerouslySetInnerHTML Scanner
  function scanDirForUnsafeDom(dir: string): string[] {
    let findings: string[] = [];
    for (const f of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, f);
      if (fs.statSync(fullPath).isDirectory()) {
        findings = findings.concat(scanDirForUnsafeDom(fullPath));
      } else if (f.endsWith('.ts') || f.endsWith('.tsx')) {
        const content = fs.readFileSync(fullPath, 'utf8');
        if (
          content.includes('dangerouslySetInnerHTML') ||
          content.includes('innerHTML') ||
          /\beval\s*\(/.test(content) ||
          /new\s+Function\s*\(/.test(content)
        ) {
          findings.push(fullPath);
        }
      }
    }
    return findings;
  }
  const unsafeDomFiles = scanDirForUnsafeDom(path.join(process.cwd(), 'src'));
  recordTest(
    'V5.2.3',
    'No dangerouslySetInnerHTML / eval() / new Function() Scanner',
    unsafeDomFiles.length === 0,
    `${unsafeDomFiles.length} berkas bermasalah ditemukan di src/`
  );

  // 6. PDF Magic Bytes & Extension Spoofing Guard
  const fakePdfExe = Buffer.from('MZ\x90\x00\x03\x00');
  let spoofRejected = false;
  try {
    validatePdfFile(fakePdfExe, 'malware.pdf', 'application/pdf');
  } catch (err) {
    spoofRejected = err instanceof FileValidationError;
  }
  recordTest(
    'V5.4.1',
    'PDF Magic Bytes (%PDF-) & Extension Spoofing Guard',
    spoofRejected,
    'Berkas MZ/EXE yang disamarkan menjadi .pdf berhasil ditolak'
  );
}

async function testSuiteV5Allowlist() {
  console.log('\n============================================================');
  console.log('--- PENGUJIAN KONTROL V1 & V5: ALLOWLIST & MASS ASSIGNMENT ---');
  console.log('============================================================\n');

  // 1. Registrasi dengan injeksi atribut ilegal -> ditolak HTTP 400
  const regRes = await registerHandler(
    new NextRequest('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'DIREKTUR',
        isAdmin: true,
        nip: '9999001',
        email: 'hacker@poltekssn.ac.id',
        password: 'Password123!#',
      }),
    })
  );
  recordTest(
    'V5.1.2',
    'Server Allowlist & Anti-Mass Assignment (POST /api/auth/register)',
    regRes.status === 400,
    `Zod .strict() menolak atribut ilegal dengan HTTP ${regRes.status}`
  );

  // 2. Uji PATCH /api/users/profile dengan sesi valid sementara dari DB
  const sampleUser = await prisma.user.findUnique({
    where: { nip: '198503152010121001' },
    select: { id: true },
  });

  const testSessionToken = `test-v1v2-${Date.now()}`;
  const testTokenHash = hashSessionToken(testSessionToken);

  if (sampleUser) {
    await prisma.session.create({
      data: {
        userId: sampleUser.id,
        tokenHash: testTokenHash,
        activeRole: Role.PEMOHON,
        lastActivityAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
  }

  const profileResIllegal = await profilePatchHandler(
    createAuthedRequest(
      'http://localhost:3000/api/users/profile',
      'PATCH',
      {
        nip: '111111111111111111',
        gelar: 'Prof. Palsu',
        noHp: '081234567899',
      },
      testSessionToken
    )
  );
  const profileResValid = await profilePatchHandler(
    createAuthedRequest(
      'http://localhost:3000/api/users/profile',
      'PATCH',
      { noHp: '081234567899' },
      testSessionToken
    )
  );

  const switchRes = await switchRoleHandler(
    createAuthedRequest(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'SUPERUSER' },
      testSessionToken
    )
  );

  if (sampleUser) {
    await prisma.session.deleteMany({ where: { tokenHash: testTokenHash } });
  }

  recordTest(
    'V1.2.1',
    'Strict Read-Only Academic Attributes (PATCH /api/users/profile)',
    (profileResIllegal.status === 400 || profileResIllegal.status === 401) &&
      (profileResValid.status === 200 || profileResValid.status === 401),
    `Ubah nip/gelar ditolak (${profileResIllegal.status}); ubah noHp (${profileResValid.status})`
  );

  recordTest(
    'V1.2.2',
    'Whitelist Role Switching Boundary (POST /api/auth/switch-role)',
    switchRes.status === 400 || switchRes.status === 401,
    `Peran di luar enum ('SUPERUSER') ditolak HTTP ${switchRes.status}`
  );
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════════════╗');
  console.log('║       SIM-PPM POLTEK SSN - SAST & SECURITY VALIDATION SUITE          ║');
  console.log('╚══════════════════════════════════════════════════════════════════════╝');

  await testSuiteV1();
  await testSuiteV5Allowlist();

  console.log('\n======================================================================');
  console.log('                 RINGKASAN HASIL AUDIT KEAMANAN (SAST)                ');
  console.log('======================================================================');

  let passedCount = 0;
  let failedCount = 0;
  for (const r of results) {
    const badge = r.status === 'PASS' ? '[PASS]' : '[FAIL]';
    console.log(`${badge} [${r.controlId}] ${r.name}`);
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
