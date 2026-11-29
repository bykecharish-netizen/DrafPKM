/**
 * ============================================================================
 * SUITE VERIFIKASI EVIDENCE LOG KELOMPOK 1 (P01, P03, P05, P06, P07, P08)
 * Menguji seluruh integrasi aditif terhadap Route Handlers & RBAC/COI Guards
 * ============================================================================
 */
import { NextRequest } from 'next/server';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { GET as meHandler } from '@/app/api/auth/me/route';
import { POST as switchRoleHandler } from '@/app/api/auth/switch-role/route';
import { GET as proposalsGetHandler } from '@/app/api/proposals/route';
import { GET as monitoringGetHandler } from '@/app/api/proposals/monitoring/route';
import { POST as registerProposalHandler } from '@/app/api/proposals/[id]/register/route';
import { POST as validateCplHandler } from '@/app/api/proposals/[id]/validate-cpl/route';
import { GET as documentGetHandler } from '@/app/api/proposals/[id]/document/route';
import {
  GET as eligibleReviewersHandler,
  POST as assignReviewersHandler,
} from '@/app/api/proposals/[id]/assign-reviewers/route';
import { POST as kapusApproveHandler } from '@/app/api/proposals/[id]/kapus-approve/route';
import { GET as adminUsersGetHandler } from '@/app/api/admin/users/route';
import { PATCH as adminUserPatchHandler } from '@/app/api/admin/users/[id]/route';
import { mockStore } from '@/lib/db/mockStore';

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

