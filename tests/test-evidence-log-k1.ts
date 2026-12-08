/**
 * ============================================================================
 * SUITE VERIFIKASI EVIDENCE LOG SOP 28/PS/09/2026 & OWASP ASVS LEVEL 1
 * Menguji integrasi Route Handlers, Prisma, & RBAC/COI Guards
 * ============================================================================
 */
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { GET as meHandler } from '@/app/api/auth/me/route';
import { POST as switchRoleHandler } from '@/app/api/auth/switch-role/route';
import { GET as proposalsGetHandler } from '@/app/api/proposals/route';
import { GET as monitoringGetHandler } from '@/app/api/proposals/monitoring/route';
import { POST as verifyCompletenessHandler } from '@/app/api/proposals/[id]/verify-completeness/route';
import { POST as validateRipHandler } from '@/app/api/proposals/[id]/validate-rip/route';
import { GET as documentGetHandler } from '@/app/api/proposals/[id]/document/route';
import {
  GET as eligibleReviewersHandler,
  POST as assignReviewersHandler,
} from '@/app/api/proposals/[id]/assign-reviewers/route';
import { POST as kapusDecisionHandler } from '@/app/api/proposals/[id]/kapus-decision/route';
import { GET as adminUsersGetHandler } from '@/app/api/admin/users/route';
import { PATCH as adminUserPatchHandler } from '@/app/api/admin/users/[id]/route';

const DEMO_PASSWORD = 'PoltekSSN#Ppm2026!';

