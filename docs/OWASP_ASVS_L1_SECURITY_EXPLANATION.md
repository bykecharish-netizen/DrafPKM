# Penjelasan Arsitektur & Penerapan Keamanan OWASP ASVS Level 1 — SIM-PKM Poltek SSN

Dokumen ini menjelaskan secara rinci, terstruktur, dan mudah dipahami seluruh kontrol keamanan **OWASP ASVS (Application Security Verification Standard) Level 1** yang benar-benar terpasang pada aplikasi **SIM-PKM Poltek SSN**, mencakup **apa yang dilakukan di kode** dan **untuk apa kontrol tersebut diterapkan (ancaman apa yang dicegah)**.

---

## Gambaran Umum Pertahanan Berlapis (*Defense-in-Depth*)

Aplikasi ini tidak bergantung pada satu pengaman saja (misalnya hanya menyembunyikan tombol di tampilan). Setiap permintaan pengguna melewati **6 lapisan pertahanan di sisi server**:

```mermaid
flowchart TD
    U["Pengguna / Browser"] --> L1["Lapisan 1: HTTP Headers (next.config.ts)\nHSTS, nosniff, X-Frame-Options, no-store"]
    L1 --> L2["Lapisan 2: Server Boundary Guard (src/proxy.ts)\nCORS Allowlist, Anti-CSRF, Cek Cookie Sesi"]
    L2 --> L3["Lapisan 3: Validasi Input Ketat (Zod .strict())\nAllowlist Format, Anti-Mass Assignment, Anti-XSS"]
    L3 --> L4["Lapisan 4: Autentikasi & Sesi (bcrypt, CSPRNG, Idle Timeout)\nAnti-Enumerasi, Rate Limit, Terminasi Sesi Instan"]
    L4 --> L5["Lapisan 5: Otorisasi & Bisnis (RBAC, ScopeFilter, COI Guard)\nDefault Deny 403, Anti-IDOR, Anti-COI, Step Lock"]
    L5 --> L6["Lapisan 6: Database & Audit (Prisma ORM + audit_logs)\nParameterized Query Anti-SQLi & Jejak Audit Permanen"]
```

---

## 1. V1 — Encoding & Sanitasi Data (Mencegah Injeksi Skrip & Kueri)

### 1.1 Output Encoding & Sanitasi Anti-XSS (`1.2.1`, `3.2.2`)
- **Apa yang dilakukan:**
  - Seluruh tampilan antarmuka (`LoginForm.tsx`, `RegisterForm.tsx`, `RoleSwitcher.tsx`, `dashboard/page.tsx`) merender nama pengguna, judul proposal, badge peran, dan pesan error menggunakan mekanisme *auto-escaping* JSX React—dengan **0 penggunaan** `dangerouslySetInnerHTML` maupun `innerHTML`.
  - Di sisi server, [sanitization.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/security/sanitization.ts) menyaring input teks murni (`sanitizePlainText`) dengan menghapus seluruh tag HTML berbahaya (`<script>`, `<iframe>`, `<svg>`, `onerror=...`) dan menyaring catatan kaya teks (`sanitizeHtml`) hanya untuk tag aman dalam daftar putih (*allowlist*).
- **Untuk apa dilakukan:**
  Mencegah serangan **Cross-Site Scripting (XSS)**, yaitu ketika penyerang menyisipkan kode JavaScript ke dalam judul proposal atau catatan telaah agar dieksekusi di peramban Kaprodi/Admin untuk mencuri data atau mengambil alih sesi.

### 1.2 Parameterized Queries (`1.2.4`)
- **Apa yang dilakukan:**
  - Seluruh kueri basis data (login, registrasi, pencarian pengguna, pembacaan proposal, pembaruan peran) menggunakan **Prisma ORM** (*prepared statements* / parameter terikat), dengan **0 penggunaan** `$queryRaw` atau penggabungan string SQL manual.
- **Untuk apa dilakukan:**
  Mencegah **SQL Injection (SQLi)**—misalnya penyerang mengetikkan `' OR '1'='1` di kolom NIP/NPM untuk membobol login tanpa mengetahui kata sandi atau mencuri seluruh isi tabel `users`.

### 1.3 Safe JSON Serialization & Larangan `eval()` (`1.2.3`, `1.3.2`)
- **Apa yang dilakukan:**
  - Seluruh endpoint API membentuk respons JSON menggunakan `NextResponse.json(...)` standar Next.js dan memiliki **0 penggunaan** `eval()` maupun `new Function()`.
- **Untuk apa dilakukan:**
  Mencegah kerusakan struktur JSON (*JSON Injection*) dan eksekusi kode arbitrer di server (*Remote Code Execution / Code Injection*).

