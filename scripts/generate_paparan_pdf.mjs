import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer';

const OUT_DIR = path.join(process.cwd(), 'docs', 'reports');
fs.mkdirSync(OUT_DIR, { recursive: true });
const OUT_PDF = path.join(OUT_DIR, 'Script_Paparan_OWASP_ASVS_L1_SIM-PKM.pdf');

// Helper untuk merender blok kode HTML dengan aman
function codeBlock(filePath, linesLabel, rawCode) {
  const esc = rawCode
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `
  <div class="code-card">
    <div class="code-header">
      <span class="code-file">${filePath}</span>
      <span class="code-lines">${linesLabel}</span>
    </div>
    <pre><code>${esc}</code></pre>
  </div>`;
}

// Cuplikan kode VERBATIM dari file aktual di workspace
const SNIPPET_SANITIZE = `// 1. Sanitasi Teks Murni (Anti-XSS pada Judul, Nama, Catatan, Parameter URL)
export function sanitizePlainText(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== 'string') return '';
  const withoutDangerous = stripDangerousBlocks(dirty); // Hapus <script>, <iframe>, <svg>, dll.
  return withoutDangerous
    .replace(/<[^>]*>/g, '')      // Hapus seluruh tag HTML yang tersisa
    .replace(/[<>]/g, '')         // Hapus sisa kurung siku < dan >
    .replace(/[\\r\\n\\t]/g, ' ')    // Cegah Log Injection (CRLF)
    .trim();
}

// 2. Validasi URL Aman (Kontrol 1.2.2 — Tolak javascript:, data:, vbscript:, & '..')
export function isSafeUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (/^(javascript|data|vbscript|file|about):/i.test(trimmed)) return false;
  if (trimmed.startsWith('/api/') || trimmed.startsWith('/uploads/')) {
    return !trimmed.includes('..'); // Blokir Path Traversal (CWE-22)
  }
  try { return new URL(trimmed).protocol === 'https:'; } catch { return false; }
}`;

const SNIPPET_REGISTER = `// Allowlist Input Registrasi Ketat (.strict() menolak field tambahan seperti role:"ADMIN")
const registerSchema = z.object({
  role_type: z.enum(['TARUNA', 'DOSEN_PENGUSUL', 'REVIEWER', 'KAPRODI']).optional(),
  nip_npm: z.string().trim().min(5).max(30),
  email: z.string().trim().email().max(100),
  no_hp: z.string().trim().regex(/^(08|\\+628)[0-9]{8,12}$/).optional().or(z.literal('')),
  password: z.string().min(8).max(128),
}).strict(); // <-- Kunci Anti-Mass Assignment (Kontrol 2.2.2)

// Di dalam handler POST /api/auth/register:
const parseResult = registerSchema.safeParse(rawBody);
if (!parseResult.success) return NextResponse.json({ error: ... }, { status: 400 });

// Verifikasi Identitas ke Master SDM / Siakad (Kontrol 2.3.1 & 2.3.2)
let verifiedMaster = findMasterEntity(nip_npm);
if (!verifiedMaster) return NextResponse.json({ error: 'NIP/NPM tidak terdaftar...' }, { status: 403 });

// Peran ditetapkan otomatis oleh SERVER dari Master SDM/Siakad, BUKAN dari input browser!
const provisionedRoles = verifiedMaster.allowed_roles.filter((r) => validRoleEnumSet.has(r));`;

const SNIPPET_AUTH_SCHEMAS = `// Daftar Putih 8 Peran Resmi (Kontrol 2.2.1 & 2.2.2)
export const ALLOWED_ROLES = [
  'PENGUSUL', 'KAPRODI', 'KA_PPM', 'REVIEWER',
  'DIREKTUR', 'ADMIN', 'STAF_PPM', 'SEKRETARIS_PPM',
] as const;

// Regex Identitas Resmi: hanya angka 3-20 digit (NIP/NPM) atau email dinas sah
export const IDENTIFIER_REGEX = /^(?:[0-9]{3,20}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})$/;

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(100).regex(IDENTIFIER_REGEX),
  password: z.string().min(8).max(128),
}).strict(); // Menolak injeksi field liar & karakter SQLi seperti ' OR '1'='1`;

const SNIPPET_LOGIN_RATELIMIT = `// 1. Cek Rate Limit Persisten (PostgreSQL audit_logs + In-Memory) SEBELUM validasi Zod
const preCheckLimit = await checkRateLimitPersistent(clientIp, rateLimitTarget);
if (preCheckLimit.isBlocked) {
  return NextResponse.json(
    { error: 'Terlalu banyak percobaan login gagal. Silakan coba lagi dalam 15 menit.',
      retryAfterSeconds: retrySec },
    { status: 429, headers: { 'Retry-After': String(retrySec), 'Cache-Control': 'no-store...' } }
  );
}

// 2. Kueri Prisma ORM Parameterized Query (Kontrol 1.2.4 — Anti-SQL Injection)
user = await prisma.user.findFirst({
  where: { OR: [{ nip_npm: inputIdentifier }, { email: { equals: inputIdentifier, mode: 'insensitive' } }] },
  include: { roles: true },
});

// 3. Verifikasi bcrypt & Pesan Error Seragam Anti-Enumerasi (V6)
const isPasswordValid = user && user.is_active ? await verifyPassword(password, user.password_hash) : false;
if (!user || !user.is_active || !isPasswordValid) {
  recordFailedAttempt(clientIp, sanitizedIdentifier);
  return NextResponse.json({ error: 'NIP/NPM atau kata sandi salah' }, { status: 401 });
}`;

const SNIPPET_SESSION = `// Nama & Atribut Cookie Sesi Aman (Kontrol 3.3.1 — Kompatibel HTTPS Prod & Localhost Dev)
export function getSessionCookieName(): string {
  return process.env.NODE_ENV === 'production' ? '__Secure-session_token' : 'session_token';
}
export function getSessionCookieOptions(maxAgeSeconds = 30 * 60) {
  return {
    httpOnly: true,                               // Tidak bisa dibaca JavaScript (document.cookie)
    secure: process.env.NODE_ENV === 'production',// Wajib jalur terenkripsi HTTPS di produksi
    sameSite: 'lax' as const,                     // Lapisan pertama anti-CSRF
    path: '/',
    maxAge: maxAgeSeconds,                        // Idle timeout 30 menit (1800 detik)
    ...(maxAgeSeconds <= 0 ? { expires: new Date(0) } : {}),
  };
}
// Token CSPRNG 256-bit (32 byte acak) & disimpan sebagai hash SHA-256 di tabel sessions
const token = crypto.randomBytes(32).toString('hex');
const token_hash = crypto.createHash('sha256').update(token).digest('hex');`;

const SNIPPET_PROXY_HSTS = `// next.config.ts — Header Keamanan Global (Kontrol 3.4.1, 3.2.1, V7)
{ source: "/:path*", headers: [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }, // prod
]}

// src/proxy.ts — Gerbang CORS Allowlist & Anti-CSRF (Kontrol 3.4.2 & 3.5.1-3.5.3)
if (origin && !isOriginAllowed) {
  return NextResponse.json({ error: 'Akses lintas origin (CORS/CSRF) tidak diizinkan' }, { status: 403 });
}
if (MUTATING_METHODS.has(request.method)) { // Hanya POST, PUT, PATCH, DELETE
  if (secFetchSite === 'cross-site') return NextResponse.json({ error: 'CSRF ditolak' }, { status: 403 });
  if (referer && !isRefererAllowed(referer, trustedOrigins))
    return NextResponse.json({ error: 'CSRF Referer ditolak' }, { status: 403 });
  if ((contentType && !isAllowedContentType) || (!contentType && contentLength > 0))
    return NextResponse.json({ error: 'Tipe konten tidak didukung' }, { status: 415 });
}`;

const SNIPPET_RBAC = `// src/lib/rbac/requireRole.ts — Prinsip Default Deny (401 / 403) di Setiap Endpoint
export async function requireRole(request, allowedRoles: Role[], actionContext?: string) {
  const tokenFromReq = extractSessionTokenFromRequest(request);
  const session = await getCurrentSession(tokenFromReq);
  if (!session) return { authorized: false, response: NextResponse.json({ error: '...' }, { status: 401 }) };

  const activeRole = session.active_role as Role;
  // Cek 1: Pastikan active_role benar-benar dimiliki user pada tabel user_roles
  const isRoleOwned = session.user.roles.some((r) => r.role === activeRole);
  if (!isRoleOwned) return { authorized: false, response: NextResponse.json(..., { status: 403 }) };

  // Cek 2: Pastikan active_role termasuk dalam daftar peran yang diizinkan endpoint ini
  if (!allowedRoles.includes(activeRole)) {
    await logAuditEvent({ action_type: 'ACCESS_DENIED_RBAC', status_code: 403, ... });
    return { authorized: false, response: NextResponse.json({ error: 'Akses ditolak...' }, { status: 403 }) };
  }
  return { authorized: true, session, user: session.user, activeRole, clientIp };
}`;

const SNIPPET_SCOPE_SWITCH = `// src/lib/rbac/scopeFilter.ts — Isolasi Baris Data Otomatis Sesuai Peran Aktif (Anti-IDOR)
switch (activeRole) {
  case Role.PENGUSUL:
    // Hanya proposal miliknya sebagai ketua ATAU anggota tim (contoh: Taruna -> 1 usulan)
    roleFilter = { OR: [{ ketua_id: userId }, { members: { some: { user_id: userId } } }] }; break;
  case Role.KAPRODI:
    // Hanya proposal milik program studinya sendiri (contoh: Dr. Budi RK -> 5 usulan RK)
    roleFilter = { prodi: userProdi }; break;
  case Role.REVIEWER:
    // Hanya proposal yang ditugaskan kepadanya di tabel proposal_reviews
    roleFilter = { reviews: { some: { reviewer_id: userId } } }; break;
  case Role.KA_PPM: case Role.DIREKTUR: case Role.ADMIN: case Role.STAF_PPM: case Role.SEKRETARIS_PPM:
    roleFilter = {}; break; // Akses institusional lintas prodi (6 usulan)
  default:
    roleFilter = { id: '___FORBIDDEN_SCOPE___' }; // Default Deny -> 0 hasil
}`;