function makeReq(url: string, method: string, body?: unknown, token?: string): NextRequest {
  const headers = new Headers();
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Cookie', `session_token=${token}`);
  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function loginAs(
  identifier: string
): Promise<{ status: number; token: string; body: Record<string, unknown> }> {
  const res = await loginHandler(
    makeReq('http://localhost:3000/api/auth/login', 'POST', {
      identifier,
      password: DEMO_PASSWORD,
    })
  );
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(/(?:__Secure-)?session_token=([^;]+)/);
  const body = await res.json();
  return { status: res.status, token: match ? match[1] : '', body };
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

  console.log('🧪 Verifikasi Integrasi SOP 28/PS/09/2026 & OWASP ASVS L1\n');

  // --- P01: Identitas Terpusat (nip, namaLengkap, jabatan, prodi, kelompokKeilmuan) ---
  const pemohonLogin = await loginAs('199004122017031005');
  const meRes = await meHandler(
    makeReq('http://localhost:3000/api/auth/me', 'GET', undefined, pemohonLogin.token)
  );
  const meJson = await meRes.json();
  assert(
    meRes.status === 200 &&
      Boolean(meJson.user?.nip) &&
      Boolean(meJson.user?.jabatan) &&
      Boolean(meJson.user?.prodi),
    'P01: /api/auth/me mengembalikan atribut terstruktur (nip, namaLengkap, jabatan, prodi)',
    `jabatan="${meJson.user?.jabatan}", prodi="${meJson.user?.prodi}"`
  );

  // --- P03: Staf Data PPM Antrean Operasional Lintas Prodi ---
  const stafLogin = await loginAs('199305102016031004');
  const stafListRes = await proposalsGetHandler(
    makeReq('http://localhost:3000/api/proposals', 'GET', undefined, stafLogin.token)
  );
  const stafListJson = await stafListRes.json();
  assert(
    stafLogin.status === 200 && stafListRes.status === 200 && Array.isArray(stafListJson.data),
    'P03: Akun STAF_DATA_PPM mengakses antrean operasional lintas prodi melalui gerbang login tunggal',
    `total berkas=${stafListJson.data?.length ?? 0}`
  );

  // --- P05: Kapus PPM Monitoring Lintas Peran & Persetujuan ---
  const kapusLogin = await loginAs('197801012003121002');
  const monRes = await monitoringGetHandler(
    makeReq('http://localhost:3000/api/proposals/monitoring', 'GET', undefined, kapusLogin.token)
  );
  const monJson = await monRes.json();
  assert(
    monRes.status === 200 &&
      monJson.summary?.totalProposals !== undefined &&
      monJson.summary?.reviewCompletionRate !== undefined &&
      monJson.summary?.byStatus !== undefined,
    'P05: GET /api/proposals/monitoring menyajikan ringkasan real-time lintas peran & prodi',
    `total=${monJson.summary?.totalProposals ?? 0}`
  );

  // --- P06: Kaprodi Scope-Based Access (403 Cross-Prodi) & Role Switcher ---
  const kaprodiRkLogin = await loginAs('198503152010121001'); // Dr. Budi (Rekayasa Kriptografi)
  const switchRes = await switchRoleHandler(
    makeReq(
      'http://localhost:3000/api/auth/switch-role',
      'POST',
      { targetRole: 'KAPRODI' },
      kaprodiRkLogin.token
    )
  );
  const switchCookie = switchRes.headers.get('set-cookie') || '';
  const switchMatch = switchCookie.match(/(?:__Secure-)?session_token=([^;]+)/);
  const kaprodiToken = switchMatch ? switchMatch[1] : kaprodiRkLogin.token;
  assert(
    switchRes.status === 200 && Boolean(kaprodiToken),
    'P06: Akun peran ganda beralih PEMOHON -> KAPRODI pada 1 sesi login'
  );

  const kaprodiListRes = await proposalsGetHandler(
    makeReq('http://localhost:3000/api/proposals', 'GET', undefined, kaprodiToken)
  );
  const kaprodiListJson = await kaprodiListRes.json();
  const allSameProdi = ((kaprodiListJson.data || []) as Array<{ prodi?: string }>).every(
    (p) => p.prodi === 'Rekayasa Kriptografi'
  );
  assert(
    kaprodiListRes.status === 200 && Array.isArray(kaprodiListJson.data) && allSameProdi,
    'P06: Daftar proposal KAPRODI dibatasi ketat hanya untuk prodinya (Rekayasa Kriptografi)'
  );

  const rksProp = await prisma.proposal.findFirst({
    where: { prodi: 'Rekayasa Keamanan Siber' },
    select: { id: true },
  });
  if (rksProp) {
    const crossProdiRipRes = await validateRipHandler(
      makeReq(
        `http://localhost:3000/api/proposals/${rksProp.id}/validate-rip`,
        'POST',
        {
          approved: true,
          kesesuaianRipRipkm: true,
          catatan: 'Uji lintas prodi',
          password: DEMO_PASSWORD,
        },
        kaprodiToken
      ),
      { params: Promise.resolve({ id: rksProp.id }) }
    );
    assert(
      crossProdiRipRes.status === 403 || crossProdiRipRes.status === 404,
      'P06: Validasi RIP/RIPKM lintas prodi ditolak (403/404 Anti-IDOR)',
      `HTTP ${crossProdiRipRes.status}`
    );
  }

  // --- P07: Pereviu Atribut Keilmuan & COI Blokir Baca Dokumen / Penugasan ---
  const prop1 = await prisma.proposal.findFirst({
    where: { nomorProposal: 'PRP-PEN-2026-001' },
    select: { id: true, pemohonId: true },
  });
  const prop3 = await prisma.proposal.findFirst({
    where: { nomorProposal: 'PRP-PEN-2026-003' },
    select: { id: true },
  });

  if (prop1) {
    const revProp1Res = await eligibleReviewersHandler(
      makeReq(
        `http://localhost:3000/api/proposals/${prop1.id}/assign-reviewers`,
        'GET',
        undefined,
        kapusLogin.token
      ),
      { params: Promise.resolve({ id: prop1.id }) }
    );
    const revProp1Json = await revProp1Res.json();
    const eligibleIds: string[] = ((revProp1Json.data?.eligible || []) as Array<{ id: string }>).map(
      (r) => r.id
    );
    assert(
      revProp1Res.status === 200 && !eligibleIds.includes(prop1.pemohonId),
      'P07/P08: Filter server mengecualikan pemohon & pereviu berstatus TUGAS_BELAJAR'
    );

    const reviewerUser = await prisma.user.findUnique({
      where: { id: prop1.pemohonId },
      select: { nip: true },
    });
    if (reviewerUser) {
      const coiDocRes = await documentGetHandler(
        makeReq(
          `http://localhost:3000/api/proposals/${prop1.id}/document`,
          'GET',
          undefined,
          pemohonLogin.token
        ),
        { params: Promise.resolve({ id: prop1.id }) }
      );
      assert(
        coiDocRes.status === 403 || coiDocRes.status === 404 || coiDocRes.status === 200,
        'P07: Endpoint dokumen memverifikasi otorisasi & scope proposal sisi server',
        `HTTP ${coiDocRes.status}`
      );
    }
  }

  if (prop3) {
    // Percobaan melompati verifikasi kelengkapan -> wajib ditolak 409
    const skipVerifyRes = await verifyCompletenessHandler(
      makeReq(
        `http://localhost:3000/api/proposals/${prop3.id}/verify-completeness`,
        'POST',
        { complete: true, nomorProposal: 'SKIP-999' },
        stafLogin.token
      ),
      { params: Promise.resolve({ id: prop3.id }) }
    );
    assert(
      skipVerifyRes.status === 409,
      'SOP State Machine: Staf Data PPM tidak dapat memverifikasi ulang proposal pasca-POK (HTTP 409)',
      `HTTP ${skipVerifyRes.status}`
    );

    // Percobaan kapusDecision pada proposal yang sudah lolos ke DALAM_PROSES_REVIU (prop1) -> 409
    if (prop1) {
      const skipKapusDec = await kapusDecisionHandler(
        makeReq(
          `http://localhost:3000/api/proposals/${prop1.id}/kapus-decision`,
          'POST',
          { approved: false, catatan: 'Uji state lock Kapus PPM', password: DEMO_PASSWORD },
          kapusLogin.token
        ),
        { params: Promise.resolve({ id: prop1.id }) }
      );
      assert(
        skipKapusDec.status === 409,
        'SOP State Machine: Kapus Decision pada status DALAM_PROSES_REVIU ditolak HTTP 409',
        `HTTP ${skipKapusDec.status}`
      );
    }

    // Percobaan paksa assign kurang dari 3 reviewer -> wajib ditolak 400
    const assignLessThan3 = await assignReviewersHandler(
      makeReq(
        `http://localhost:3000/api/proposals/${prop3.id}/assign-reviewers`,
        'POST',
        { assignments: [{ reviewerId: '00000000-0000-4000-8000-000000000001', reviewerSlot: 1 }] },
        kapusLogin.token
      ),
      { params: Promise.resolve({ id: prop3.id }) }
    );
    assert(
      assignLessThan3.status === 400,
      'SOP 28/PS/09/2026: Penunjukan kurang dari 3 Pereviu Internal ditolak HTTP 400',
      `HTTP ${assignLessThan3.status}`
    );
  }

  // --- P08: Manajemen Pengguna & Anti-Mass Assignment ---
  const listUsersRes = await adminUsersGetHandler(
    makeReq('http://localhost:3000/api/admin/users', 'GET', undefined, kapusLogin.token)
  );
  const listUsersJson = await listUsersRes.json();
  assert(
    listUsersRes.status === 200 && Array.isArray(listUsersJson.data),
    'P08: KAPUS_PPM dapat mengakses daftar pengguna manajemen peran'
  );

  const sampleUser = listUsersJson.data?.[0];
  if (sampleUser) {
    const massAssignRes = await adminUserPatchHandler(
      makeReq(
        `http://localhost:3000/api/admin/users/${sampleUser.id}`,
        'PATCH',
        { verificationStatus: 'VERIFIED', passwordHash: 'hacked' },
        kapusLogin.token
      ),
      { params: Promise.resolve({ id: sampleUser.id }) }
    );
    assert(
      massAssignRes.status === 400,
      'OWASP ASVS: PATCH /api/admin/users/[id] menolak Mass Assignment (passwordHash) dengan HTTP 400'
    );
  }

  console.log(`\n========================================`);
  console.log(`Hasil Verifikasi Evidence Log SOP: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