### 1.4 Validasi URL Aman (`1.2.2`)
- **Apa yang dilakukan:**
  - Fungsi `isSafeUrl()` di [sanitization.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/security/sanitization.ts) memblokir protokol `javascript:`, `data:`, `vbscript:`, `file:`, serta karakter `..` (*path traversal*), dan hanya mengizinkan `https://` atau path internal `/api/` dan `/uploads/`.
- **Untuk apa dilakukan:**
  Mencegah tautan dokumen palsu yang menjalankan skrip berbahaya saat diklik maupun upaya membaca berkas sistem server lewat `../../etc/passwd`.

---

## 2. V2 — Validasi Input & Penguncian Alur Kerja

### 2.1 Server-Side Allowlist & Anti-Mass Assignment (`2.1.1`, `2.2.1`, `2.2.2`)
- **Apa yang dilakukan:**
  - Seluruh input API divalidasi di server memakai skema **Zod `.strict()`** ([authSchemas.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/validation/authSchemas.ts), [dto.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/rbac/dto.ts), [register/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/auth/register/route.ts), [users/profile/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/users/profile/route.ts)) dan didokumentasikan di [VALIDATION_RULES.md](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/docs/VALIDATION_RULES.md).
  - Format identitas dikunci ke regex NIP/NPM numerik atau email resmi (`IDENTIFIER_REGEX`), daftar peran dikunci ke 8 nilai resmi `ALLOWED_ROLES`, dan saat registrasi sistem mencocokkan NIP/NPM dengan `MASTER_SDM_SIAKAD` ([profileService.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/services/profileService.ts)) sehingga peran ditentukan server, bukan pilihan bebas pengguna.
- **Untuk apa dilakukan:**
  Mencegah **Mass Assignment / Privilege Escalation**. Tanpa `.strict()`, penyerang bisa memodifikasi payload HTTP registrasi atau edit profil dengan menyisipkan `"role": "ADMIN"` atau `"prodi": "Lain"` untuk menaikkan hak aksesnya sendiri secara diam-diam.

### 2.2 Penguncian Urutan Alur Kerja / *No Skipping Steps* (`2.3.1`)
- **Apa yang dilakukan:**
  - Gerbang [src/proxy.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/proxy.ts) memblokir akses langsung ke `/dashboard` dan seluruh API terproteksi (`/api/proposals`, `/api/reviews`, `/api/users`, `/api/admin`, `/api/auth/switch-role`) tanpa sesi login sah.
  - Akun baru otomatis berstatus `PENDING_VERIFICATION` dan ditolak login (`403`) hingga diverifikasi (`VERIFIED`) oleh Sekretaris PPM.
  - Transisi status proposal dikunci: Validasi CPL ([validate-cpl/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/proposals/%5Bid%5D/validate-cpl/route.ts)) hanya sah pada status `MENUNGGU_VALIDASI_PRODI` (`409` jika selain itu); unggah revisi ([revision/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/proposals/%5Bid%5D/revision/route.ts)) ditolak (`403`) jika skor `>= 60`; penetapan pendanaan reguler ([approve-funding/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/proposals/%5Bid%5D/approve-funding/route.ts)) menolak berkas `DRAFT`/`MENUNGGU_VALIDASI_PRODI` (`409`), sedangkan jalur khusus Direktur (`/bypass-assign`) mewajibkan alasan kebijakan tertulis minimal 10 karakter.
- **Untuk apa dilakukan:**
  Mencegah **Workflow Bypass**, yaitu celah ketika pengguna melompati tahap validasi akademik atau persetujuan dengan cara menembak URL API tahap akhir secara langsung.

---

## 3. V3 — Keamanan Cookie, HTTP Headers, CORS, & Anti-CSRF

### 3.1 Cookie Sesi Aman (`3.3.1`)
- **Apa yang dilakukan:**
  - Di [session.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/auth/session.ts), cookie sesi disetel dengan atribut `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=1800`, `Secure` (aktif saat `NODE_ENV === 'production'`), serta prefiks `__Secure-session_token` pada lingkungan produksi HTTPS (dengan fallback `session_token` pada `http://localhost` agar pengujian lokal tetap lancar).
- **Untuk apa dilakukan:**
  - **`HttpOnly`:** Melindungi token sesi agar tidak dapat dibaca oleh JavaScript (`document.cookie`) meskipun terjadi celah XSS.
  - **`Secure` & `__Secure-`:** Memastikan cookie hanya dikirim melalui jalur terenkripsi HTTPS dan tidak bisa ditimpa oleh domain HTTP tak aman (*cookie tossing*).
  - **`SameSite=Lax`:** Mencegah browser mengirimkan cookie sesi secara otomatis pada permintaan lintas situs berbahaya (lapisan pertama anti-CSRF).

