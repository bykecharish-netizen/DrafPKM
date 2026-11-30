# Dokumentasi Aturan Validasi Input & Kontrol Keamanan Server (OWASP ASVS 2.1.1)

Dokumen ini merupakan inventarisasi resmi seluruh aturan validasi sisi server (*server-side allowlist*), pembatasan tipe media, sanitasi, dan kebijakan keamanan HTTP yang terpasang secara aktual pada kode sumber **SIM-PKM Poltek SSN**.

---

## 1. Skema Validasi Autentikasi & Peran

Sumber kode: `src/lib/validation/authSchemas.ts`, `src/app/api/auth/register/route.ts`, `src/lib/auth/password.ts`

### 1.1 Login (`POST /api/auth/login` — `loginSchema` `.strict()`)
| Field | Tipe & Batas | Aturan Allowlist / Regex | Perilaku Penolakan |
| :--- | :--- | :--- | :--- |
| `identifier` | `string` (trim, 3–100 karakter) | `IDENTIFIER_REGEX`: `/^(?:[0-9]{3,20}\|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/` (NIP/NPM numerik 3–20 digit atau email valid; menolak kutip, `<`, `>`, spasi) | `401` pesan seragam (`NIP/NPM atau kata sandi salah`) untuk mencegah enumerasi akun |
| `password` | `string` (8–128 karakter) | Diverifikasi terhadap hash `bcrypt` (cost 12) | `401` pesan seragam + *rate limit* maks 5 gagal / 15 menit (`429`) |
| *Field tambahan* | Ditolak (`.strict()`) | Menolak injeksi field seperti `role`, `is_admin`, `is_active` | `401` (anti-enumerasi & anti-Mass Assignment) |

### 1.2 Registrasi (`POST /api/auth/register` — `registerSchema` `.strict()`)
| Field | Tipe & Batas | Aturan Allowlist / Validasi |
| :--- | :--- | :--- |
| `nip_npm` | `string` (trim, 5–30 karakter) | Wajib terdaftar di `MASTER_SDM_SIAKAD` (`src/services/profileService.ts`); peran diprovision otomatis oleh server |
| `email` | `string` (trim, format email, maks 100 karakter) | Wajib unik |
| `password` | `string` (8–128 karakter) | Divalidasi oleh `validatePassword()`: min 8 karakter, bukan sandi umum/bocor (`COMMON_PASSWORD_BLACKLIST`), tidak boleh sama/mengandung `nip_npm` |
| `no_hp` | `string` opsional | Regex `/^(08\|\+628)[0-9]{8,12}$/` atau string kosong |
| `role_type` | `enum` opsional | `['TARUNA', 'DOSEN_PENGUSUL', 'REVIEWER', 'KAPRODI']`; diverifikasi terhadap `entity_type` & `allowed_roles` Master SDM (Taruna dilarang mengklaim peran struktural -> `403`) |
| `nama_lengkap`, `gelar`, `prodi`, `kelompok_keilmuan`, `kelas` | `string` opsional | Ditimpa oleh data resmi Master SDM / Siakad (`verifiedMaster`) |
| *Field tambahan* | Ditolak (`.strict()`) | Menolak `role`, `is_active`, `verification_status`, `password_hash` -> `400` |

### 1.3 Perpindahan Peran (`POST /api/auth/switch-role` — `switchRoleSchema` `.strict()`)
| Field | Aturan Allowlist | Validasi Otorisasi Server |
| :--- | :--- | :--- |
| `targetRole` | `ALLOWED_ROLES`: `['PENGUSUL', 'KAPRODI', 'KA_PPM', 'REVIEWER', 'DIREKTUR', 'ADMIN', 'STAF_PPM', 'SEKRETARIS_PPM']` | Wajib terdaftar pada tabel `user_roles` untuk `session.user.id`; jika tidak -> `403 Forbidden` + audit log `SWITCH_ROLE_FORBIDDEN` |

---

## 2. Skema Validasi Profil & Manajemen Akun

### 2.1 Pembaruan Profil Mandiri (`PATCH /api/users/profile` — `updateProfileSchema` `.strict()`)
- **Hanya mengizinkan field `no_hp`** dengan regex `/^(08|\+628|628)[0-9]{8,12}$/`.
- Seluruh atribut akademik/identitas (`nip_npm`, `nama_lengkap`, `gelar`, `jabatan`, `prodi`, `kelompok_keilmuan`, `roles`) bersifat **read-only** dan ditolak dengan `400` oleh `.strict()`.

