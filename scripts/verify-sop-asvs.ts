/**
 * ============================================================================
 * SUITE VERIFIKASI OTOMATIS: OWASP ASVS LEVEL 1 (V1, V2, V3, V5)
 * & ALUR LENGKAP 6 FASE SOP 28/PS/09/2026 POLTEK SSN
 * ============================================================================
 */

import fs from 'fs';
import { NextRequest } from 'next/server';
import { Role } from '@prisma/client';
import { prisma } from '../src/lib/db/prisma';
import { sanitizeLogInput } from '../src/lib/security/audit';
import { hashSessionToken } from '../src/lib/auth/session';
import { validatePdfFile, FileValidationError } from '../src/lib/security/storage';
import { resetRateLimit } from '../src/lib/auth/rate-limit';

import { POST as registerHandler } from '../src/app/api/auth/register/route';
import { POST as loginHandler } from '../src/app/api/auth/login/route';
import { POST as logoutHandler } from '../src/app/api/auth/logout/route';
import { GET as meHandler } from '../src/app/api/auth/me/route';
import { POST as switchRoleHandler } from '../src/app/api/auth/switch-role/route';
import {
  GET as proposalsGetHandler,
  POST as proposalsPostHandler,
} from '../src/app/api/proposals/route';
import {
  GET as proposalDetailGetHandler,
  PATCH as proposalDetailPatchHandler,
} from '../src/app/api/proposals/[id]/route';
import { POST as validateRipHandler } from '../src/app/api/proposals/[id]/validate-rip/route';
import { POST as verifyCompletenessHandler } from '../src/app/api/proposals/[id]/verify-completeness/route';
import { POST as checkPokHandler } from '../src/app/api/proposals/[id]/check-pok/route';
import { POST as assignReviewersHandler } from '../src/app/api/proposals/[id]/assign-reviewers/route';
import { POST as submitReviewHandler } from '../src/app/api/reviews/[proposalId]/route';
import { POST as coordinateReviewHandler } from '../src/app/api/proposals/[id]/coordinate-review/route';
import { POST as notaDinasHandler } from '../src/app/api/proposals/[id]/nota-dinas/route';
import { POST as disposisiHandler } from '../src/app/api/proposals/[id]/disposisi/route';
import { POST as adminDocumentHandler } from '../src/app/api/proposals/[id]/admin-document/route';
import {
  POST as uploadReportHandler,
  PATCH as archiveReportHandler,
} from '../src/app/api/proposals/[id]/report/route';

const DEMO_PASSWORD = 'PoltekSSN#Ppm2026!';
const MINIMAL_VALID_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF'
);

interface ScenarioResult {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

const results: ScenarioResult[] = [];
const createdSessionCookies: string[] = [];
const createdProposalIds: string[] = [];
const createdUploadedFiles: string[] = [];

function recordResult(id: string, title: string, passed: boolean, detail: string) {
  results.push({ id, title, passed, detail });
  const badge = passed ? 'PASS' : 'FAIL';
  console.log(`[${badge}] [${id}] ${title} -> ${detail}`);
}

function makeJsonReq(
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
  if (token) {
    headers.set('Cookie', `session_token=${token}`);
  }
  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function makeFormReq(
  url: string,
  method: string,
  formData: FormData,
  token?: string
): NextRequest {
  const headers = new Headers();
  if (token) {
    headers.set('Cookie', `session_token=${token}`);
  }
  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: formData,
  });
}

async function loginAs(
  identifier: string,
  ip = '127.0.0.10'
): Promise<{ status: number; token: string; body: Record<string, unknown> }> {
  const res = await loginHandler(
    makeJsonReq(
      'http://localhost:3000/api/auth/login',
      'POST',
      { identifier, password: DEMO_PASSWORD },
      undefined,
      { 'X-Forwarded-For': ip }
    )
  );
  const cookieHeader = res.headers.get('set-cookie') || '';
  const match = cookieHeader.match(/(?:__Secure-)?session_token=([^;]+)/);
  const token = match ? match[1] : '';
  if (token) createdSessionCookies.push(token);
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, token, body };
}

async function switchRole(
  session: { token: string },
  targetRole: Role
): Promise<number> {
  const res = await switchRoleHandler(
    makeJsonReq('http://localhost:3000/api/auth/switch-role', 'POST', { targetRole }, session.token)
  );
  const cookieHeader = res.headers.get('set-cookie') || '';
  const match = cookieHeader.match(/(?:__Secure-)?session_token=([^;]+)/);
  if (match && match[1]) {
    session.token = match[1];
    createdSessionCookies.push(match[1]);
  }
  return res.status;
}