### 3.2 Header HSTS, Anti-Clickjacking, Anti-Sniffing, & No-Cache (`3.4.1`, `V7`)
- **Apa yang dilakukan:**
  - Konfigurasi [next.config.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/next.config.ts) memasang:
    - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (aktif di production/HTTPS)
    - `X-Frame-Options: DENY`
    - `X-Content-Type-Options: nosniff`
    - `Referrer-Policy: strict-origin-when-cross-origin`
    - `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` pada `/api/*` dan `/dashboard*`
- **Untuk apa dilakukan:**
  - **HSTS:** Memaksa browser selalu terhubung lewat HTTPS selama 1 tahun sehingga mencegah serangan penyadapan *Man-in-the-Middle / SSL Stripping*.
  - **`X-Frame-Options: DENY`:** Mencegah *Clickjacking* (halaman SIM-PKM disematkan dalam `<iframe>` transparan di situs jebakan agar pimpinan tanpa sadar mengklik tombol *Approve*).
  - **`nosniff`:** Mencegah browser menebak tipe konten file (misal mengeksekusi berkas unggahan sebagai skrip HTML/JS).
  - **`Cache-Control: no-store`:** Mencegah data sensitif di dasbor tetap muncul saat tombol *Back* browser ditekan pada komputer bersama/laboratorium setelah logout.

### 3.3 Pembatasan CORS Allowlist & Anti-CSRF (`3.4.2`, `3.5.1–3.5.3`)
- **Apa yang dilakukan:**
  - Seluruh aksi pengubah data (login, register, logout, pindah peran, validasi, penilaian, persetujuan, manajemen user) **hanya menggunakan `POST` atau `PATCH`** (tidak pernah `GET`).
  - [src/proxy.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/proxy.ts) memeriksa header `Origin` terhadap *allowlist* origin tepercaya (same-origin + domain aplikasi, **tanpa wildcard `*`**), menolak origin asing dengan `403`, menolak `Sec-Fetch-Site: cross-site` pada metode mutasi dengan `403`, serta menolak *simple-request* CSRF (`application/x-www-form-urlencoded` / `text/plain`) dengan `415`.
- **Untuk apa dilakukan:**
  Mencegah **Cross-Site Request Forgery (CSRF)** dan pencurian data lintas domain—misalnya saat Kaprodi atau Direktur sedang login di SIM-PKM lalu membuka tautan situs luar, situs luar tersebut tidak bisa diam-diam mengirim permintaan persetujuan proposal atau membaca data API atas nama korban.

---

## 4. V5 Level 1 — Keamanan Unggah & Unduh Berkas PDF

- **Apa yang dilakukan:**
  - [storage.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/security/storage.ts) membatasi ukuran maksimal berkas **10 MB**, memeriksa ekstensi `.pdf`, memeriksa MIME `application/pdf`, dan memvalidasi **4 byte pertama (*magic bytes*) `%PDF` (`0x25 0x50 0x44 0x46`)**.
  - Nama berkas asli pengguna dibuang dan diganti dengan nama acak **UUID v4** (`doc-<uuid>.pdf`) agar aman dari *path traversal* dan tidak bisa ditebak.
  - Unduhan berkas melalui [document/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/proposals/%5Bid%5D/document/route.ts) (`?download=true`) dan rute `/uploads/:path*` ([next.config.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/next.config.ts)) menyertakan header `Content-Disposition: attachment` dan `X-Content-Type-Options: nosniff`, serta token unduhan bertanda tangan HMAC-SHA256 (`documentService.ts`).
- **Untuk apa dilakukan:**
  Mencegah unggahan skrip berbahaya/malware yang disamarkan dengan ekstensi `.pdf`, mencegah serangan **XXE (XML External Entity)** lewat berkas `.xml`/`.docx` palsu, mencegah akses tidak sah lewat tebakan nama file, serta memaksa browser mengunduh berkas secara aman alih-alih mengeksekusinya secara langsung (*inline execution*).

---

## 5. V6 — Keamanan Autentikasi

- **Apa yang dilakukan:**
  - **Hashing Satu Arah (`bcrypt` cost 12):** Kata sandi di-hash dengan salt unik di [password.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/auth/password.ts) (tidak pernah disimpan sebagai teks polos) disertai kebijakan minimal 8 karakter, larangan sandi bocor/umum (`COMMON_PASSWORD_BLACKLIST`), dan larangan sandi yang sama/mengandung NIP/NPM.
  - **Anti-Enumerasi Akun:** [login/route.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/app/api/auth/login/route.ts) selalu mengembalikan pesan seragam `NIP/NPM atau kata sandi salah` (`401`) baik saat akun tidak ada maupun sandi keliru.
  - **Anti-Brute Force Rate Limiting:** [rate-limit.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/auth/rate-limit.ts) membatasi maksimal **5 kegagalan per 15 menit** per kombinasi IP + NIP/NPM (memblokir dengan `429` tanpa mengunci akun secara permanen di database).
  - **Pengesahan Digital Internal (*Re-Authentication*):** Aksi krusial (Validasi CPL Kaprodi, Penguncian Nilai Reviewer, Persetujuan Kapus PPM, Penetapan Pendanaan Direktur) mewajibkan konfirmasi ulang kata sandi akun.