### 2.2 Manajemen Akun & Peran Sekretaris PPM / Admin (`PATCH /api/admin/users/[id]` — `adminManageUserSchema` `.strict()`)
Sumber kode: `src/lib/rbac/dto.ts`
| Field (Opsional) | Aturan Allowlist |
| :--- | :--- |
| `verification_status` | `['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED']` |
| `availability_status` | `['AKTIF', 'TUGAS_BELAJAR', 'NONAKTIF']` |
| `kelompok_keilmuan`, `jabatan`, `prodi` | `string` (trim, 2–150 karakter) atau `null`; disanitasi via `sanitizePlainText()` |
| `is_active` | `boolean` |
| `roles` | Array `enum Role` (minimal 1 peran); perubahan peran otomatis memutus sesi aktif pengguna terkait (`invalidateUserSessions`) |
| *Field sensitif* | Ditolak (`.strict()`) — misal `password_hash`, `nip_npm` -> `400` |

---

## 3. Skema Validasi Proposal, Penilaian, & Pengesahan

Sumber kode: `src/lib/rbac/dto.ts`, `src/app/api/proposals/**`, `src/app/api/reviews/[proposalId]/route.ts`

- **`createProposalSchema` (`.strict()`)**: `judul` (5–500 karakter, `sanitizePlainText`), `skema` (min 2 karakter), `prodi` (min 2 karakter; di-override dari sesi server), `kelompok_keilmuan` (opsional, 2–150 karakter), `file_url` (wajib lulus `isSafeUrl()`), `anggota_ids` (opsional).
- **`uploadRevisionSchema` (`.strict()`)**: `file_url` (`isSafeUrl`), `catatan_revisi` (maks 1000 karakter, `sanitizePlainText`). Hanya diizinkan jika `status === 'REVISI'` dan `skor_rata_rata < 60` (skor `>= 60` -> `403`).
- **`assignReviewersSchema` (`.strict()`)**: `assignments` (1–3 item, `reviewer_slot` integer `1..3`, unik, lolos filter 3 syarat server: peran `REVIEWER` + `AKTIF`, `kelompok_keilmuan` cocok, & bebas COI).
- **`submitReviewSchema` (`.strict()`)**: `skor` (`0..100`), `catatan` (5–5000 karakter, `sanitizeHtml`), `is_locked` (`boolean`; penguncian wajib konfirmasi password).
- **`kapusApprovalSchema` (`.strict()`)**: `decision` (`['APPROVE_MONEV', 'FORWARD_DIREKTUR', 'RETURN_REVISION']`), `catatan` (maks 1500 karakter), `password` (wajib).
- **`directorBypassSchema` (`.strict()`)**: `alasan_bypass` (10–2000 karakter wajib tertulis untuk audit log).

---

## 4. Validasi Berkas Unggah/Unduh (OWASP ASVS V5 Level 1)

Sumber kode: `src/lib/security/storage.ts`, `src/lib/security/sanitization.ts`, `src/app/api/proposals/[id]/document/route.ts`, `next.config.ts`

- **Ukuran Maksimal:** 10 MB (`10 * 1024 * 1024` byte).
- **Ekstensi & MIME Allowlist:** Hanya `.pdf` dan `application/pdf` (format `.xml`, `.docx`, `.xlsx`, `.txt`, dll. ditolak dengan `415 Unsupported Media Type`).
- **Validasi Magic Bytes:** 4 byte pertama wajib `%PDF` (`0x25 0x50 0x44 0x46`), mencegah file palsu/XXE.
- **Penamaan & Anti-Path Traversal:** Nama berkas dibangkitkan ulang sebagai `doc-<UUIDv4>.pdf` (`crypto.randomUUID()`), serta `isSafeUrl()` menolak `..` dan protokol non-HTTPS (`javascript:`, `data:`, `vbscript:`, `file:`).
- **Header Unduhan Aman:** `/uploads/:path*` dan `/api/proposals/[id]/document?download=true` menyertakan `Content-Disposition: attachment` dan `X-Content-Type-Options: nosniff`.

---

## 5. Kebijakan Cookie, CORS, Anti-CSRF, & Header HTTP (OWASP ASVS V3)

Sumber kode: `src/lib/auth/session.ts`, `src/proxy.ts`, `next.config.ts`

- **Cookie Sesi:** `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=1800` (30 menit), `Secure` aktif di `NODE_ENV === 'production'`, dengan nama `__Secure-session_token` di production dan `session_token` di development (`localhost`).
- **HSTS:** `Strict-Transport-Security: max-age=31536000; includeSubDomains` aktif saat `NODE_ENV === 'production'`.
- **CORS:** Allowlist origin tepercaya (same-origin + `NEXT_PUBLIC_APP_URL` / `VERCEL_URL`), **tanpa wildcard `*`**, dengan `Vary: Origin`. Origin tidak dikenal ditolak `403`.
- **Anti-CSRF:** Seluruh aksi mutasi hanya memakai `POST`/`PUT`/`PATCH`/`DELETE`, memblokir `Sec-Fetch-Site: cross-site` (`403`), memblokir `Origin` asing (`403`), dan menolak `Content-Type` *simple-request* non-JSON/multipart (`415`).
- **No-Cache & Clickjacking:** `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` pada `/api/*` & `/dashboard*`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