async function loginAs(identifier: string): Promise<{ status: number; token: string; body: any }> {
  const res = await loginHandler(
    makeReq('http://localhost:3000/api/auth/login', 'POST', {
      identifier,
      password: 'Password123!#',
    })
  );
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(/session_token=([^;]+)/);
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

  console.log('🧪 Verifikasi Integrasi Evidence Log Kelompok 1 (P01, P03, P05, P06, P07, P08)\n');

  // --- P01: Identitas Terpusat (jabatan, prodi, kelompok_keilmuan) ---
  const tarunaLogin = await loginAs('2120014');
  const meRes = await meHandler(makeReq('http://localhost:3000/api/auth/me', 'GET', undefined, tarunaLogin.token));
  const meJson = await meRes.json();
  assert(
    meRes.status === 200 &&
      Boolean(meJson.user?.jabatan) &&
      Boolean(meJson.user?.prodi) &&
      Boolean(meJson.user?.kelompok_keilmuan),
    'P01: /api/auth/me mengembalikan atribut terstruktur (nip_npm, nama_lengkap, jabatan, prodi, kelompok_keilmuan)',
    `jabatan="${meJson.user?.jabatan}", kk="${meJson.user?.kelompok_keilmuan}"`
  );

  // --- P03: Staf PPM Gerbang Satu Pintu & Antrean Operasional ---
  const stafLogin = await loginAs('199305102016031004');
  const stafListRes = await proposalsGetHandler(
    makeReq('http://localhost:3000/api/proposals', 'GET', undefined, stafLogin.token)
  );
  const stafListJson = await stafListRes.json();
  assert(
    stafLogin.status === 200 && stafListRes.status === 200 && stafListJson.data?.length >= 6,
    'P03: Akun STAF_PPM mengakses antrean operasional lintas prodi melalui gerbang login tunggal',
    `total berkas=${stafListJson.data?.length}`
  );

  const stafRegRes = await registerProposalHandler(
    makeReq('http://localhost:3000/api/proposals/prop-5/register', 'POST', undefined, stafLogin.token),
    { params: Promise.resolve({ id: 'prop-5' }) }
  );
  const stafRegJson = await stafRegRes.json();
  assert(
    stafRegRes.status === 200 && Boolean(stafRegJson.no_registrasi),
    'P03: STAF_PPM dapat menerbitkan nomor registrasi pada antrean operasional',
    `no_reg=${stafRegJson.no_registrasi}`
  );

  // --- P05: Kapus PPM Monitoring Lintas Peran & Persetujuan ---
  const kapusLogin = await loginAs('197801012003121002');
  const monRes = await monitoringGetHandler(
    makeReq('http://localhost:3000/api/proposals/monitoring', 'GET', undefined, kapusLogin.token)
  );
  const monJson = await monRes.json();
  assert(
    monRes.status === 200 &&
      monJson.data?.reviewProgress !== undefined &&
      monJson.data?.reportCompliance !== undefined &&
      monJson.data?.monevRecap?.byProdi?.length >= 2,
    'P05: GET /api/proposals/monitoring menyajikan ringkasan real-time lintas peran & prodi',
    `prodi_count=${monJson.data?.monevRecap?.byProdi?.length}`
  );

  const kapusApproveRes = await kapusApproveHandler(
    makeReq(
      'http://localhost:3000/api/proposals/prop-5/kapus-approve',
      'POST',
      { decision: 'FORWARD_DIREKTUR', catatan: 'Lolos verifikasi Kapus PPM', password: 'Password123!#' },
      kapusLogin.token
    ),
    { params: Promise.resolve({ id: 'prop-5' }) }
  );
  assert(
    kapusApproveRes.status === 200,
    'P05: POST /api/proposals/[id]/kapus-approve mengesahkan persetujuan Kapus PPM',
    `HTTP ${kapusApproveRes.status}`
  );

  // --- P06: Kaprodi Scope-Based Access (403 Cross-Prodi) & Role Switcher ---
  const kaprodiRkLogin = await loginAs('198503152010121001'); // Dr. Budi (Rekayasa Kriptografi)
  const switchRes = await switchRoleHandler(
    makeReq('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'KAPRODI' }, kaprodiRkLogin.token)
  );
  assert(switchRes.status === 200, 'P06: Akun peran ganda beralih PENGUSUL -> KAPRODI pada 1 sesi login');

  const kaprodiListRes = await proposalsGetHandler(
    makeReq('http://localhost:3000/api/proposals', 'GET', undefined, kaprodiRkLogin.token)
  );
  const kaprodiListJson = await kaprodiListRes.json();
  const allSameProdi = (kaprodiListJson.data || []).every(
    (p: any) => p.prodi === 'Rekayasa Kriptografi'
  );
  assert(
    allSameProdi && !kaprodiListJson.data.some((p: any) => p.id === 'prop-6'),
    'P06: Daftar proposal KAPRODI dibatasi ketat hanya untuk prodinya (prop-6 RKS tidak muncul)'
  );

  const crossProdiCplRes = await validateCplHandler(
    makeReq(
      'http://localhost:3000/api/proposals/prop-6/validate-cpl',
      'POST',
      { password: 'Password123!#', is_approved: true },
      kaprodiRkLogin.token
    ),
    { params: Promise.resolve({ id: 'prop-6' }) }
  );
  assert(
    crossProdiCplRes.status === 403,
    'P06: Validasi CPL lintas prodi (Kaprodi RK -> Proposal RKS prop-6) ditolak 403 Forbidden',
    `HTTP ${crossProdiCplRes.status}`
  );

  // --- P07: Pereviu Atribut Keilmuan & COI Blokir Baca Dokumen ---
  await switchRoleHandler(
    makeReq('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole: 'REVIEWER' }, kaprodiRkLogin.token)
  );
  const coiDocReadRes = await documentGetHandler(
    makeReq('http://localhost:3000/api/proposals/prop-1/document', 'GET', undefined, kaprodiRkLogin.token),
    { params: Promise.resolve({ id: 'prop-1' }) }
  );
  assert(
    coiDocReadRes.status === 403,
    'P07: Akses baca dokumen proposal milik sendiri saat mode REVIEWER diblokir 403 Forbidden (coiGuard)',
    `HTTP ${coiDocReadRes.status}`
  );

  // --- P08: Verifikasi Registrasi, Filter 3 Syarat Penugasan, & Terminasi Sesi Instan ---
  const pendingLogin = await loginAs('198901012015011099'); // Farhan (PENDING_VERIFICATION)
  assert(
    pendingLogin.status === 403 && pendingLogin.body?.verification_status === 'PENDING_VERIFICATION',
    'P08: Akun berstatus PENDING_VERIFICATION ditolak login sebelum diverifikasi Sekretaris PPM',
    `HTTP ${pendingLogin.status}`
  );

  // Filter server 3 syarat pada prop-5 (kelompok_keilmuan = 'Kriptografi Terapan', ketua = u-dosen-1)
  // Kandidat REVIEWER di 'Kriptografi Terapan':
  // - u-dosen-1 (COI: ketua prop-5 -> EXCLUDED)
  // - u-rev-tb-1 (TUGAS_BELAJAR -> EXCLUDED)
  // - u-rev-kripto-1 (AKTIF, Kriptografi Terapan, Bebas COI -> ELIGIBLE!)
  const eligibleRes = await eligibleReviewersHandler(
    makeReq('http://localhost:3000/api/proposals/prop-5/assign-reviewers', 'GET', undefined, kapusLogin.token),
    { params: Promise.resolve({ id: 'prop-5' }) }
  );
  const eligibleJson = await eligibleRes.json();
  const eligibleIds: string[] = (eligibleJson.data || []).map((r: any) => r.id);
  assert(
    eligibleRes.status === 200 &&
      eligibleIds.includes('u-rev-kripto-1') &&
      !eligibleIds.includes('u-rev-tb-1') &&
      !eligibleIds.includes('u-dosen-1') &&
      !eligibleIds.includes('u-rev-2'),
    'P08: Filter server 3 syarat HANYA menampilkan Reviewer AKTIF + Keilmuan Cocok + Bebas COI',
    `eligible=[${eligibleIds.join(', ')}]`
  );

  // Percobaan paksa assign Reviewer berstatus TUGAS_BELAJAR via POST langsung -> wajib 403
  const assignTbRes = await assignReviewersHandler(
    makeReq(
      'http://localhost:3000/api/proposals/prop-5/assign-reviewers',
      'POST',
      { assignments: [{ reviewer_id: 'u-rev-tb-1', reviewer_slot: 1 }] },
      kapusLogin.token
    ),
    { params: Promise.resolve({ id: 'prop-5' }) }
  );
  assert(
    assignTbRes.status === 403,
    'P08: Penugasan langsung Reviewer berstatus TUGAS_BELAJAR diblokir 403 Forbidden di server',
    `HTTP ${assignTbRes.status}`
  );

  // Percobaan assign Reviewer yang lolos 3 syarat (u-rev-kripto-1) -> wajib 200
  const assignValidRes = await assignReviewersHandler(
    makeReq(
      'http://localhost:3000/api/proposals/prop-5/assign-reviewers',
      'POST',
      { assignments: [{ reviewer_id: 'u-rev-kripto-1', reviewer_slot: 1 }] },
      kapusLogin.token
    ),
    { params: Promise.resolve({ id: 'prop-5' }) }
  );
  assert(
    assignValidRes.status === 200,
    'P08: Penugasan Reviewer lolos 3 syarat (Dr. Teguh Prakoso) diterima HTTP 200',
    `HTTP ${assignValidRes.status}`
  );

  // Sekretaris PPM memverifikasi Farhan & mencabut peran KAPRODI Dr. Ratna -> sesi aktif Dr. Ratna langsung putus!
  const sekLogin = await loginAs('198609182011012003');
  const listUsersRes = await adminUsersGetHandler(
    makeReq('http://localhost:3000/api/admin/users?verification_status=PENDING_VERIFICATION', 'GET', undefined, sekLogin.token)
  );
  const listUsersJson = await listUsersRes.json();
  assert(
    listUsersRes.status === 200 && listUsersJson.data.some((u: any) => u.id === 'u-pending-1'),
    'P08: Sekretaris PPM dapat melihat antrean akun PENDING_VERIFICATION'
  );

  const verifyFarhanRes = await adminUserPatchHandler(
    makeReq(
      'http://localhost:3000/api/admin/users/u-pending-1',
      'PATCH',
      { verification_status: 'VERIFIED' },
      sekLogin.token
    ),
    { params: Promise.resolve({ id: 'u-pending-1' }) }
  );
  const farhanAfterVerify = await loginAs('198901012015011099');
  assert(
    verifyFarhanRes.status === 200 && farhanAfterVerify.status === 200,
    'P08: Setelah diverifikasi VERIFIED oleh Sekretaris PPM, akun baru dapat langsung login'
  );

  // Pergantian KAPRODI: Dr. Ratna sedang login aktif -> Sekretaris PPM cabut peran KAPRODI -> sesi Dr. Ratna langsung invalid (401)!
  const ratnaLogin = await loginAs('198304212009122001');
  const revokeKaprodiRes = await adminUserPatchHandler(
    makeReq(
      'http://localhost:3000/api/admin/users/u-kaprodi-rks',
      'PATCH',
      { roles: ['PENGUSUL', 'REVIEWER'] },
      sekLogin.token
    ),
    { params: Promise.resolve({ id: 'u-kaprodi-rks' }) }
  );
  const revokeJson = await revokeKaprodiRes.json();
  const ratnaMeAfterRevoke = await meHandler(
    makeReq('http://localhost:3000/api/auth/me', 'GET', undefined, ratnaLogin.token)
  );
  assert(
    revokeKaprodiRes.status === 200 &&
      revokeJson.sessions_invalidated >= 1 &&
      ratnaMeAfterRevoke.status === 401,
    'P08: Pencabutan peran KAPRODI langsung memutus sesi aktif pengguna terkait (HTTP 401)',
    `invalidated=${revokeJson.sessions_invalidated}, /me after=${ratnaMeAfterRevoke.status}`
  );

  // Pastikan Zod .strict() menolak Mass Assignment pada endpoint admin
  const massAssignRes = await adminUserPatchHandler(
    makeReq(
      'http://localhost:3000/api/admin/users/u-pending-1',
      'PATCH',
      { verification_status: 'VERIFIED', password_hash: 'hacked' },
      sekLogin.token
    ),
    { params: Promise.resolve({ id: 'u-pending-1' }) }
  );
  assert(
    massAssignRes.status === 400,
    'OWASP ASVS: PATCH /api/admin/users/[id] menolak Mass Assignment (password_hash) dengan HTTP 400'
  );

  console.log(`\n========================================`);
  console.log(`Hasil Verifikasi Evidence Log K1: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