- **Untuk apa dilakukan:**
  Melindungi kredensial bila basis data bocor, mencegah penyerang memetakan daftar NIP/NPM aktif, menghentikan penebakan sandi otomatis (*brute-force / credential stuffing*), serta mencegah penyalahgunaan komputer yang ditinggal dalam kondisi login.

---

## 6. V7 — Manajemen Sesi Aman

- **Apa yang dilakukan:**
  - **Token Acak Berentropi Tinggi & Hash di DB:** [session.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/auth/session.ts) membangkitkan token **256-bit** (`crypto.randomBytes(32)`) dan hanya menyimpan **hash SHA-256** (`token_hash`) di tabel `sessions`.
  - **Regenerasi Sesi Saat Login:** Setiap login menerbitkan token baru untuk mencegah *Session Fixation*.
  - **Idle Timeout 30 Menit:** Sesi yang tidak aktif > 30 menit otomatis ditolak (`401`) dan dihapus dari server.
  - **Pemutusan Sesi Instan (*Immediate Revocation*):** Saat logout (`POST /api/auth/logout`), akun dinonaktifkan, atau peran diubah/dicabut oleh Sekretaris PPM (`PATCH /api/admin/users/[id]`), fungsi `invalidateUserSessions()` langsung menghapus seluruh sesi aktif pengguna tersebut di server.
- **Untuk apa dilakukan:**
  Mencegah **Session Hijacking** (token tidak bisa ditebak dan tidak berguna meski tabel `sessions` bocor), membatasi dampak sesi yang lupa di-logout, dan memastikan pencabutan jabatan (misalnya pergantian Kaprodi) langsung memutus hak akses detik itu juga.

---

## 7. V8 — Kontrol Akses (RBAC, Isolasi Data, Anti-COI, & Jejak Audit)

- **Apa yang dilakukan:**
  - **Prinsip *Default Deny* (`403 Forbidden`):** Setiap endpoint terproteksi memanggil `requireRole()` ([requireRole.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/rbac/requireRole.ts)) yang memverifikasi silang `session.active_role` terhadap kepemilikan sah di tabel `user_roles` serta daftar peran yang diizinkan pada endpoint tersebut.
  - **Isolasi Baris Data (*Row-Level Scope*):** [scopeFilter.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/rbac/scopeFilter.ts) menyuntikkan filter `WHERE` di sisi server sesuai peran aktif (`PENGUSUL` hanya melihat berkas timnya, `KAPRODI` hanya melihat berkas prodinya, `REVIEWER` hanya melihat berkas yang ditugaskan kepadanya).
  - **Anti-Konflik Kepentingan (Anti-COI) & Filter 3 Syarat Pereviu:** [coiGuard.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/rbac/coiGuard.ts) memblokir (`403`) Reviewer maupun Kaprodi jika ID/NIP-nya tercatat sebagai Ketua atau Anggota/Pembimbing pada usulan terkait. Penugasan Pereviu juga disaring otomatis di server dengan 3 syarat sekaligus: peran `REVIEWER` & status `AKTIF` (mengecualikan `TUGAS_BELAJAR`/`NONAKTIF`), `kelompok_keilmuan` cocok, dan bebas COI.
  - **Sanitasi Output DTO (*Anti-BOPLA* & *Double-Blind Review*):** [dto.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/rbac/dto.ts) menyembunyikan `password_hash` dari semua respons API, menyamarkan identitas pengusul saat `REVIEWER` menilai tahap `PROPOSAL`, serta mengisolasi skor antar-Reviewer.
  - **Audit Trail Permanen:** [audit.ts](file:///c:/SEMESTER%205/KEAMANAN%20PEMROGRAMAN/AplikasiKeamananPemrograman/src/lib/security/audit.ts) mencatat seluruh aksi login, pergantian peran, persetujuan, dan percobaan pelanggaran (`403`/`401`/`429`) ke tabel `audit_logs` lengkap dengan sanitasi anti-*Log Injection* (CWE-117).
- **Untuk apa dilakukan:**
  Mencegah **IDOR / BOLA** (pengguna mengganti ID proposal di URL untuk mengintip atau menyetujui proposal prodi/tim lain), mencegah **Privilege Escalation** horizontal maupun vertikal, menjaga objektivitas seleksi akademik bebas konflik kepentingan, dan menyediakan bukti forensik (*non-repudiation*) untuk setiap keputusan di sistem.