function trackStoredFiles(fileUrls: Array<string | null | undefined>) {
  for (const url of fileUrls) {
    if (!url || !url.startsWith('storage://')) continue;
    const rel = url.replace('storage://', '').replace(/\//g, '\\');
    createdUploadedFiles.push(`${process.cwd()}\\.storage\\uploads\\${rel}`);
  }
}

async function main() {
  console.log('=========================================================================');
  console.log('  VERIFIKASI OTOMATIS OWASP ASVS LEVEL 1 & SOP 28/PS/09/2026 POLTEK SSN  ');
  console.log('=========================================================================\n');

  const testIp = '10.200.55.11';
  const bruteIp = '10.200.55.99';

  try {
    // -------------------------------------------------------------------------
    // 1. [ASVS-V2-01] MasterPegawai Validation & Anti-Mass Assignment Register
    // -------------------------------------------------------------------------
    const unregRes = await registerHandler(
      makeJsonReq('http://localhost:3000/api/auth/register', 'POST', {
        nip: '999999999999',
        email: 'tidak.terdaftar@poltekssn.ac.id',
        password: 'PasswordKuat#2026!',
      })
    );
    const massAssignRegRes = await registerHandler(
      makeJsonReq('http://localhost:3000/api/auth/register', 'POST', {
        nip: '199103052018021007',
        email: 'maya.kusuma@poltekssn.ac.id',
        password: 'PasswordKuat#2026!',
        role: 'DIREKTUR',
      })
    );
    recordResult(
      'ASVS-V2-01',
      'Registrasi terverifikasi MasterPegawai & Anti-Mass Assignment role',
      (unregRes.status === 400 || unregRes.status === 403) && massAssignRegRes.status === 400,
      `NIP non-master=${unregRes.status}, payload dengan role:"DIREKTUR"=${massAssignRegRes.status}`
    );

    // -------------------------------------------------------------------------
    // 2. [ASVS-V2-02] Generic Login Error & Rate Limit Protection
    // -------------------------------------------------------------------------
    const nonExistentLogin = await loginHandler(
      makeJsonReq(
        'http://localhost:3000/api/auth/login',
        'POST',
        { identifier: '000000000000000000', password: 'PasswordSalah#2026' },
        undefined,
        { 'X-Forwarded-For': testIp }
      )
    );
    const wrongPassLogin = await loginHandler(
      makeJsonReq(
        'http://localhost:3000/api/auth/login',
        'POST',
        { identifier: '198901012015011099', password: 'PasswordSalah#2026' },
        undefined,
        { 'X-Forwarded-For': testIp }
      )
    );
    const nonExistentBody = (await nonExistentLogin.json()) as { error?: string };
    const wrongPassBody = (await wrongPassLogin.json()) as { error?: string };

    const bruteTarget = '199911112222333344';
    resetRateLimit(bruteIp, bruteTarget);
    const bruteStatuses: number[] = [];
    for (let i = 1; i <= 6; i++) {
      const r = await loginHandler(
        makeJsonReq(
          'http://localhost:3000/api/auth/login',
          'POST',
          { identifier: bruteTarget, password: `SalahKe${i}#2026` },
          undefined,
          { 'X-Forwarded-For': bruteIp }
        )
      );
      bruteStatuses.push(r.status);
    }

    const uniformErrorOk =
      nonExistentLogin.status === 401 &&
      wrongPassLogin.status === 401 &&
      nonExistentBody.error === wrongPassBody.error;
    const rateLimitTriggered =
      bruteStatuses.slice(0, 5).every((s) => s === 401) && bruteStatuses[5] === 429;

    recordResult(
      'ASVS-V2-02',
      'Anti-Enumerasi pesan error login identik & Rate Limit brute-force',
      uniformErrorOk && rateLimitTriggered,
      `401 identik="${wrongPassBody.error}", attempts=[${bruteStatuses.join(',')}]`
    );

    // -------------------------------------------------------------------------
    // 3. [ASVS-V3-01] HttpOnly + SameSite=Lax Cookie, Regenerasi ID, & Logout
    // -------------------------------------------------------------------------
    const login1Res = await loginHandler(
      makeJsonReq('http://localhost:3000/api/auth/login', 'POST', {
        identifier: '198901012015011099',
        password: DEMO_PASSWORD,
      })
    );
    const cookie1Hdr = login1Res.headers.get('set-cookie') || '';
    const token1 = (cookie1Hdr.match(/(?:__Secure-)?session_token=([^;]+)/) || [])[1] || '';

    const login2Res = await loginHandler(
      makeJsonReq('http://localhost:3000/api/auth/login', 'POST', {
        identifier: '198901012015011099',
        password: DEMO_PASSWORD,
      })
    );
    const cookie2Hdr = login2Res.headers.get('set-cookie') || '';
    const token2 = (cookie2Hdr.match(/(?:__Secure-)?session_token=([^;]+)/) || [])[1] || '';

    if (token1) createdSessionCookies.push(token1);
    if (token2) createdSessionCookies.push(token2);

    const logoutRes = await logoutHandler(
      makeJsonReq('http://localhost:3000/api/auth/logout', 'POST', {}, token2)
    );
    const meAfterLogout = await meHandler(
      makeJsonReq('http://localhost:3000/api/auth/me', 'GET', undefined, token2)
    );

    const hasCookieFlags =
      cookie1Hdr.toLowerCase().includes('httponly') &&
      cookie1Hdr.toLowerCase().includes('samesite=lax');
    const regenerated = Boolean(token1) && Boolean(token2) && token1 !== token2;
    recordResult(
      'ASVS-V3-01',
      'Cookie sesi aman, regenerasi token, & invalidasi DB saat logout',
      hasCookieFlags && regenerated && logoutRes.status === 200 && meAfterLogout.status === 401,
      `flags=${hasCookieFlags}, regenerated=${regenerated}, /me_after_logout=${meAfterLogout.status}`
    );

    // -------------------------------------------------------------------------
    // 4. [ASVS-V3-02] RoleSwitcher Valid & Blokir Eskalasi Peran + AuditLog
    // -------------------------------------------------------------------------
    const rev1Session = await loginAs('198207102008122001'); // PEMOHON + REVIEWER
    const switchToRev = await switchRole(rev1Session, Role.REVIEWER);
    const switchBackPemohon = await switchRole(rev1Session, Role.PEMOHON);
    const switchToDirektur = await switchRole(rev1Session, Role.DIREKTUR);

    const rev1User = await prisma.user.findUnique({
      where: { nip: '198207102008122001' },
      select: { id: true },
    });
    const deniedLog = rev1User
      ? await prisma.auditLog.findFirst({
          where: {
            actorId: rev1User.id,
            action: { in: ['ROLE_SWITCH_FORBIDDEN', 'SWITCH_ROLE_DENIED', 'ACCESS_DENIED_RBAC'] },
          },
          orderBy: { createdAt: 'desc' },
        })
      : null;

    recordResult(
      'ASVS-V3-02',
      'RoleSwitcher sah (PEMOHON <-> REVIEWER) & tolak 403 + AuditLog (DIREKTUR)',
      switchToRev === 200 && switchBackPemohon === 200 && switchToDirektur === 403 && Boolean(deniedLog),
      `toRev=${switchToRev}, toPemohon=${switchBackPemohon}, toDirektur=${switchToDirektur}, audit=${deniedLog?.action}`
    );

    // -------------------------------------------------------------------------
    // Setup actors for SOP & RBAC/IDOR/COI checks
    // -------------------------------------------------------------------------
    const pemohonASession = await loginAs('198901012015011099'); // PEMOHON A
    const pemohonBSession = await loginAs('199004122017031005'); // PEMOHON B (Rekayasa Kriptografi)
    const kaprodiRkSession = await loginAs('198503152010121001'); // KAPRODI RK
    await switchRole(kaprodiRkSession, Role.KAPRODI);
    const kaprodiRksSession = await loginAs('198304212009122001'); // KAPRODI RKS
    await switchRole(kaprodiRksSession, Role.KAPRODI);
    const stafDataSession = await loginAs('199305102016031004');
    const sekretarisSession = await loginAs('198609182011012003');
    await switchRole(sekretarisSession, Role.SEKRETARIS_PPM);
    const kapusSession = await loginAs('197801012003121002');
    const adminUmumSession = await loginAs('199208142015031003');
    const direkturSession = await loginAs('197205201998031001');

    const rev2Session = await loginAs('198811252014021002');
    const rev3Session = await loginAs('198109222006041003');

    const rev1Id = rev1User!.id;
    const rev2User = await prisma.user.findUniqueOrThrow({ where: { nip: '198811252014021002' }, select: { id: true } });
    const rev3User = await prisma.user.findUniqueOrThrow({ where: { nip: '198109222006041003' }, select: { id: true } });
    const pemohonBUser = await prisma.user.findUniqueOrThrow({ where: { nip: '199004122017031005' }, select: { id: true } });
    const pemohonAUser = await prisma.user.findUniqueOrThrow({ where: { nip: '198901012015011099' }, select: { id: true } });
    const kaprodiRkUser = await prisma.user.findUniqueOrThrow({ where: { nip: '198503152010121001' }, select: { id: true } });

    // Buat 1 proposal penuh oleh PEMOHON B (Rekayasa Kriptografi) untuk diuji IDOR, Cross-Prodi, CoI, & Alur 6 Fase
    const createForm = new FormData();
    createForm.append('judul', 'Audit Keamanan Protokol Kriptografi Kuantum Poltek SSN 2026');
    createForm.append('jenisKegiatan', 'PENELITIAN');
    createForm.append('skema', 'Penelitian Dasar');
    createForm.append('kelompokKeilmuan', 'Kriptografi Terapan');
    createForm.append('izinPrinsipAtasan', 'true');
    createForm.append('izinPrinsipNomor', 'IP/099/RK/2026');
    createForm.append('isDraft', 'false');
    createForm.append(
      'anggota',
      JSON.stringify([{ userId: pemohonAUser.id, peranTim: 'Anggota Peneliti' }])
    );
    createForm.append('file', new Blob([MINIMAL_VALID_PDF], { type: 'application/pdf' }), 'proposal-uji-sop.pdf');

    const createPropRes = await proposalsPostHandler(
      makeFormReq('http://localhost:3000/api/proposals', 'POST', createForm, pemohonBSession.token)
    );
    const createPropJson = (await createPropRes.json()) as {
      success?: boolean;
      data?: { id: string; fileUrl?: string };
      error?: string;
    };
    const testPropId = createPropJson.data?.id || '';
    if (testPropId) {
      createdProposalIds.push(testPropId);
      const createdDbProp = await prisma.proposal.findUnique({
        where: { id: testPropId },
        select: { fileUrl: true, sanitizedFileUrl: true },
      });
      trackStoredFiles([createdDbProp?.fileUrl, createdDbProp?.sanitizedFileUrl]);
    }

    // Buat 1 proposal khusus PEMOHON B tanpa PEMOHON A sebagai anggota untuk uji Anti-IDOR
    const isolatedForm = new FormData();
    isolatedForm.append('judul', 'Proposal Terisolasi Pemohon B Anti-IDOR');
    isolatedForm.append('jenisKegiatan', 'PENELITIAN');
    isolatedForm.append('izinPrinsipAtasan', 'true');
    isolatedForm.append('isDraft', 'true');
    isolatedForm.append('file', new Blob([MINIMAL_VALID_PDF], { type: 'application/pdf' }), 'isolated.pdf');
    const isoRes = await proposalsPostHandler(
      makeFormReq('http://localhost:3000/api/proposals', 'POST', isolatedForm, pemohonBSession.token)
    );
    const isoJson = (await isoRes.json()) as { data?: { id: string } };
    const isoPropId = isoJson.data?.id || '';
    if (isoPropId) {
      createdProposalIds.push(isoPropId);
      const isoDb = await prisma.proposal.findUnique({
        where: { id: isoPropId },
        select: { fileUrl: true, sanitizedFileUrl: true },
      });
      trackStoredFiles([isoDb?.fileUrl, isoDb?.sanitizedFileUrl]);
    }

    // -------------------------------------------------------------------------
    // 5. [ASVS-V1-01] Anti-IDOR PEMOHON A -> Proposal PEMOHON B
    // -------------------------------------------------------------------------
    const idorGet = await proposalDetailGetHandler(
      makeJsonReq(`http://localhost:3000/api/proposals/${isoPropId}`, 'GET', undefined, pemohonASession.token),
      { params: Promise.resolve({ id: isoPropId }) }
    );
    const idorPatch = await proposalDetailPatchHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${isoPropId}`,
        'PATCH',
        { judul: 'Dibajak Pemohon A' },
        pemohonASession.token
      ),
      { params: Promise.resolve({ id: isoPropId }) }
    );
    recordResult(
      'ASVS-V1-01',
      'Anti-IDOR: PEMOHON A ditolak (403/404) mengakses & mengubah proposal PEMOHON B',
      (idorGet.status === 403 || idorGet.status === 404) &&
        (idorPatch.status === 403 || idorPatch.status === 404),
      `GET=${idorGet.status}, PATCH=${idorPatch.status}`
    );

    // -------------------------------------------------------------------------
    // 6. [ASVS-V1-02] KAPRODI Prodi Y (RKS) ditolak melihat/menyetujui proposal Prodi X (RK)
    // -------------------------------------------------------------------------
    const rksGetRk = await proposalDetailGetHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}`,
        'GET',
        undefined,
        kaprodiRksSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const rksValidateRk = await validateRipHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/validate-rip`,
        'POST',
        {
          approved: true,
          kesesuaianRipRipkm: true,
          catatan: 'Coba validasi lintas prodi',
          password: DEMO_PASSWORD,
        },
        kaprodiRksSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    recordResult(
      'ASVS-V1-02',
      'Isolasi Prodi KAPRODI: Prodi RKS ditolak mengakses/memvalidasi proposal RK',
      (rksGetRk.status === 403 || rksGetRk.status === 404) &&
        (rksValidateRk.status === 403 || rksValidateRk.status === 404),
      `GET=${rksGetRk.status}, validate-rip=${rksValidateRk.status}`
    );

    // -------------------------------------------------------------------------
    // 7. [ASVS-V1-05 (Partial early)] State-Machine Lompat Tahap & Cross-Role 403/409
    // -------------------------------------------------------------------------
    const skipStageRes = await disposisiHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${isoPropId}/disposisi`,
        'POST',
        { decision: 'SETUJUI_DISPOSISI', catatan: 'Lompat dari DRAFT', password: DEMO_PASSWORD },
        direkturSession.token
      ),
      { params: Promise.resolve({ id: isoPropId }) }
    );
    const crossRoleStafToDirektur = await disposisiHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/disposisi`,
        'POST',
        { decision: 'SETUJUI_DISPOSISI', catatan: 'Staf mencoba disposisi', password: DEMO_PASSWORD },
        stafDataSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const crossRoleAdminToDirektur = await disposisiHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/disposisi`,
        'POST',
        { decision: 'SETUJUI_DISPOSISI', catatan: 'Admin mencoba disposisi', password: DEMO_PASSWORD },
        adminUmumSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    recordResult(
      'ASVS-V1-05',
      'Penegakan State Machine (403/404/409) & Blokir Panggilan Lintas Peran (403)',
      (skipStageRes.status === 403 || skipStageRes.status === 404 || skipStageRes.status === 409) &&
        crossRoleStafToDirektur.status === 403 &&
        crossRoleAdminToDirektur.status === 403,
      `skipStage=${skipStageRes.status}, staf->dir=${crossRoleStafToDirektur.status}, admin->dir=${crossRoleAdminToDirektur.status}`
    );

    // -------------------------------------------------------------------------
    // 8. [ASVS-V5-01] Validasi Input Zod, Sanitasi Log Control Chars, & Upload Guard
    // -------------------------------------------------------------------------
    const extraFieldZodRes = await validateRipHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/validate-rip`,
        'POST',
        {
          approved: true,
          kesesuaianRipRipkm: true,
          catatan: 'Validasi normal',
          password: DEMO_PASSWORD,
          status: 'DIARSIPKAN', // Extra unknown field
        },
        kaprodiRkSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const sanitizedCtrl = sanitizeLogInput('198503152010121001\r\nFAKE_LOG\tADMIN');
    const noCtrlChars = !/[\r\n\t]/.test(sanitizedCtrl);

    let fakeMagicRejected = false;
    try {
      validatePdfFile(Buffer.from('MZ\x90\x00\x03\x00'), 'fake.pdf', 'application/pdf');
    } catch (err) {
      fakeMagicRejected =
        err instanceof FileValidationError && (err.statusCode === 400 || err.statusCode === 415);
    }

    let traversalRejected = false;
    try {
      validatePdfFile(MINIMAL_VALID_PDF, '../../etc/passwd.pdf', 'application/pdf');
    } catch (err) {
      traversalRejected =
        err instanceof FileValidationError && (err.statusCode === 400 || err.statusCode === 415);
    }

    const badUploadForm = new FormData();
    badUploadForm.append('judul', 'Upload Non-PDF Malicious');
    badUploadForm.append('jenisKegiatan', 'PENELITIAN');
    badUploadForm.append('izinPrinsipAtasan', 'true');
    badUploadForm.append('file', new Blob([Buffer.from('MZ\x90\x00')], { type: 'application/pdf' }), '../../evil.pdf');
    const badUploadRes = await proposalsPostHandler(
      makeFormReq('http://localhost:3000/api/proposals', 'POST', badUploadForm, pemohonBSession.token)
    );

    recordResult(
      'ASVS-V5-01',
      'Zod .strict() (400), Sanitasi Control Chars Log, & Guard Upload PDF/Traversal',
      extraFieldZodRes.status === 400 &&
        noCtrlChars &&
        fakeMagicRejected &&
        traversalRejected &&
        (badUploadRes.status === 400 || badUploadRes.status === 415),
      `zodExtra=${extraFieldZodRes.status}, logClean=${noCtrlChars}, fakeMagic=${fakeMagicRejected}, traversal=${traversalRejected}, apiUpload=${badUploadRes.status}`
    );

    // -------------------------------------------------------------------------
    // 9. [SOP-01] + [ASVS-V1-03] + [ASVS-V1-04] Alur Lengkap 6 Fase SOP 28/PS/09/2026
    // -------------------------------------------------------------------------
    // Uji self-approve multi-peran dulu (Kaprodi RK mengajukan proposal milik sendiri -> tolak 403 saat validasi RIP sendiri)
    const selfPropForm = new FormData();
    selfPropForm.append('judul', 'Proposal Milik Kaprodi RK Uji Anti-Self-Approve');
    selfPropForm.append('jenisKegiatan', 'PENELITIAN');
    selfPropForm.append('izinPrinsipAtasan', 'true');
    selfPropForm.append('isDraft', 'false');
    selfPropForm.append('file', new Blob([MINIMAL_VALID_PDF], { type: 'application/pdf' }), 'self.pdf');
    await switchRole(kaprodiRkSession, Role.PEMOHON);
    const selfPropRes = await proposalsPostHandler(
      makeFormReq('http://localhost:3000/api/proposals', 'POST', selfPropForm, kaprodiRkSession.token)
    );
    const selfPropJson = (await selfPropRes.json()) as { data?: { id: string } };
    const selfPropId = selfPropJson.data?.id || '';
    if (selfPropId) {
      createdProposalIds.push(selfPropId);
      const spDb = await prisma.proposal.findUnique({
        where: { id: selfPropId },
        select: { fileUrl: true, sanitizedFileUrl: true },
      });
      trackStoredFiles([spDb?.fileUrl, spDb?.sanitizedFileUrl]);
    }
    await switchRole(kaprodiRkSession, Role.KAPRODI);
    const selfApproveRes = await validateRipHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${selfPropId}/validate-rip`,
        'POST',
        {
          approved: true,
          kesesuaianRipRipkm: true,
          catatan: 'Self approve attempt',
          password: DEMO_PASSWORD,
        },
        kaprodiRkSession.token
      ),
      { params: Promise.resolve({ id: selfPropId }) }
    );

    // Fase 1 -> Kaprodi validasi RIP/RIPKM (proposal milik PEMOHON B)
    const f1Kaprodi = await validateRipHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/validate-rip`,
        'POST',
        {
          approved: true,
          kesesuaianRipRipkm: true,
          catatan: 'Sesuai RIP Poltek SSN 2026',
          password: DEMO_PASSWORD,
        },
        kaprodiRkSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // Fase 1 -> Staf Data PPM verifikasi kelengkapan & penomoran
    const f1Staf = await verifyCompletenessHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/verify-completeness`,
        'POST',
        { complete: true, catatan: 'Berkas lengkap sesuai ketentuan' },
        stafDataSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // Fase 2 -> Sekretaris PPM cek ketersediaan anggaran POK
    const f2SekPok = await checkPokHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/check-pok`,
        'POST',
        { available: true, paguAnggaran: 25000000, catatan: 'Dana POK tersedia' },
        sekretarisSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // [ASVS-V1-03] Uji CoI Guard & != 3 Pereviu pada KAPUS_PPM
    const assignNot3 = await assignReviewersHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/assign-reviewers`,
        'POST',
        {
          assignments: [
            { reviewerId: rev1Id, reviewerSlot: 1 },
            { reviewerId: rev2User.id, reviewerSlot: 2 },
          ],
        },
        kapusSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const assignCoiPemohon = await assignReviewersHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/assign-reviewers`,
        'POST',
        {
          assignments: [
            { reviewerId: pemohonBUser.id, reviewerSlot: 1 }, // Pemohon sendiri
            { reviewerId: rev1Id, reviewerSlot: 2 },
            { reviewerId: rev2User.id, reviewerSlot: 3 },
          ],
        },
        kapusSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const assignCoiMember = await assignReviewersHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/assign-reviewers`,
        'POST',
        {
          assignments: [
            { reviewerId: pemohonAUser.id, reviewerSlot: 1 }, // Anggota tim
            { reviewerId: rev1Id, reviewerSlot: 2 },
            { reviewerId: rev2User.id, reviewerSlot: 3 },
          ],
        },
        kapusSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    recordResult(
      'ASVS-V1-03',
      'CoI Guard (!=3 pereviu -> 400, pemohon/anggota -> 403, anti-self-approve -> 403)',
      assignNot3.status === 400 &&
        assignCoiPemohon.status === 403 &&
        assignCoiMember.status === 403 &&
        selfApproveRes.status === 403 &&
        kaprodiRkUser.id !== pemohonBUser.id,
      `not3=${assignNot3.status}, coiPemohon=${assignCoiPemohon.status}, coiMember=${assignCoiMember.status}, selfApprove=${selfApproveRes.status}`
    );

    // Fase 2 -> Kapus PPM tunjuk tepat 3 Pereviu Internal bebas CoI
    const f2Assign = await assignReviewersHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/assign-reviewers`,
        'POST',
        {
          assignments: [
            { reviewerId: rev1Id, reviewerSlot: 1 },
            { reviewerId: rev2User.id, reviewerSlot: 2 },
            { reviewerId: rev3User.id, reviewerSlot: 3 },
          ],
          skPenunjukan: 'SK-REV/TEST/2026',
        },
        kapusSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // Fase 3 -> Switch ke REVIEWER untuk 3 pereviu & kirim penilaian
    await switchRole(rev1Session, Role.REVIEWER);
    await switchRole(rev2Session, Role.REVIEWER);
    await switchRole(rev3Session, Role.REVIEWER);

    const rev1Submit = await submitReviewHandler(
      makeJsonReq(
        `http://localhost:3000/api/reviews/${testPropId}`,
        'POST',
        {
          skorSubstansi: 88,
          skorMetodologi: 85,
          skorLuaran: 86,
          rekomendasiHasil: 'DITERIMA',
          catatanPenilaian: 'Penilaian Rahasia Pereviu 1',
          isLocked: true,
          password: DEMO_PASSWORD,
        },
        rev1Session.token
      ),
      { params: Promise.resolve({ proposalId: testPropId }) }
    );
    const rev2Submit = await submitReviewHandler(
      makeJsonReq(
        `http://localhost:3000/api/reviews/${testPropId}`,
        'POST',
        {
          skorSubstansi: 84,
          skorMetodologi: 82,
          skorLuaran: 85,
          rekomendasiHasil: 'DITERIMA',
          catatanPenilaian: 'Penilaian Rahasia Pereviu 2',
          isLocked: true,
          password: DEMO_PASSWORD,
        },
        rev2Session.token
      ),
      { params: Promise.resolve({ proposalId: testPropId }) }
    );

    // [ASVS-V1-04] Sebelum selesai, pastikan Reviewer 1 tidak bisa melihat skor/catatan Reviewer 2 & daftar Reviewer terisolasi
    const rev1ListRes = await proposalsGetHandler(
      makeJsonReq('http://localhost:3000/api/proposals', 'GET', undefined, rev1Session.token)
    );
    const rev1ListJson = (await rev1ListRes.json()) as {
      data?: Array<{
        id: string;
        pemohon?: { namaLengkap?: string };
        reviews?: Array<{ reviewerSlot: number; catatanPenilaian?: string | null }>;
      }>;
    };
    const rev1ViewOfTest = (rev1ListJson.data || []).find((p) => p.id === testPropId);
    const rev1DoesNotSeeIso = !(rev1ListJson.data || []).some((p) => p.id === isoPropId);
    const blindNameOk = rev1ViewOfTest?.pemohon?.namaLengkap === '[PENELAAHAN ANONIM]';
    const isolatedReviewsOk =
      rev1ViewOfTest?.reviews?.length === 1 &&
      rev1ViewOfTest.reviews[0]?.reviewerSlot === 1 &&
      !JSON.stringify(rev1ViewOfTest).includes('Penilaian Rahasia Pereviu 2');

    recordResult(
      'ASVS-V1-04',
      'Isolasi Ruang Kerja & Blind Review REVIEWER (tanpa bocoran 2 pereviu lain)',
      rev1DoesNotSeeIso && blindNameOk && isolatedReviewsOk,
      `nonAssignedHidden=${rev1DoesNotSeeIso}, anonim=${blindNameOk}, isolatedReviews=${isolatedReviewsOk}`
    );

    // Reviewer 3 mengunci penilaian -> transisi ke MENUNGGU_KOORDINASI_HASIL_REVIU
    const rev3Submit = await submitReviewHandler(
      makeJsonReq(
        `http://localhost:3000/api/reviews/${testPropId}`,
        'POST',
        {
          skorSubstansi: 90,
          skorMetodologi: 87,
          skorLuaran: 88,
          rekomendasiHasil: 'DITERIMA',
          catatanPenilaian: 'Penilaian Rahasia Pereviu 3',
          isLocked: true,
          password: DEMO_PASSWORD,
        },
        rev3Session.token
      ),
      { params: Promise.resolve({ proposalId: testPropId }) }
    );

    // Fase 3 -> Sekretaris PPM koordinasi hasil 3 pereviu -> MENUNGGU_DRAF_NOTA_DINAS
    const f3Coord = await coordinateReviewHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/coordinate-review`,
        'POST',
        { decision: 'TERUSKAN_NOTA_DINAS', catatan: 'Seluruh 3 pereviu menyetujui' },
        sekretarisSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // Fase 4 -> Admin Umum susun Nota Dinas -> Kapus TTE -> Admin Umum teruskan ke Direktur -> Direktur disposisi
    const f4DraftNd = await notaDinasHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/nota-dinas`,
        'POST',
        { action: 'SUBMIT_DRAFT', catatan: 'Draf Nota Dinas siap TTE' },
        adminUmumSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const f4TteNd = await notaDinasHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/nota-dinas`,
        'POST',
        { action: 'SIGN_TTE', catatan: 'TTE Kapus PPM', password: DEMO_PASSWORD },
        kapusSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const f4ForwardNd = await notaDinasHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/nota-dinas`,
        'POST',
        { action: 'FORWARD_DIREKTUR', catatan: 'Disampaikan ke Direktur' },
        adminUmumSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const f4Disposisi = await disposisiHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/disposisi`,
        'POST',
        {
          decision: 'SETUJUI_DISPOSISI',
          catatan: 'Disetujui Direktur untuk diterbitkan Surat Perintah',
          password: DEMO_PASSWORD,
        },
        direkturSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // Fase 5 -> Admin Umum susun draf Surat Perintah -> Kapus periksa -> Direktur sahkan
    const f5DraftDoc = await adminDocumentHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/admin-document`,
        'POST',
        { action: 'SUBMIT_DRAFT', catatan: 'Draf Surat Perintah Penelitian' },
        adminUmumSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const f5ApproveDoc = await adminDocumentHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/admin-document`,
        'POST',
        { action: 'APPROVE_DRAFT', catatan: 'Disetujui Kapus PPM', password: DEMO_PASSWORD },
        kapusSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const f5SignDoc = await adminDocumentHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/admin-document`,
        'POST',
        {
          action: 'SIGN_ADMIN_DOC',
          catatan: 'Surat Perintah disahkan Direktur',
          password: DEMO_PASSWORD,
        },
        direkturSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    // Fase 6 -> Pemohon unggah laporan akhir PDF -> Staf Data PPM arsipkan
    const reportForm = new FormData();
    reportForm.append('file', new Blob([MINIMAL_VALID_PDF], { type: 'application/pdf' }), 'laporan-akhir.pdf');
    const f6UploadReport = await uploadReportHandler(
      makeFormReq(`http://localhost:3000/api/proposals/${testPropId}/report`, 'POST', reportForm, pemohonBSession.token),
      { params: Promise.resolve({ id: testPropId }) }
    );
    const afterUploadDb = await prisma.proposal.findUnique({
      where: { id: testPropId },
      select: { laporanAkhirUrl: true },
    });
    trackStoredFiles([afterUploadDb?.laporanAkhirUrl]);

    const f6Archive = await archiveReportHandler(
      makeJsonReq(
        `http://localhost:3000/api/proposals/${testPropId}/report`,
        'PATCH',
        { approved: true, catatan: 'Laporan akhir lengkap dan diarsipkan' },
        stafDataSession.token
      ),
      { params: Promise.resolve({ id: testPropId }) }
    );

    const finalProp = await prisma.proposal.findUnique({
      where: { id: testPropId },
      select: { status: true, jenisDokumenAdministrasi: true, diarsipkanAt: true },
    });

    const stepStatuses = [
      createPropRes.status,
      f1Kaprodi.status,
      f1Staf.status,
      f2SekPok.status,
      f2Assign.status,
      rev1Submit.status,
      rev2Submit.status,
      rev3Submit.status,
      f3Coord.status,
      f4DraftNd.status,
      f4TteNd.status,
      f4ForwardNd.status,
      f4Disposisi.status,
      f5DraftDoc.status,
      f5ApproveDoc.status,
      f5SignDoc.status,
      f6UploadReport.status,
      f6Archive.status,
    ];
    const allStepsOk =
      stepStatuses.every((s) => s === 200 || s === 201) &&
      finalProp?.status === 'DIARSIPKAN' &&
      finalProp?.jenisDokumenAdministrasi === 'SURAT_PERINTAH' &&
      Boolean(finalProp?.diarsipkanAt);

    recordResult(
      'SOP-01',
      'Alur lengkap 6 fase SOP 28/PS/09/2026 (Pengajuan -> Sprin -> Arsip)',
      allStepsOk,
      `finalStatus=${finalProp?.status}, doc=${finalProp?.jenisDokumenAdministrasi}, steps=[${stepStatuses.join(',')}]`
    );

    // -------------------------------------------------------------------------
    // 10. [SOP-02] Verifikasi 4 Pencatatan SOP & Aksi Kritis pada AuditLog
    // -------------------------------------------------------------------------
    const auditLogs = await prisma.auditLog.findMany({
      where: { targetId: testPropId },
      select: { action: true, actorId: true, activeRole: true },
    });
    const requiredSopLogs: Array<{ action: string; role: Role }> = [
      { action: 'SOP_PENCATATAN_PROPOSAL', role: Role.PEMOHON },
      { action: 'SOP_PENCATATAN_PROPOSAL', role: Role.STAF_DATA_PPM },
      { action: 'SOP_PENCATATAN_HASIL_REVIU', role: Role.REVIEWER },
      { action: 'SOP_PENCATATAN_HASIL_REVIU', role: Role.SEKRETARIS_PPM },
      { action: 'SOP_PENCATATAN_DOKUMEN_ADMINISTRASI', role: Role.KAPUS_PPM },
      { action: 'SOP_PENCATATAN_DOKUMEN_ADMINISTRASI', role: Role.DIREKTUR },
      { action: 'SOP_PENCATATAN_LAPORAN', role: Role.STAF_DATA_PPM },
    ];
    const allAuditPresent = requiredSopLogs.every((req) =>
      auditLogs.some(
        (log) =>
          log.action === req.action &&
          log.activeRole === req.role &&
          Boolean(log.actorId)
      )
    );
    recordResult(
      'SOP-02',
      'Kelengkapan 4 Pencatatan SOP & actorId/activeRole pada AuditLog',
      allAuditPresent,
      `recorded=${auditLogs.length} audit events untuk proposal uji`
    );
  } finally {
    // Bersihkan seluruh artefak uji dari DB & storage lokal agar data produksi/seed tetap higienis
    if (createdProposalIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { targetId: { in: createdProposalIds } },
      }).catch(() => {});
      await prisma.proposal.deleteMany({
        where: { id: { in: createdProposalIds } },
      }).catch(() => {});
    }
    if (createdSessionCookies.length > 0) {
      const tokenHashes = createdSessionCookies.map((t) => hashSessionToken(t));
      await prisma.session.deleteMany({
        where: { tokenHash: { in: tokenHashes } },
      }).catch(() => {});
    }
    await prisma.user.updateMany({
      where: { nip: '198901012015011099' },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    }).catch(() => {});
    await prisma.auditLog.deleteMany({
      where: { ipAddress: { in: [testIp, bruteIp] } },
    }).catch(() => {});
    resetRateLimit(testIp, '198901012015011099');
    resetRateLimit(bruteIp, '199911112222333344');
    for (const filePath of createdUploadedFiles) {
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch {
          // Abaikan jika sudah terhapus
        }
      }
    }
    await prisma.$disconnect();
  }

  console.log('\n=========================================================================');
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  console.log(`RINGKASAN: ${passedCount}/${results.length} SKENARIO LULUS (PASS), ${failedCount} GAGAL (FAIL)`);
  console.log('=========================================================================');

  if (failedCount > 0 || results.length < 12) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