const SNIPPET_STORAGE = `// src/lib/security/storage.ts — Validasi PDF Ketat (Kontrol 1.5.1 & V5 Level 1)
export function validatePdfFile(fileBuffer: Buffer | Uint8Array, fileName: string, mimeType?: string) {
  if (path.extname(fileName).toLowerCase() !== '.pdf')
    throw new FileValidationError('Hanya berkas PDF (.pdf) yang diizinkan.', 415); // Tolak XML/DOCX
  if (mimeType && mimeType.toLowerCase().split(';')[0].trim() !== 'application/pdf')
    throw new FileValidationError('Tipe media wajib application/pdf.', 415);
  if (fileBuffer.byteLength > 10 * 1024 * 1024)
    throw new FileValidationError('Ukuran berkas melebihi batas maksimal 10MB.', 400); // Kontrol 5.2.1

  // Cek 4 Byte Pertama Magic Bytes %PDF (0x25 0x50 0x44 0x46) — Kontrol 5.2.2 (L1)
  const b = Buffer.from(fileBuffer.slice(0, 4));
  if (!(b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46))
    throw new FileValidationError('Magic bytes berkas bukan PDF yang sah (%PDF).', 415);
}

// Ganti nama file mentah menjadi UUID v4 acak (Kontrol 5.3.2 — Anti Path Traversal)
const safeFileName = \`doc-\${crypto.randomUUID()}.pdf\`;

// src/app/api/proposals/[id]/document/route.ts — Header Unduhan Aman (Kontrol 5.3.1 & 3.2.1)
headers: {
  'Content-Type': 'application/pdf',
  'Content-Disposition': \`attachment; filename="\${safeDownloadName}"\`,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
}`;

const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<title>Panduan Lengkap &amp; Script Paparan OWASP ASVS Level 1 — SIM-PKM Poltek SSN</title>
<style>
  @page {
    size: A4;
    margin: 15mm 14mm 15mm 14mm;
  }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", "Calibri", Arial, sans-serif;
    color: #1E293B;
    font-size: 9pt;
    line-height: 1.48;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* Cover */
  .cover {
    background: linear-gradient(150deg, #0F172A 0%, #172554 55%, #0F766E 100%);
    color: #FFFFFF;
    border-radius: 12px;
    padding: 20px 24px 18px 24px;
    margin-bottom: 10px;
  }
  .cover-badge {
    display: inline-block;
    background: rgba(94, 234, 212, 0.16);
    border: 1px solid rgba(94, 234, 212, 0.45);
    color: #5EEAD4;
    font-size: 7.5pt;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    padding: 3px 9px;
    border-radius: 999px;
    margin-bottom: 8px;
  }
  .cover h1 {
    font-size: 16.5pt;
    line-height: 1.2;
    margin: 0 0 6px 0;
    color: #FFFFFF;
  }
  .cover .sub {
    font-size: 9pt;
    color: #CBD5E1;
    margin: 0 0 10px 0;
  }
  .cover-theme {
    background: rgba(15, 23, 42, 0.58);
    border-left: 4px solid #5EEAD4;
    border-radius: 7px;
    padding: 8px 11px;
    margin-bottom: 10px;
    font-size: 8.6pt;
    color: #E2E8F0;
  }
  .cover-theme strong { color: #5EEAD4; }
  .cover-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .cover-stat {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 8px;
    padding: 9px 11px;
  }
  .cover-stat .lbl {
    font-size: 7.2pt;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #94A3B8;
    display: block;
    margin-bottom: 2px;
  }
  .cover-stat .val {
    font-size: 10.5pt;
    font-weight: 700;
    color: #FFFFFF;
  }

  /* Typography */
  h2 {
    font-size: 12.6pt;
    color: #0F172A;
    margin: 14px 0 8px 0;
    padding-bottom: 5px;
    border-bottom: 2px solid #0F766E;
    page-break-after: avoid;
    break-after: avoid;
  }
  h2 .tag {
    display: inline-block;
    background: #0F172A;
    color: #5EEAD4;
    font-size: 7.8pt;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 5px;
    vertical-align: middle;
    margin-right: 6px;
  }
  h3 {
    font-size: 10.2pt;
    color: #0F766E;
    margin: 11px 0 5px 0;
    page-break-after: avoid;
    break-after: avoid;
  }
  p { margin: 0 0 6px 0; text-align: justify; }
  ul, ol { margin: 4px 0 8px 0; padding-left: 18px; }
  li { margin-bottom: 3.5px; }

  /* Inline Code */
  code {
    font-family: Consolas, "Courier New", monospace;
    font-size: 8pt;
    background: #F1F5F9;
    color: #0F172A;
    padding: 1px 4px;
    border-radius: 3px;
  }

  /* Concept Card */
  .concept-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin: 6px 0 10px 0;
  }
  .concept-card {
    border: 1px solid #CBD5E1;
    border-top: 3px solid #0284C7;
    border-radius: 7px;
    padding: 8px 10px;
    background: #FFFFFF;
    break-inside: avoid;
  }
  .concept-card.teal { border-top-color: #0F766E; }
  .concept-card.amber { border-top-color: #D97706; }
  .concept-card.indigo { border-top-color: #4F46E5; }
  .concept-card .c-code {
    display: inline-block;
    font-family: Consolas, monospace;
    font-size: 7.4pt;
    font-weight: 700;
    background: #E0F2FE;
    color: #0369A1;
    padding: 1px 5px;
    border-radius: 4px;
    margin-bottom: 3px;
  }
  .concept-card.teal .c-code { background: #CCFBF1; color: #0F766E; }
  .concept-card.amber .c-code { background: #FEF3C7; color: #B45309; }
  .concept-card.indigo .c-code { background: #E0E7FF; color: #3730A3; }
  .concept-card .c-title {
    font-size: 8.9pt;
    font-weight: 700;
    color: #0F172A;
    margin-bottom: 3px;
  }
  .concept-card .c-body {
    font-size: 8.1pt;
    color: #334155;
    margin: 0;
    text-align: left;
    line-height: 1.4;
  }

  /* Verbatim Code Block */
  .code-card {
    border: 1px solid #334155;
    border-radius: 8px;
    overflow: hidden;
    margin: 8px 0 8px 0;
    break-inside: avoid;
  }
  .code-header {
    background: #1E293B;
    color: #E2E8F0;
    padding: 5px 11px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: Consolas, monospace;
    font-size: 7.8pt;
  }
  .code-file { color: #5EEAD4; font-weight: 700; }
  .code-lines { color: #94A3B8; }
  .code-card pre {
    background: #0F172A;
    color: #F1F5F9;
    margin: 0;
    padding: 9px 11px;
    font-family: Consolas, "Courier New", monospace;
    font-size: 7.4pt;
    line-height: 1.42;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .code-card pre code {
    background: transparent;
    color: inherit;
    padding: 0;
    font-size: inherit;
  }

  /* Code Breakdown Box */
  .explain-box {
    background: #F8FAFC;
    border: 1px solid #CBD5E1;
    border-left: 4px solid #0284C7;
    border-radius: 7px;
    padding: 8px 12px;
    margin: 0 0 10px 0;
    break-inside: avoid;
  }
  .explain-title {
    font-size: 8pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: #0369A1;
    margin-bottom: 4px;
  }
  .explain-box ul { margin: 2px 0 0 0; }
  .explain-box li { font-size: 8.3pt; margin-bottom: 2.5px; }

  /* Script Box */
  .script-box {
    background: #F0FDF4;
    border: 1px solid #BBF7D0;
    border-left: 4px solid #16A34A;
    border-radius: 8px;
    padding: 10px 13px;
    margin: 8px 0 10px 0;
    break-inside: avoid;
  }
  .script-title {
    font-size: 8.2pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #15803D;
    margin-bottom: 5px;
  }
  .script-box .cue {
    display: inline-block;
    background: #DCFCE7;
    color: #166534;
    font-size: 7.6pt;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 4px;
    margin-right: 4px;
    font-style: normal;
  }
  .script-box p {
    font-size: 8.7pt;
    color: #1E293B;
    margin-bottom: 5px;
  }
  .script-box p.spoken {
    font-style: italic;
  }
  .script-box p:last-child { margin-bottom: 0; }

  /* Live Demo Box */
  .demo-box {
    background: #111827;
    color: #E5E7EB;
    border-radius: 8px;
    padding: 9px 12px;
    margin: 7px 0 10px 0;
    break-inside: avoid;
  }
  .demo-title {
    font-size: 7.8pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #FBBF24;
    margin-bottom: 5px;
  }
  .demo-box pre {
    font-family: Consolas, monospace;
    font-size: 7.5pt;
    line-height: 1.4;
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    color: #F3F4F6;
  }
  .demo-expect {
    margin-top: 6px;
    padding-top: 5px;
    border-top: 1px solid #374151;
    font-size: 8pt;
    color: #86EFAC;
  }

  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 10px 0;
    font-size: 8.2pt;
  }
  tr { break-inside: avoid; }
  thead th {
    background: #0F172A;
    color: #FFFFFF;
    padding: 5.5px 7px;
    text-align: left;
    border: 1px solid #1E293B;
  }
  tbody td {
    padding: 5px 7px;
    border: 1px solid #CBD5E1;
    vertical-align: top;
  }
  tbody tr:nth-child(even) { background: #F8FAFC; }

  /* Q&A */
  .qa-item {
    border: 1px solid #CBD5E1;
    border-left: 3px solid #0F766E;
    border-radius: 6px;
    padding: 6px 10px;
    margin-bottom: 6px;
    background: #FFFFFF;
    break-inside: avoid;
  }
  .qa-q { font-weight: 700; color: #0F172A; font-size: 8.6pt; margin-bottom: 2px; }
  .qa-a { color: #334155; font-size: 8.2pt; margin: 0; text-align: justify; }

  .page-break { page-break-before: always; break-before: page; }
</style>
</head>
<body>

<!-- ==================== HALAMAN 1: SAMPUL & PETA KONSEP ==================== -->
<div class="cover">
  <div class="cover-badge">Politeknik Siber dan Sandi Negara • Mata Kuliah Keamanan Pemrograman</div>
  <h1>Panduan Lengkap, Bedah Kode, &amp; Script Paparan<br/>OWASP ASVS Level 1 (Domain V1, V2, V3, &amp; V5)</h1>
  <p class="sub">
    Website <strong>SIM-PKM Poltek SSN</strong> — <code>https://draf-pkm.vercel.app</code><br/>
    Disusun agar mudah dipahami, siap dibacakan di depan dosen, lengkap dengan cuplikan kode aktual &amp; cara menjelaskannya.
  </p>
  <div class="cover-theme">
    <strong>Pertanyaan Dasar yang Dijawab Website Ini:</strong><br/>
    <em>&ldquo;Bagaimana pengguna masuk ke sistem, memiliki kewenangan yang berbeda, dan melihat pekerjaan sesuai perannya? Termasuk mekanisme dasar hak akses dan identitas pengguna.&rdquo;</em>
  </div>
  <div class="cover-grid">
    <div class="cover-stat">
      <span class="lbl">4 Domain OWASP Utama</span>
      <span class="val">V1 • V2 • V3 • V5 (L1)</span>
    </div>
    <div class="cover-stat">
      <span class="lbl">Cakupan Peran Sistem</span>
      <span class="val">8 Peran + Peran Ganda</span>
    </div>
    <div class="cover-stat">
      <span class="lbl">Status Pengujian Aktual</span>
      <span class="val">131 / 131 PASS (100%)</span>
    </div>
  </div>
</div>

<h2><span class="tag">BAB 1</span> Memahami Hubungan Materi Kuliah dengan OWASP V1, V2, V3, &amp; V5</h2>
<p>
  Sebelum masuk ke kode, pahami dulu <strong>benang merah</strong> antara pertanyaan dasar materi kita dengan 4 domain OWASP ASVS Level 1.
  Bayangkan website <strong>SIM-PKM</strong> seperti <strong>gedung perkantoran kampus</strong> yang memiliki pintu masuk, kartu identitas,
  ruang kerja berbeda per jabatan, dan loket berkas proposal:
</p>

<table>
  <thead>
    <tr>
      <th style="width:24%">Tahap Alur Materi</th>
      <th style="width:24%">Analogi Gedung Kampus</th>
      <th style="width:20%">Domain OWASP</th>
      <th style="width:32%">Apa yang Dijaga di Website SIM-PKM?</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>1. Masuk ke Sistem &amp; Identitas</strong><br/>(Registrasi &amp; Login)</td>
      <td>Pintu gerbang, cek KTP/KTM resmi, serta loket pendaftaran tamu.</td>
      <td><strong>V1, V2, V3</strong><br/>(+ V6 &amp; V7)</td>
      <td>Menolak tulisan jebakan (XSS/SQLi), cek NIP/NPM ke Master SDM/Siakad, menolak field palsu <code>role:"ADMIN"</code>, membatasi tebak sandi (<code>429</code>), dan mengeluarkan kartu sesi aman (cookie <code>__Secure-</code> + HSTS + Anti-CSRF).</td>
    </tr>
    <tr>
      <td><strong>2. Kewenangan Berbeda &amp; Peran Ganda</strong><br/>(RBAC &amp; Hak Akses)</td>
      <td>Kartu akses ruangan: Taruna tidak boleh masuk ruang Admin; dosen bisa ganti kartu tugas.</td>
      <td><strong>V2 (2.2–2.3)</strong><br/>(+ V7 &amp; V8)</td>
      <td>Setiap endpoint memeriksa peran aktif di server (<em>Default Deny</em> <code>403</code>), melarang lompat urutan persetujuan (<code>409</code>), melarang konflik kepentingan (COI <code>403</code>), dan memutus sesi instan saat peran dicabut.</td>
    </tr>
    <tr>
      <td><strong>3. Melihat Pekerjaan &amp; Berkas Sesuai Peran</strong><br/>(Dasbor &amp; Proposal PDF)</td>
      <td>Meja kerja hanya berisi berkas milik/prodinya; loket dokumen mengecek keaslian berkas.</td>
      <td><strong>V1 (1.5.1), V3 (3.2.1), V5 L1</strong> (+ V8)</td>
      <td>Penyaringan data di database (Pengusul = 1 usulan, Kaprodi = 5 usulan prodi, Kapus = 6 usulan institusi), serta validasi unggah PDF (maks 10 MB, <em>magic bytes</em> <code>%PDF</code>, nama UUID v4, unduhan <code>attachment</code>).</td>
    </tr>
  </tbody>
</table>

<h3>Checklist Persiapan 1 Menit Sebelum Berdiri di Depan Dosen</h3>
<ul>
  <li><strong>Browser (3 Tab):</strong> Tab 1 <code>https://draf-pkm.vercel.app/register</code>, Tab 2 <code>https://draf-pkm.vercel.app/login</code>, Tab 3 file laporan <code>docs/reports/Laporan_Audit_Hardening_SIM-PKM_OWASP_ASVS_L1.docx</code>.</li>
  <li><strong>PowerShell:</strong> Jalankan sekali di awal: <code>$BASE_URL = "https://draf-pkm.vercel.app"</code>.</li>
  <li><strong>Akun Uji (Sandi semua akun: <code>Password123!#</code>):</strong> Taruna Pengusul <code>222110088</code> (Aditya Pratama, RKS) • Multi-Peran <code>198503152010121001</code> (Dr. Budi Santoso, RK: Pengusul/Kaprodi/Reviewer) • Sekretaris PPM <code>198609182011012003</code> (Dewi Anggraini) • Kapus PPM <code>197801012003121002</code> (Dr. Ir. Ahmad Dahlan).</li>
</ul>

<div class="script-box">
  <div class="script-title">Script Pembukaan (Siap Ucap • Menit 00:00 – 01:00)</div>
  <p><span class="cue">AKSI</span> Tampilkan halaman beranda <code>https://draf-pkm.vercel.app</code> di layar proyektor.</p>
  <p class="spoken">
    &ldquo;Selamat pagi/siang Bapak/Ibu dosen. Hari ini saya akan memaparkan website <strong>SIM-PKM Politeknik Siber dan Sandi Negara</strong> yang sudah aktif di <code>https://draf-pkm.vercel.app</code>. Dasar perancangan website ini menjawab pertanyaan inti: bagaimana pengguna masuk ke sistem dengan identitas yang sah, memiliki kewenangan berbeda termasuk peran ganda, serta melihat pekerjaan dan mengelola berkas sesuai perannya.&rdquo;
  </p>
  <p class="spoken">
    &ldquo;Untuk mengamankan seluruh alur tersebut, saya menerapkan standar <strong>OWASP ASVS Level 1</strong> khususnya pada <strong>Domain V1 (Encoding &amp; Sanitasi)</strong>, <strong>V2 (Validasi &amp; Logika Bisnis)</strong>, <strong>V3 (Cookie, Header HTTP, CORS, &amp; Anti-CSRF)</strong>, dan <strong>V5 Level 1 (Penanganan Berkas)</strong>, ditambah kontrol autentikasi, sesi, dan RBAC. Saya akan menjelaskan konsep tiap domain, membedah isi file kodenya langsung di VS Code, lalu mensimulasikannya secara live.&rdquo;
  </p>
</div>

<!-- ==================== BAB 2: DOMAIN V1 (ENCODING & SANITASI) ==================== -->
<div class="page-break"></div>
<h2><span class="tag">BAB 2 • DOMAIN V1</span> Encoding, Sanitasi, &amp; Pencegahan Injeksi (Login, Input, &amp; Output)</h2>
<p>
  <strong>Inti Domain V1:</strong> Jangan pernah percaya teks yang diketik pengguna! Jika teks pengguna langsung ditempel ke halaman HTML,
  perintah SQL, atau terminal sistem operasi tanpa dibersihkan, teks biasa bisa berubah menjadi <em>kode perintah berbahaya</em>.
  Berikut seluruh kontrol <strong>V1</strong> dari materi <code>V1 Encoding.pdf</code> yang kami terapkan:
</p>

<div class="concept-grid">
  <div class="concept-card">
    <div class="c-code">V1 • 1.2.1 &amp; 1.3.1</div>
    <div class="c-title">Output Encoding &amp; Sanitasi Anti-XSS</div>
    <p class="c-body"><strong>Ancaman:</strong> Penyerang mengetik <code>&lt;script&gt;alert(1)&lt;/script&gt;</code> di judul proposal atau URL agar JavaScript jalan di browser korban.<br/><strong>Solusi:</strong> React JSX otomatis mengubah <code>&lt;</code> jadi <code>&amp;lt;</code> (0 <code>dangerouslySetInnerHTML</code>) + server membuang tag berbahaya lewat <code>sanitizePlainText()</code> &amp; <code>sanitizeHtml()</code>.</p>
  </div>
  <div class="concept-card">
    <div class="c-code">V1 • 1.2.2</div>
    <div class="c-title">Safe URL &amp; Anti Path Traversal</div>
    <p class="c-body"><strong>Ancaman:</strong> Penyerang menyelipkan link <code>javascript:alert(1)</code> atau jalur <code>../../etc/passwd</code>.<br/><strong>Solusi:</strong> Fungsi <code>isSafeUrl()</code> menolak protokol <code>javascript:</code>, <code>data:</code>, <code>vbscript:</code>, <code>file:</code>, serta karakter <code>..</code>; hanya mengizinkan <code>https://</code> atau path internal <code>/api/</code> &amp; <code>/uploads/</code>.</p>
  </div>
  <div class="concept-card">
    <div class="c-code">V1 • 1.2.3 &amp; 1.2.4</div>
    <div class="c-title">Safe JSON &amp; Parameterized Query (Anti-SQLi)</div>
    <p class="c-body"><strong>Ancaman:</strong> Penyerang mengetik <code>' OR '1'='1</code> di kolom NIP agar lolos login tanpa sandi.<br/><strong>Solusi:</strong> Seluruh respons API memakai <code>NextResponse.json()</code> (escape otomatis) dan 100% kueri database memakai <strong>Prisma ORM</strong> (perintah SQL dan data dipisah total, 0 <code>$queryRawUnsafe</code>).</p>
  </div>
  <div class="concept-card">
    <div class="c-code">V1 • 1.2.5, 1.3.2, 1.5.1</div>
    <div class="c-title">No OS Command, No eval(), &amp; Anti-XXE</div>
    <p class="c-body"><strong>Ancaman:</strong> Eksekusi perintah shell, <code>eval()</code> (mengubah teks jadi kode aktif), dan file XML/DOCX pencuri file server (XXE).<br/><strong>Solusi:</strong> 0 pemanggilan <code>eval()</code>, <code>new Function()</code>, <code>child_process</code> (diverifikasi scanner SAST) + menolak upload XML/DOCX/XLSX, hanya menerima PDF asli.</p>
  </div>
</div>

<h3>Bedah File Kode Aktual Domain V1</h3>
${codeBlock('src/lib/security/sanitization.ts', 'Baris 138–184', SNIPPET_SANITIZE)}

<div class="explain-box">
  <div class="explain-title">Apa Isi File Ini &amp; Bagaimana Cara Menjelaskannya ke Dosen?</div>
  <ul>
    <li><strong><code>stripDangerousBlocks(dirty)</code>:</strong> Menyapu bersih blok tag berbahaya seperti <code>&lt;script&gt;...&lt;/script&gt;</code>, <code>&lt;iframe&gt;</code>, <code>&lt;svg&gt;</code> secara berulang (<em>looping</em>) agar trik penyelipan bersarang seperti <code>&lt;scr&lt;script&gt;ipt&gt;</code> ikut musnah.</li>
    <li><strong><code>sanitizePlainText()</code>:</strong> Dipakai di halaman login (<code>LoginForm.tsx</code> baris 24 saat membaca parameter <code>?error=...</code>), judul proposal, dan catatan validasi CPL. Semua kurung siku <code>&lt; &gt;</code> dan karakter baris baru <code>\r\n</code> dihapus agar bebas XSS &amp; Log Injection.</li>
    <li><strong><code>isSafeUrl()</code>:</strong> Dipakai di <code>dashboard/page.tsx</code> baris 608 sebelum membuka berkas. Jika tautan diawali <code>javascript:</code> atau mengandung <code>..</code>, langsung ditolak (<code>return false</code>).</li>
    <li><strong>Pemindai SAST <code>scripts/test-v1-v2-validation.ts</code>:</strong> Membuktikan secara otomatis di seluruh folder <code>src/</code> ada <strong>0</strong> penggunaan <code>$queryRawUnsafe</code>, <code>eval()</code>, <code>new Function()</code>, dan <code>child_process</code>.</li>
  </ul>
</div>

<div class="script-box">
  <div class="script-title">Script Paparan Domain V1 (Siap Ucap • Menit 01:00 – 03:00)</div>
  <p><span class="cue">AKSI 1</span> Buka <code>src/lib/security/sanitization.ts</code> di VS Code dan arahkan kursor ke baris 138–184.</p>
  <p class="spoken">
    &ldquo;Pertama saya jelaskan <strong>Domain V1: Encoding dan Sanitasi</strong>. Prinsip utamanya adalah mencegah teks input pengguna berubah menjadi kode aktif atau perintah SQL. Di file <code>src/lib/security/sanitization.ts</code> ini terdapat dua fungsi penting: pertama, <code>sanitizePlainText()</code> yang membuang seluruh tag berbahaya seperti <code>&lt;script&gt;</code>, <code>&lt;iframe&gt;</code>, serta karakter baris baru sebelum teks ditampilkan atau dicatat ke log—ini memenuhi kontrol <strong>1.2.1</strong> dan <strong>1.3.1</strong>. Kedua, fungsi <code>isSafeUrl()</code> di baris 159 yang melarang protokol <code>javascript:</code> maupun <code>..</code> untuk mencegah serangan XSS lewat tautan dan Path Traversal sesuai kontrol <strong>1.2.2</strong>.&rdquo;
  </p>
  <p class="spoken">
    &ldquo;Untuk kontrol <strong>1.2.4 (Anti-SQL Injection)</strong>, seluruh kueri login, registrasi, dan proposal kami tulis memakai <strong>Prisma ORM</strong> sehingga perintah SQL dan input pengguna selalu dikirim terpisah (<em>parameterized query</em>). Kami juga sudah memastikan <strong>nol penggunaan</strong> <code>eval()</code> (<strong>1.3.2</strong>) dan perintah terminal OS (<strong>1.2.5</strong>). Sekarang saya simulasikan langsung serangan XSS pada URL halaman login.&rdquo;
  </p>
  <p><span class="cue">AKSI 2</span> Pindah ke Browser, tempel URL di bawah pada address bar dan tekan Enter.</p>
</div>

<div class="demo-box">
  <div class="demo-title">Simulasi Live Domain V1 — Uji Anti-XSS di Browser</div>
  <pre>Buka URL: https://draf-pkm.vercel.app/login?error=&lt;script&gt;alert(1)&lt;/script&gt;PesanUji</pre>
  <div class="demo-expect">Tunjukkan ke Dosen: Tag &lt;script&gt;alert(1)&lt;/script&gt; langsung hilang disaring sanitizePlainText() + auto-escaping React. Hanya teks aman "PesanUji" yang tampil di kotak merah tanpa pop-up JavaScript (Bukti: live_01_xss_login_guard.png).</div>
</div>

<!-- ==================== BAB 3: DOMAIN V2 (VALIDASI & LOGIKA BISNIS) ==================== -->
<div class="page-break"></div>
<h2><span class="tag">BAB 3 • DOMAIN V2</span> Validasi Sisi Server, Allowlist, &amp; Kunci Urutan Alur (Registrasi &amp; Workflow)</h2>
<p>
  <strong>Inti Domain V2:</strong> Validasi di browser (HTML <code>required</code> atau menyembunyikan tombol) sangat mudah diakali lewat <em>Inspect Element</em> atau <code>curl</code>/Postman.
  Karena itu, <strong>server wajib memeriksa sendiri seluruh input berdasarkan daftar putih (<em>allowlist</em>)</strong>, menjaga identitas pengguna tetap jujur sesuai data resmi, dan melarang pengguna memotong kompas urutan proses bisnis.
</p>

<div class="concept-grid">
  <div class="concept-card teal">
    <div class="c-code">V2 • 2.1.1</div>
    <div class="c-title">Dokumentasi Aturan Validasi</div>
    <p class="c-body">Sebelum &amp; selama pengkodean, seluruh aturan format NIP/NPM, email, nomor HP, sandi, dan daftar peran ditulis resmi di <code>docs/VALIDATION_RULES.md</code> sebagai kontrak baku antara pengembang dan penguji.</p>
  </div>
  <div class="concept-card teal">
    <div class="c-code">V2 • 2.2.1 &amp; 2.2.2</div>
    <div class="c-title">Allowlist Server &amp; Anti-Mass Assignment</div>
    <p class="c-body"><strong>Ancaman:</strong> Saat mendaftar atau edit profil, penyerang menyisipkan <code>"role": "ADMIN"</code> atau <code>"prodi": "Lain"</code> di body JSON.<br/><strong>Solusi:</strong> Skema <strong>Zod <code>.strict()</code></strong> di server hanya menerima field dalam "daftar tamu undangan". Field tambahan apa pun langsung ditolak <strong>HTTP 400</strong>.</p>
  </div>
  <div class="concept-card teal">
    <div class="c-code">V2 • 2.3.1</div>
    <div class="c-title">Kunci Urutan Alur (No Skipping Steps)</div>
    <p class="c-body"><strong>Ancaman:</strong> Pengguna langsung menembak API tahap akhir (penetapan dana Direktur atau registrasi PPM) untuk melompati validasi CPL Kaprodi.<br/><strong>Solusi:</strong> Server memeriksa status proposal di DB; jika status belum sesuai tahapannya, langsung ditolak <strong>HTTP 409 Conflict</strong>.</p>
  </div>
  <div class="concept-card teal">
    <div class="c-code">V2 • 2.3.2</div>
    <div class="c-title">Integritas Identitas Sisi Server</div>
    <p class="c-body"><strong>Ancaman:</strong> Taruna mendaftar lalu memilih sendiri peran "Kaprodi" atau "Admin".<br/><strong>Solusi:</strong> Server mencocokkan NIP/NPM ke <code>MASTER_SDM_SIAKAD</code> di <code>profileService.ts</code>; nama, prodi, jabatan, dan hak peran ditentukan 100% oleh server + akun baru wajib diverifikasi Sekretaris PPM (<code>PENDING_VERIFICATION</code>).</p>
  </div>
</div>

<h3>Bedah File Kode Aktual Domain V2 (Registrasi &amp; Skema Allowlist)</h3>
${codeBlock('src/app/api/auth/register/route.ts', 'Baris 10–132', SNIPPET_REGISTER)}
${codeBlock('src/lib/validation/authSchemas.ts', 'Baris 3–48', SNIPPET_AUTH_SCHEMAS)}

<div class="explain-box">
  <div class="explain-title">Apa Isi File Ini &amp; Bagaimana Cara Menjelaskannya ke Dosen?</div>
  <ul>
    <li><strong><code>registerSchema = z.object({...}).strict()</code> (<code>register/route.ts</code>):</strong> Hanya mengizinkan kolom pendaftaran resmi. Begitu ada atribut liar seperti <code>role</code> atau <code>is_active</code>, <code>safeParse()</code> otomatis gagal dan mengembalikan <strong>HTTP 400</strong> (<code>Unrecognized key: "role"</code>).</li>
    <li><strong><code>findMasterEntity(nip_npm)</code> (<code>register/route.ts</code> baris 81 &amp; <code>src/services/profileService.ts</code>):</strong> Mencocokkan NIP/NPM ke database referensi <code>MASTER_SDM_SIAKAD</code>. Jika NIP fiktif, ditolak <strong>HTTP 403</strong>. Jika terdaftar, peran (<code>provisionedRoles</code>) dan prodi diambil otomatis dari server, bukan dari input browser!</li>
    <li><strong><code>ALLOWED_ROLES</code> &amp; <code>IDENTIFIER_REGEX</code> (<code>authSchemas.ts</code>):</strong> Mengunci login dan <code>switch-role</code> hanya untuk 8 peran resmi dan format angka NIP/NPM atau email dinas—sehingga karakter SQLi seperti kutip tunggal <code>'</code> langsung terhadang bahkan sebelum menyentuh database.</li>
    <li><strong>Kunci Urutan Alur <code>409 Conflict</code>:</strong> Terpasang pada 5 endpoint transisi proposal: <code>validate-cpl</code>, <code>register</code>, <code>assign-reviewers</code>, <code>kapus-approve</code>, dan <code>approve-funding</code> (jika proposal masih <code>MENUNGGU_VALIDASI_PRODI</code>, Direktur/Staf PPM/Kapus tidak bisa melompati validasi Prodi).</li>
  </ul>
</div>

<div class="script-box">
  <div class="script-title">Script Paparan Domain V2 (Siap Ucap • Menit 03:00 – 05:30)</div>
  <p><span class="cue">AKSI 1</span> Tunjukkan halaman <code>/register</code> di browser, lalu buka <code>src/app/api/auth/register/route.ts</code> baris 10–132 di VS Code.</p>
  <p class="spoken">
    &ldquo;Berikutnya <strong>Domain V2: Validasi dan Logika Bisnis</strong>, yang menjadi tulang punggung <strong>bagaimana pengguna mendaftar dengan identitas yang sah</strong>. Bisa Bapak/Ibu lihat di halaman aktivasi akun, pengguna tidak diberi pilihan peran. Mengapa? Karena sesuai kontrol <strong>2.3.2</strong>, integritas identitas harus bersumber dari server. Di <code>register/route.ts</code> baris 81, NIP/NPM dicocokkan langsung ke data resmi <strong>Master SDM/Siakad</strong>. Jika NIP tidak terdaftar, langsung ditolak <code>403</code>. Jika terdaftar, akun dibuat dengan status <code>PENDING_VERIFICATION</code> sehingga tidak bisa langsung masuk sebelum disetujui Sekretaris PPM—ini menerapkan kontrol <strong>2.3.1</strong>.&rdquo;
  </p>
  <p class="spoken">
    &ldquo;Lalu bagaimana jika penyerang mengirim request langsung lewat curl dan menyisipkan <code>role: "ADMIN"</code>? Di baris 10–46 kita melihat <code>registerSchema</code> memakai <strong>Zod <code>.strict()</code></strong> sesuai kontrol <strong>2.2.1 (Allowlist)</strong> dan <strong>2.2.2 (Anti-Mass Assignment)</strong>. Aturan lengkapnya juga kami dokumentasikan di <code>docs/VALIDATION_RULES.md</code> (<strong>2.1.1</strong>). Sekarang saya simulasikan langsung injeksi <code>role: "ADMIN"</code> di PowerShell.&rdquo;
  </p>
  <p><span class="cue">AKSI 2</span> Jalankan perintah PowerShell di bawah.</p>
</div>

<div class="demo-box">
  <div class="demo-title">Simulasi Live Domain V2 — Anti-Mass Assignment Registrasi (PowerShell)</div>
  <pre>curl.exe -i -X POST "$BASE_URL/api/auth/register" -H "Content-Type: application/json" \`
  -d "{\\"nip_npm\\":\\"222110099\\",\\"email\\":\\"uji@poltekssn.ac.id\\",\\"password\\":\\"SandiKuat#2026\\",\\"role\\":\\"ADMIN\\"}"</pre>
  <div class="demo-expect">Tunjukkan ke Dosen: Server langsung membalas HTTP/1.1 400 Bad Request {"error":"Unrecognized key: \"role\""}. Bukti validasi berjalan di server, bukan hanya di browser (LIVE-02).</div>
</div>

<!-- ==================== BAB 4: DOMAIN V3 (+ V6/V7 LOGIN & SESI) ==================== -->
<div class="page-break"></div>
<h2><span class="tag">BAB 4 • DOMAIN V3 (+ V6/V7)</span> Login Aman, Cookie, HSTS, CORS, &amp; Anti-CSRF</h2>
<p>
  <strong>Inti Domain V3:</strong> Setelah pengguna berhasil login, browser menyimpan "tiket masuk" berupa <strong>cookie sesi</strong>.
  Domain V3 memastikan tiket ini <strong>tidak bisa dicuri lewat XSS, tidak bisa disadap di jaringan Wi-Fi (HTTP), tidak bisa diakses situs asing (CORS),
  dan tidak bisa dimanfaatkan diam-diam oleh situs jebakan (CSRF)</strong>.
</p>

<div class="concept-grid">
  <div class="concept-card indigo">
    <div class="c-code">V3 • 3.3.1 &amp; V7</div>
    <div class="c-title">Cookie __Secure-, HttpOnly, &amp; CSPRNG</div>
    <p class="c-body"><strong>Ancaman:</strong> Pencurian token lewat <code>document.cookie</code> atau penyadapan HTTP.<br/><strong>Solusi:</strong> Token 256-bit acak (disimpan sebagai hash SHA-256 di DB) ditanam ke cookie <code>__Secure-session_token</code> berflag <code>HttpOnly</code>, <code>Secure</code>, <code>SameSite=Lax</code>, idle timeout 30 menit.</p>
  </div>
  <div class="concept-card indigo">
    <div class="c-code">V3 • 3.4.1 &amp; 3.2.1</div>
    <div class="c-title">HSTS 1 Tahun, Anti-Clickjacking, No-Store</div>
    <p class="c-body"><strong>Ancaman:</strong> Downgrade ke HTTP (SSL Stripping), Clickjacking via <code>&lt;iframe&gt;</code>, &amp; bocornya cache tombol Back.<br/><strong>Solusi:</strong> Header <code>Strict-Transport-Security: max-age=31536000; includeSubDomains</code>, <code>X-Frame-Options: DENY</code>, <code>nosniff</code>, <code>Cache-Control: no-store</code>.</p>
  </div>
  <div class="concept-card indigo">
    <div class="c-code">V3 • 3.4.2</div>
    <div class="c-title">Pembatasan CORS (Tanpa Wildcard *)</div>
    <p class="c-body"><strong>Ancaman:</strong> Situs luar membaca respons API sensitif pengguna yang sedang login.<br/><strong>Solusi:</strong> <code>src/proxy.ts</code> memeriksa header <code>Origin</code> terhadap allowlist terpercaya (tidak pernah mengirim <code>Access-Control-Allow-Origin: *</code>) + header <code>Cross-Origin-Resource-Policy: same-origin</code>.</p>
  </div>
  <div class="concept-card indigo">
    <div class="c-code">V3 • 3.5.1–3.5.3 &amp; V6</div>
    <div class="c-title">Anti-CSRF Berlapis &amp; Rate Limit 429</div>
    <p class="c-body"><strong>Ancaman:</strong> Situs jebakan diam-diam memicu <code>POST</code> persetujuan/logout atas nama korban; atau bot menebak sandi berulang kali.<br/><strong>Solusi:</strong> Mutasi wajib <code>POST/PATCH</code>; tolak <code>Sec-Fetch-Site: cross-site</code> (<code>403</code>), <code>Referer</code> asing (<code>403</code>), <code>form-urlencoded</code> (<code>415</code>); serta Rate Limit 5x gagal → <code>429</code> persisten di PostgreSQL.</p>
  </div>
</div>

<h3>Bedah File Kode Aktual Domain V3, V6, &amp; V7</h3>
${codeBlock('src/app/api/auth/login/route.ts & src/lib/auth/rate-limit.ts', 'Login Baris 51–195 • Rate-Limit Baris 88–154', SNIPPET_LOGIN_RATELIMIT)}
${codeBlock('src/lib/auth/session.ts', 'Baris 17–78', SNIPPET_SESSION)}
${codeBlock('next.config.ts & src/proxy.ts', 'next.config Baris 85–112 • proxy.ts Baris 105–183', SNIPPET_PROXY_HSTS)}

<div class="explain-box">
  <div class="explain-title">Apa Isi File-File Ini &amp; Bagaimana Cara Menjelaskannya ke Dosen?</div>
  <ul>
    <li><strong><code>login/route.ts</code> + <code>rate-limit.ts</code>:</strong> <code>checkRateLimitPersistent()</code> menghitung kegagalan dari tabel <code>audit_logs</code> PostgreSQL + memori lokal <strong>sebelum</strong> validasi Zod, sehingga meski penyerang menebak sandi pendek (&lt;8 karakter) atau request masuk ke server Vercel berbeda, percobaan ke-6 <strong>pasti diblokir HTTP 429 + <code>Retry-After</code></strong> tanpa mengunci akun secara permanen. Jika gagal ke-1 s.d. ke-5, selalu membalas <code>401</code> seragam (anti-enumerasi).</li>
    <li><strong><code>session.ts</code>:</strong> Membuat token acak 256-bit (<code>crypto.randomBytes(32)</code>), meng-hash dengan SHA-256 sebelum disimpan ke tabel <code>sessions</code> (jadi kalau DB bocor, token sesi tetap aman!), dan menanam cookie <code>__Secure-session_token</code> dengan <code>httpOnly: true</code>, <code>secure: true</code> (di prod), <code>sameSite: 'lax'</code>.</li>
    <li><strong><code>next.config.ts</code>:</strong> Memasang header keamanan di setiap respons HTTP—termasuk HSTS 1 tahun (<code>31536000</code> detik), <code>X-Frame-Options: DENY</code>, dan <code>Cache-Control: no-store</code>.</li>
    <li><strong><code>src/proxy.ts</code>:</strong> Berdiri paling depan sebagai satpam seluruh route <code>/api/*</code> dan <code>/dashboard/*</code>. Ia memeriksa 4 hal berurutan: (1) apakah <code>Origin</code> berasal dari domain tepercaya? Jika asing → <code>403</code>; (2) apakah <code>Sec-Fetch-Site</code> bernilai <code>cross-site</code>? Jika ya → <code>403</code>; (3) apakah <code>Referer</code> dari situs luar? Jika ya → <code>403</code>; (4) apakah <code>Content-Type</code> berupa <code>form-urlencoded</code>/<code>text/plain</code>? Jika ya → <code>415</code>.</li>
  </ul>
</div>

<div class="script-box">
  <div class="script-title">Script Paparan Domain V3 &amp; Login (Siap Ucap • Menit 05:30 – 08:30)</div>
  <p><span class="cue">AKSI 1</span> Buka tab VS Code secara berurutan: <code>login/route.ts</code> → <code>session.ts</code> → <code>next.config.ts</code> → <code>src/proxy.ts</code>.</p>
  <p class="spoken">
    &ldquo;Sekarang saya masuk ke proses <strong>Login dan Domain V3</strong>. Di <code>login/route.ts</code>, ketika pengguna mengirim NIP dan sandi, server terlebih dahulu mengecek <code>checkRateLimitPersistent()</code> berbasis PostgreSQL untuk mencegah <em>Brute-Force</em>—maksimal 5x salah dalam 15 menit, percobaan ke-6 otomatis diblokir <strong>HTTP 429</strong>. Lalu kueri mencari akun via Prisma ORM (<strong>1.2.4</strong>) dan mencocokkan sandi dengan <code>bcrypt</code>. Jika akun tidak ada atau sandi salah, pesan error dibuat sama persis: <em>'NIP/NPM atau kata sandi salah'</em> agar penyerang tidak bisa menebak NIP mana yang aktif.&rdquo;
  </p>
  <p class="spoken">
    &ldquo;Jika login berhasil, <code>session.ts</code> membuat token CSPRNG 256-bit yang di-hash SHA-256 ke database, dan menanamnya ke cookie <code>__Secure-session_token</code> dengan atribut <code>HttpOnly</code>, <code>Secure</code>, dan <code>SameSite=Lax</code> sesuai <strong>kontrol 3.3.1</strong>. Di <code>next.config.ts</code> kami pasang header <strong>HSTS 1 tahun (3.4.1)</strong>, dan di <code>src/proxy.ts</code> kami pasang gerbang <strong>CORS allowlist tanpa wildcard (3.4.2)</strong> serta <strong>Anti-CSRF (3.5.1–3.5.3)</strong> yang menolak <code>Origin</code> asing, <code>Referer</code> asing, <code>Sec-Fetch-Site: cross-site</code>, dan <code>form-urlencoded</code>. Mari kita buktikan langsung.&rdquo;
  </p>
  <p><span class="cue">AKSI 2</span> Jalankan perintah PowerShell di bawah, lalu login di browser &amp; cek DevTools <code>document.cookie</code>.</p>
</div>

<div class="demo-box">
  <div class="demo-title">Simulasi Live Domain V3 &amp; V6 — HSTS, SQLi, CORS, Anti-CSRF, &amp; Cookie HttpOnly</div>
  <pre># 1. Cek HSTS (3.4.1) &amp; Header Keamanan:
curl.exe -I "$BASE_URL"

# 2. Uji SQL Injection pada Login (1.2.4 &amp; Anti-Enumerasi -> 401 seragam):
curl.exe -i -X POST "$BASE_URL/api/auth/login" -H "Content-Type: application/json" \`
  -d "{\\"identifier\\":\\"' OR '1'='1\\",\\"password\\":\\"PasswordSalah#1\\"}"

# 3. Uji CORS Origin Asing (3.4.2 -> 403, tanpa Access-Control-Allow-Origin: *):
curl.exe -i -X POST "$BASE_URL/api/auth/login" -H "Origin: https://attacker-evil.example" \`
  -H "Content-Type: application/json" -d "{\\"identifier\\":\\"222110088\\",\\"password\\":\\"Password123!#\\"}"

# 4. Uji Anti-CSRF (3.5.1–3.5.3 -> 403 cross-site &amp; 415 form-urlencoded):
curl.exe -i -X POST "$BASE_URL/api/auth/logout" -H "Sec-Fetch-Site: cross-site"
curl.exe -i -X POST "$BASE_URL/api/auth/switch-role" -H "Content-Type: application/x-www-form-urlencoded" -d "targetRole=ADMIN"

# 5. Browser DevTools (3.3.1): Login 222110088 / Password123!# -&gt; F12 -&gt; Application/Cookies (tunjukkan __Secure-session_token
#    tercentang HttpOnly, Secure, SameSite=Lax) -&gt; tab Console ketik: document.cookie (hasilnya kosong "").</pre>
  <div class="demo-expect">Hasil Aktual: HSTS max-age=31536000; includeSubDomains | SQLi=401 | CORS=403 | CSRF=403 &amp; 415 | document.cookie="" (LIVE-00, 01, 03, 08, 09, 19, 20, 21).</div>
</div>

<!-- ==================== BAB 5: HAK AKSES, PERAN GANDA, & ISOLASI PEKERJAAN ==================== -->
<div class="page-break"></div>
<h2><span class="tag">BAB 5 • RBAC &amp; ISOLASI DATA</span> Kewenangan Berbeda, Peran Ganda, &amp; Melihat Pekerjaan Sesuai Peran</h2>
<p>
  Bab ini menjawab inti kedua dan ketiga materi: <strong>bagaimana mekanisme dasar hak akses membedakan kewenangan 8 peran</strong>
  (<code>PENGUSUL</code>, <code>KAPRODI</code>, <code>REVIEWER</code>, <code>STAF_PPM</code>, <code>SEKRETARIS_PPM</code>, <code>KA_PPM</code>, <code>DIREKTUR</code>, <code>ADMIN</code>),
  <strong>bagaimana satu dosen berperan ganda beralih peran secara aman</strong>, dan <strong>bagaimana dasbor mengisolasi pekerjaan agar tidak bocor lintas pengguna atau lintas program studi</strong>.
</p>

<h3>Bedah File Kode Aktual Hak Akses (RBAC) &amp; Isolasi Pekerjaan</h3>
${codeBlock('src/lib/rbac/requireRole.ts', 'Baris 34–115 — Prinsip Default Deny (401 / 403)', SNIPPET_RBAC)}
${codeBlock('src/lib/rbac/scopeFilter.ts', 'Baris 27–69 — Penyaringan Pekerjaan Sesuai Peran Aktif', SNIPPET_SCOPE_SWITCH)}

<div class="explain-box">
  <div class="explain-title">Apa Isi File-File Hak Akses Ini &amp; Cara Menjelaskannya ke Dosen?</div>
  <ul>
    <li><strong><code>requireRole.ts</code> (Penjaga Pintu Setiap API):</strong> Menerapkan prinsip <em>Default Deny</em>. Saat ada request masuk, ia menjalankan 3 lapis cek: (1) cek cookie sesi valid di DB → jika tidak ada/kedaluwarsa, tolak <strong>401</strong>; (2) cek apakah <code>session.active_role</code> benar-benar terdaftar di tabel <code>user_roles</code> milik user itu → jika dipalsukan, tolak <strong>403</strong>; (3) cek apakah <code>activeRole</code> ada di daftar <code>allowedRoles</code> endpoint tersebut → jika tidak, tolak <strong>403</strong> dan catat <code>ACCESS_DENIED_RBAC</code> ke <code>audit_logs</code>.</li>
    <li><strong><code>switch-role/route.ts</code> (Mekanisme Peran Ganda):</strong> Saat Dr. Budi Santoso (yang punya 3 peran: Pengusul, Kaprodi, Reviewer) mengklik dropdown <em>Role Switcher</em>, server memvalidasi input via <code>switchRoleSchema.strict()</code>, mengecek ke tabel <code>user_roles</code> bahwa Dr. Budi memang pemilik peran target (jika Taruna coba minta <code>ADMIN</code> → tolak <strong>403</strong>), lalu memperbarui kolom <code>active_role</code> di tabel <code>sessions</code>. Sebelum berpindah peran, Dr. Budi <strong>tidak bisa</strong> memanggil API Kaprodi (<em>No Skipping Steps</em>).</li>
    <li><strong><code>scopeFilter.ts</code> (Melihat Pekerjaan Sesuai Peran / Anti-IDOR):</strong> Menghasilkan filter <code>WHERE</code> Prisma secara otomatis dari <code>activeRole</code> sesi di server—bukan dari parameter URL! Hasil nyatanya di dasbor: <strong>Taruna Pengusul</strong> hanya melihat <strong>1 usulan</strong> pribadinya; <strong>Kaprodi RK (Dr. Budi)</strong> hanya melihat <strong>5 usulan</strong> Prodi RK (tidak bisa melihat/validasi proposal Prodi RKS → <strong>403</strong>); <strong>Kapus PPM / Staf / Sekretaris / Direktur</strong> melihat seluruh <strong>6 usulan</strong> institusional.</li>
    <li><strong><code>coiGuard.ts</code> &amp; <code>validate-cpl/route.ts</code> (Anti-Konflik Kepentingan):</strong> Mengecek <code>proposal.ketua_id</code> dan <code>members</code>. Jika Kaprodi atau Reviewer mencoba memvalidasi CPL atau membaca/menilai dokumen usulan di mana ia sendiri menjadi Ketua/Anggota/Pembimbing, server otomatis menolak <strong>HTTP 403</strong> (<code>COI_VIOLATION_BLOCKED</code>).</li>
    <li><strong><code>admin/users/[id]/route.ts</code> (Terminasi Sesi Instan):</strong> Saat Sekretaris PPM mencabut peran seorang user, server memanggil <code>invalidateUserSessions(id)</code> sehingga sesi aktif user tersebut di tab lain langsung putus (<code>200 → 401</code>).</li>
  </ul>
</div>

<div class="script-box">
  <div class="script-title">Script Paparan RBAC, Peran Ganda, &amp; Isolasi Pekerjaan (Siap Ucap • Menit 08:30 – 11:00)</div>
  <p><span class="cue">AKSI 1</span> Buka <code>src/lib/rbac/requireRole.ts</code> lalu <code>src/lib/rbac/scopeFilter.ts</code> di VS Code.</p>
  <p class="spoken">
    &ldquo;Selanjutnya saya menjawab bagian inti kedua dan ketiga: <strong>bagaimana pengguna memiliki kewenangan berbeda dan melihat pekerjaan sesuai perannya</strong>. Di file <code>requireRole.ts</code>, setiap endpoint API wajib melewati penjaga berprinsip <strong>Default Deny</strong>: server mengecek ulang token sesi, mencocokkan <code>active_role</code> ke tabel <code>user_roles</code> di PostgreSQL, dan langsung menolak dengan <strong>403 Forbidden</strong> bila peran tidak sesuai. Jadi hak akses tidak pernah bergantung pada sembunyi-tombol di tampilan.&rdquo;
  </p>
  <p class="spoken">
    &ldquo;Kemudian di <code>scopeFilter.ts</code> baris 27–69, Bapak/Ibu bisa melihat bagaimana satu blok <code>switch(activeRole)</code> mengisolasi data pekerjaan langsung pada kueri database: peran <strong>Pengusul</strong> difilter berdasarkan <code>ketua_id</code>/<code>members</code> sehingga Taruna <code>222110088</code> hanya melihat <strong>1 usulan</strong> miliknya; peran <strong>Kaprodi</strong> difilter berdasarkan <code>prodi</code> sehingga Dr. Budi hanya melihat <strong>5 usulan</strong> Prodi Rekayasa Kriptografi; sedangkan <strong>Kapus PPM</strong> melihat seluruh <strong>6 usulan</strong> lintas prodi. Kami juga melindungi dari konflik kepentingan lewat <code>coiGuard.ts</code>—Kaprodi maupun Reviewer diblokir <code>403</code> jika menyentuh proposal miliknya sendiri. Mari kita simulasikan eskalasi peran di terminal dan Role Switcher di browser.&rdquo;
  </p>
  <p><span class="cue">AKSI 2</span> Jalankan uji eskalasi di PowerShell, lalu pindah ke browser untuk demo Role Switcher Dr. Budi.</p>
</div>

<div class="demo-box">
  <div class="demo-title">Simulasi Live RBAC &amp; Peran Ganda — PowerShell + Browser</div>
  <pre># 1. POWERSHELL — Taruna Pengusul mencoba eskalasi ke ADMIN &amp; akses API Sekretaris/Admin:
curl.exe -c cookies.txt -X POST "$BASE_URL/api/auth/login" -H "Content-Type: application/json" \`
  -d "{\\"identifier\\":\\"222110088\\",\\"password\\":\\"Password123!#\\"}"
curl.exe -i -b cookies.txt -X POST "$BASE_URL/api/auth/switch-role" -H "Content-Type: application/json" -d "{\\"targetRole\\":\\"ADMIN\\"}"
curl.exe -i -b cookies.txt "$BASE_URL/api/admin/users"

# 2. BROWSER — Demo Peran Ganda &amp; Isolasi Data:
#    Logout Taruna -&gt; Login Dr. Budi (198503152010121001 / Password123!#) -&gt; klik dropdown "Peran Aktif" -&gt; pilih "Kaprodi"
#    Tunjukkan: Dasbor langsung berubah ke "Ruang Kerja Validasi Kaprodi" (hanya 5 usulan Prodi RK) -&gt; klik tombol Keluar.</pre>
  <div class="demo-expect">Hasil Aktual: Kedua percobaan Taruna ditolak HTTP 403 Forbidden (LIVE-05 &amp; LIVE-10); Role Switcher Dr. Budi berpindah mulus &amp; logout bersih ke / (live_04, live_05).</div>
</div>

<!-- ==================== BAB 6: DOMAIN V5 LEVEL 1 (FILE HANDLING) ==================== -->
<div class="page-break"></div>
<h2><span class="tag">BAB 6 • DOMAIN V5 LEVEL 1</span> Penanganan Berkas Unggah &amp; Unduh Proposal PDF</h2>
<p>
  <strong>Inti Domain V5 Level 1:</strong> Fitur unggah proposal merupakan pintu serangan favorit peretas (mengirim skrip PHP/HTML, file XML berbahaya/XXE, file raksasa untuk memenuhi disk, atau nama file <code>../../hack.pdf</code>).
  Sesuai materi <code>Security Req - V5 - File Handling.pdf</code>, seluruh kontrol <strong>V5 Level 1</strong> (plus <code>V1 1.5.1</code> &amp; <code>V3 3.2.1</code>) diterapkan di server:
</p>

<div class="concept-grid">
  <div class="concept-card amber">
    <div class="c-code">V5 • 5.2.1</div>
    <div class="c-title">Pembatasan Ukuran Berkas (10 MB)</div>
    <p class="c-body"><strong>Ancaman:</strong> Serangan DoS memori/disk dengan mengunggah file berukuran ratusan MB.<br/><strong>Solusi:</strong> Server mengecek <code>fileBuffer.byteLength &gt; 10 * 1024 * 1024</code> dan menolak file kebesaran dengan <strong>HTTP 400</strong> sebelum ditulis ke disk.</p>
  </div>
  <div class="concept-card amber">
    <div class="c-code">V5 • 5.2.2 (L1) &amp; V1 • 1.5.1</div>
    <div class="c-title">Validasi Magic Bytes %PDF &amp; Anti-XXE</div>
    <p class="c-body"><strong>Ancaman:</strong> File XML/DOCX/skrip sekadar diganti namanya menjadi <code>palsu.pdf</code>.<br/><strong>Solusi:</strong> Server memeriksa ekstensi <code>.pdf</code>, MIME <code>application/pdf</code>, DAN <strong>4 byte biner pertama</strong> wajib <code>0x25 0x50 0x44 0x46</code> (<code>%PDF</code>). File palsu ditolak <strong>HTTP 415</strong>.</p>
  </div>
  <div class="concept-card amber">
    <div class="c-code">V5 • 5.3.2</div>
    <div class="c-title">Proteksi Jalur Penyimpanan (UUID v4)</div>
    <p class="c-body"><strong>Ancaman:</strong> <em>Path Traversal</em> (nama file <code>../../config.js</code>) atau menebak URL berkas peserta lain.<br/><strong>Solusi:</strong> Nama file mentah dari pengguna dibuang total dan diganti otomatis dengan <strong>UUID v4 acak</strong>: <code>doc-&lt;uuid&gt;.pdf</code>.</p>
  </div>
  <div class="concept-card amber">
    <div class="c-code">V5 • 5.3.1 &amp; V3 • 3.2.1</div>
    <div class="c-title">Cegah Eksekusi &amp; Unduhan Aman</div>
    <p class="c-body"><strong>Ancaman:</strong> Browser mengeksekusi file unggahan di konteks origin website.<br/><strong>Solusi:</strong> Endpoint <code>/api/proposals/[id]/document?download=true</code> &amp; <code>/uploads/*</code> mengirim <code>Content-Disposition: attachment</code> dan <code>X-Content-Type-Options: nosniff</code>.</p>
  </div>
</div>

<h3>Bedah File Kode Aktual Domain V5 Level 1</h3>
${codeBlock('src/lib/security/storage.ts & src/app/api/proposals/[id]/document/route.ts', 'storage.ts Baris 30–98 • document/route.ts Baris 136–144', SNIPPET_STORAGE)}

<div class="explain-box">
  <div class="explain-title">Apa Isi File Ini &amp; Cara Menjelaskannya ke Dosen?</div>
  <ul>
    <li><strong><code>validatePdfFile()</code> (<code>storage.ts</code> baris 30–79):</strong> Berfungsi sebagai "mesin X-ray" berkas proposal. Meski penyerang mengubah nama file XML berbahaya menjadi <code>palsu.pdf</code>, baris 66–72 membaca 4 byte mentah pertama file. Karena bukan <code>%PDF</code> (<code>0x25 0x50 0x44 0x46</code>), server langsung melempar <code>FileValidationError</code> berstatus <strong>HTTP 415</strong>.</li>
    <li><strong><code>safeFileName = doc-\${crypto.randomUUID()}.pdf</code> (<code>storage.ts</code> baris 98):</strong> Memastikan nama file asli dari pengguna tidak pernah dipakai membentuk path di server (memenuhi <strong>5.3.2</strong>).</li>
    <li><strong><code>document/route.ts</code> (baris 136–144) &amp; <code>next.config.ts</code> (baris 69–84):</strong> Memaksa browser mengunduh berkas sebagai lampiran (<code>Content-Disposition: attachment</code>) dan melarang menebak tipe konten (<code>nosniff</code>), serta menyamarkan metadata PDF pengusul (<em>Double-Blind Review</em>) saat diakses Reviewer.</li>
  </ul>
</div>

<div class="script-box">
  <div class="script-title">Script Paparan Domain V5 &amp; Demo Uji Otomatis Penutup (Siap Ucap • Menit 11:00 – 13:00)</div>
  <p><span class="cue">AKSI 1</span> Buka <code>src/lib/security/storage.ts</code> baris 30–98 di VS Code.</p>
  <p class="spoken">
    &ldquo;Terakhir, <strong>Domain V5 Level 1: Penanganan Berkas</strong> pada fitur unggah dan unduh proposal PDF. Di file <code>src/lib/security/storage.ts</code> baris 30–79, server membatasi ukuran maksimal <strong>10 MB (5.2.1)</strong>, menolak format XML/DOCX untuk mencegah XXE (<strong>1.5.1</strong>), dan memeriksa <strong>4 byte pertama <em>magic bytes</em> <code>%PDF</code> (5.2.2 L1)</strong> sehingga berkas XML yang diganti ekstensinya menjadi <code>.pdf</code> langsung ditolak <strong>HTTP 415</strong>. Kemudian di baris 98, nama file diganti otomatis memakai <strong>UUID v4 acak (5.3.2)</strong> untuk mencegah Path Traversal. Saat berkas diunduh melalui <code>document/route.ts</code>, server menyertakan <code>Content-Disposition: attachment</code> dan <code>nosniff</code> (<strong>5.3.1 &amp; 3.2.1</strong>).&rdquo;
  </p>
  <p class="spoken">
    &ldquo;Sebagai penutup, seluruh kontrol V1, V2, V3, V5 Level 1, dan RBAC telah kami rangkum dalam laporan audit DOCX dengan 10 screenshot bukti valid (24/24 uji live HTTPS + 9 suite otomatis = <strong>131/131 PASS</strong>). Sekarang saya jalankan suite verifikasi OWASP ASVS Level 1 secara langsung di terminal.&rdquo;
  </p>
  <p><span class="cue">AKSI 2</span> Jalankan perintah di bawah di PowerShell dan tunjukkan hasil <code>11 Passed, 0 Failed</code>.</p>
</div>

<div class="demo-box">
  <div class="demo-title">Simulasi Live Penutup — Eksekusi Suite Verifikasi OWASP ASVS L1</div>
  <pre>npx tsx tests/test-owasp-asvs-l1.ts</pre>
  <div class="demo-expect">Hasil Aktual: Hasil Verifikasi OWASP ASVS L1: 11 Passed, 0 Failed (memverifikasi SQLi, Mass Assignment, Switch-Role, Default Deny, Proxy CORS/CSRF, Anti-COI Kaprodi, Workflow Step Lock 409, Cookie __Secure-, HSTS, Brute-Force 429, &amp; UUID v4).</div>
</div>

<!-- ==================== BAB 7: BANK Q&A DOSEN ==================== -->
<div class="page-break"></div>
<h2><span class="tag">BAB 7 • Q&amp;A DEFENSE</span> Bank Jawaban Cepat untuk Pertanyaan Dosen</h2>
<p>
  Bagian ini disiapkan sebagai pegangan saat sesi tanya jawab. Setiap jawaban langsung merujuk pada standar di folder <code>Materi/</code> dan implementasi file aktual pada proyek.
</p>

<div class="qa-item">
  <div class="qa-q">1. Kenapa tidak memasang Antivirus ClamAV atau deteksi Zip Bomb pada fitur upload?</div>
  <p class="qa-a">
    Sesuai materi <code>Security Req - V5 - File Handling.pdf</code> halaman 2–3, pemindaian antivirus (<code>5.4.3</code>) dan pencegahan Zip Bomb (<code>5.2.3</code>) adalah persyaratan <strong>V5 Level 2</strong>. Target proyek ini adalah <strong>OWASP ASVS Level 1</strong> (<code>5.2.1</code>, <code>5.2.2 L1</code>, <code>5.3.1</code>, <code>5.3.2</code>) ditambah <code>1.5.1</code>, sehingga kami melarang format arsip/XML (<code>.zip</code>, <code>.docx</code>, <code>.xlsx</code>) dan hanya menerima berkas PDF yang lolos cek <em>magic bytes</em> <code>%PDF</code>.
  </p>
</div>

<div class="qa-item">
  <div class="qa-q">2. Kalau penyerang mematikan JavaScript atau mengubah HTML form di Inspect Element, apakah validasinya tembus?</div>
  <p class="qa-a">
    Tidak. Validasi di frontend hanya untuk membantu pengguna (UX). Seluruh validasi penentu keputusan dilakukan di <strong>server (V2 2.2.2)</strong> melalui Zod <code>.strict()</code> pada <code>register/route.ts</code>, <code>authSchemas.ts</code>, pencocokan <code>MASTER_SDM_SIAKAD</code>, dan <code>requireRole()</code> terhadap tabel <code>user_roles</code> di PostgreSQL—seperti yang sudah dibuktikan lewat <code>curl.exe</code> tanpa browser.
  </p>
</div>

<div class="qa-item">
  <div class="qa-q">3. Kenapa Rate Limiting (429) tidak langsung menonaktifkan akun (<code>is_active = false</code>) di database?</div>
  <p class="qa-a">
    Untuk mencegah serangan <strong>Account Lockout DoS</strong>, yaitu penyerang sengaja mengetik sandi salah 6x pada akun Direktur agar Direktur terkunci permanen. Di <code>rate-limit.ts</code>, kami memblokir sementara 15 menit per kombinasi <strong>IP + identifier</strong> yang persisten di tabel <code>audit_logs</code> PostgreSQL (mengembalikan <code>HTTP 429</code> + <code>Retry-After</code>) tanpa mematikan status akun asli.
  </p>
</div>

<div class="qa-item">
  <div class="qa-q">4. Cookie memakai prefiks <code>__Secure-</code> yang wajib HTTPS, kenapa di <code>http://localhost:3000</code> tetap bisa login?</div>
  <p class="qa-a">
    Di <code>src/lib/auth/session.ts</code> baris 17–34, fungsi <code>getSessionCookieName()</code> dan <code>getSessionCookieOptions()</code> mengecek <code>process.env.NODE_ENV === 'production'</code>. Pada produksi HTTPS (Vercel) otomatis aktif <code>__Secure-session_token</code> + <code>Secure</code>, sedangkan saat development lokal (<code>http://localhost</code>) otomatis memakai <code>session_token</code> agar pengujian lokal berjalan mulus tanpa menurunkan keamanan produksi.
  </p>
</div>

<div class="qa-item">
  <div class="qa-q">5. Bagaimana cara membuktikan tidak ada <code>eval()</code>, perintah OS, atau SQL mentah di seluruh kode?</div>
  <p class="qa-a">
    Selain 100% kueri memakai Prisma ORM, kami menjalankan skrip pemindai statis (SAST) di <code>scripts/test-v1-v2-validation.ts</code> yang memindai seluruh berkas <code>.ts</code>/<code>.tsx</code> pada folder <code>src/</code> dan memastikan <strong>0 kemunculan</strong> <code>$queryRawUnsafe</code>, <code>eval()</code>, <code>new Function()</code>, maupun <code>child_process</code> (<code>exec</code>/<code>spawn</code>).
  </p>
</div>

<div class="qa-item">
  <div class="qa-q">6. Apa yang terjadi jika peran seorang Kaprodi dicabut oleh Sekretaris PPM saat ia masih login di tab lain?</div>
  <p class="qa-a">
    Endpoint <code>PATCH /api/admin/users/[id]</code> memanggil <code>invalidateUserSessions(id)</code> di <code>session.ts</code> yang langsung menghapus seluruh rekaman sesi pengguna tersebut di tabel <code>sessions</code> PostgreSQL. Pada permintaan berikutnya (<code>/api/auth/me</code>), server langsung membalas <strong>HTTP 401</strong> dan mengeluarkannya seketika (terverifikasi pada <code>LIVE-14</code>).
  </p>
</div>

<div class="qa-item">
  <div class="qa-q">7. Mengapa Anti-CSRF tidak hanya mengandalkan <code>SameSite=Lax</code> saja?</div>
  <p class="qa-a">
    Kami menerapkan pertahanan berlapis (<em>Defense-in-Depth</em>) di <code>src/proxy.ts</code>: selain cookie <code>SameSite=Lax</code>, setiap aksi mutasi wajib metode <code>POST</code>/<code>PATCH</code> (<strong>3.5.3</strong>), divalidasi header <code>Origin</code> (<strong>3.5.2</strong>), <code>Referer</code>, <code>Sec-Fetch-Site: cross-site</code> (<strong>3.5.1</strong>), dan wajib <code>Content-Type: application/json</code> atau <code>multipart/form-data</code> (menolak <code>form-urlencoded</code> dengan <strong>HTTP 415</strong>).
  </p>
</div>

<div class="script-box">
  <div class="script-title">Naskah Penutup (Siap Ucap • Menit 13:00 – 13:30)</div>
  <p class="spoken">
    &ldquo;Demikian paparan saya mengenai penerapan keamanan <strong>OWASP ASVS Level 1 (Domain V1, V2, V3, dan V5)</strong> pada website SIM-PKM Poltek SSN, mulai dari mekanisme masuk sistem, pengelolaan kewenangan 8 peran dan peran ganda, isolasi pekerjaan di dasbor, hingga pengamanan berkas PDF. Seluruh kontrol telah terbukti berjalan pada server produksi HTTPS dengan tingkat kelulusan <strong>100% (131/131 pengujian)</strong>. Terima kasih atas perhatian Bapak/Ibu dosen, saya siap menerima pertanyaan.&rdquo;
  </p>
</div>

</body>
</html>`;

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'simpkm-pdf-v2-'));
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: 'new',
      userDataDir: tmpDir,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    await page.pdf({
      path: OUT_PDF,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      margin: { top: '15mm', bottom: '15mm', left: '14mm', right: '14mm' },
      headerTemplate: `
        <div style="width:100%;font-family:Segoe UI,Calibri,Arial,sans-serif;font-size:7.4pt;color:#64748B;padding:0 14mm;display:flex;justify-content:space-between;">
          <span>SIM-PKM POLTEK SSN • PANDUAN BEDAH KODE &amp; SCRIPT PAPARAN OWASP ASVS L1</span>
          <span>https://draf-pkm.vercel.app</span>
        </div>`,
      footerTemplate: `
        <div style="width:100%;font-family:Segoe UI,Calibri,Arial,sans-serif;font-size:7.4pt;color:#64748B;padding:0 14mm;display:flex;justify-content:space-between;">
          <span>Keamanan Pemrograman • Domain V1, V2, V3, V5 L1 &amp; Mekanisme Hak Akses</span>
          <span>Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span></span>
        </div>`,
    });
    const sizeKb = (fs.statSync(OUT_PDF).size / 1024).toFixed(1);
    console.log(`SUKSES: PDF Paparan Rekonstruksi dibuat di ${OUT_PDF} (${sizeKb} KB)`);
  } finally {
    if (browser) await browser.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Abaikan lock sementara Windows
    }
  }
}

main().catch((err) => {
  console.error('Gagal membuat PDF:', err);
  process.exit(1);
});
