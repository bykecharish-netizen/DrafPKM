# Panduan Pengujian & Simulasi Keamanan OWASP ASVS Level 1 — SIM-PKM Poltek SSN

Dokumen ini memandu pengujian dan simulasi keamanan secara **manual (Browser + DevTools)**, **semi-otomatis (PowerShell `curl.exe`)**, dan **otomatis (suite uji TypeScript)** untuk seluruh kontrol OWASP ASVS Level 1 yang telah diterapkan pada repositori ini.

---

## 0. Persiapan Lingkungan Uji

### A. Target URL Pengujian (Live Production Vercel)
Tetapkan target URL pada PowerShell:
```powershell
# Target Live Production (HTTPS — HSTS & __Secure-session_token aktif):
$BASE_URL = "https://draf-pkm.vercel.app"

# Opsi alternatif untuk pengujian lokal (jika menjalankan `npm run dev`):
# $BASE_URL = "http://localhost:3000"
```

### A2. Cek Cepat Header Keamanan Production
```powershell
curl.exe -I "$BASE_URL"
```
**Header wajib terlihat pada respons `https://draf-pkm.vercel.app`:**
- `strict-transport-security: max-age=31536000; includeSubDomains`
- `x-content-type-options: nosniff`
- `x-frame-options: DENY`
- `referrer-policy: strict-origin-when-cross-origin`

> **Catatan Deployment:** Pastikan perubahan penguatan keamanan Fase 2 (`next.config.ts`, `src/proxy.ts`, `session.ts`, `validate-cpl`, `approve-funding`, `storage.ts`, `document/route.ts`) sudah di-push ke branch `main` repositori `DrafPKM` dan status deployment di Vercel sudah **Ready** sebelum menguji kontrol HSTS, CORS, Anti-CSRF, dan `__Secure-session_token` pada `https://draf-pkm.vercel.app`.

### B. Akun Uji Resmi (Kata Sandi: `Password123!#`)
| Peran | NIP / NPM (Supabase) | Nama | Prodi / Cakupan |
| :--- | :--- | :--- | :--- |
| `PENGUSUL` (Taruna) | `222110088` *(lokal mock: `2120014`)* | Aditya Pratama | Rekayasa Keamanan Siber |
| `PENGUSUL`, `KAPRODI`, `REVIEWER` | `198503152010121001` | Dr. Budi Santoso | Rekayasa Kriptografi |
| `PENGUSUL`, `KAPRODI`, `REVIEWER` | `198304212009122001` | Dr. Ratna Wijaya | Rekayasa Keamanan Siber |
| `STAF_PPM` | `199305102016031004` | Andi Kurniawan | Antrean Satu Pintu PPM |
| `SEKRETARIS_PPM` | `198609182011012003` | Dewi Anggraini | Verifikasi & Manajemen Peran |
| `KA_PPM` | `197801012003121002` | Dr. Ir. Ahmad Dahlan | Monitoring & Plotting Lintas Prodi |
| `DIREKTUR` | `197205201998031001` | Marsma TNI Hendra Kusuma | Penetapan Pendanaan & Bypass |

---

## 1. Simulasi V1 & V6 — Anti-SQL Injection, Anti-Enumerasi, & Rate Limiting

### 1.1 Uji Payload SQL Injection & Pesan Error Seragam (`1.2.4`, `V6`)
**Cara Uji (Browser `/login` atau PowerShell):**
```powershell
# 1. Payload SQLi pada identifier
curl.exe -i -X POST "$BASE_URL/api/auth/login" `
  -H "Content-Type: application/json" `
  -d "{\"identifier\":\"' OR '1'='1\",\"password\":\"PasswordSalah#1\"}"

# 2. Akun valid namun kata sandi salah
curl.exe -i -X POST "$BASE_URL/api/auth/login" `
  -H "Content-Type: application/json" `
  -d "{\"identifier\":\"198503152010121001\",\"password\":\"PasswordSalah#1\"}"
```
- **Ekspektasi PASS:** Kedua percobaan mengembalikan **HTTP `401`** dengan pesan identik:
  `{"error":"NIP/NPM atau kata sandi salah"}` (tidak membocorkan apakah akun terdaftar atau tidak).

### 1.2 Uji Brute-Force Rate Limiting (`V6`)
**Cara Uji:** Ulangi login dengan sandi salah sebanyak **6 kali berturut-turut** menggunakan NIP yang sama (misal `198503152010121001`) pada `/login`.
- **Ekspektasi PASS:**
  - Percobaan ke-1 s.d. ke-5: **HTTP `401`**.
  - Percobaan ke-6: **HTTP `429 Too Many Requests`** dengan `retryAfterSeconds` dan banner *countdown* pada form login (akun tidak terkunci permanen di database).

### 1.3 Uji Output Encoding & Anti-XSS (`1.2.1`, `3.2.2`)
**Cara Uji (Browser):**
1. Buka `https://draf-pkm.vercel.app/login?error=<script>alert(1)</script>PesanUji`.
2. Atau login sebagai `PENGUSUL` di `https://draf-pkm.vercel.app/login`, ajukan proposal dengan judul `<script>alert('xss')</script><img src=x onerror=alert(1)>Proposal Aman`.
- **Ekspektasi PASS:** Tidak ada pop-up `alert()`, tag `<script>` / `<img>` dibuang oleh `sanitizePlainText()`, dan seluruh teks dirender aman oleh JSX React.

---

## 2. Simulasi V2 — Allowlist Validation, Anti-Mass Assignment, & No Skipping Steps

### 2.1 Uji Injeksi Peran Ilegal saat Registrasi (`2.1.1`, `2.2.1`, `2.2.2`)
```powershell
curl.exe -i -X POST "$BASE_URL/api/auth/register" `
  -H "Content-Type: application/json" `
  -d "{\"nip_npm\":\"222110099\",\"email\":\"uji.asvs@poltekssn.ac.id\",\"password\":\"KataSandiKuat#2026\",\"role\":\"ADMIN\"}"
```
- **Ekspektasi PASS:** Ditolak dengan **HTTP `400 Bad Request`** oleh `registerSchema.strict()` (atribut `role` tidak diizinkan).

### 2.2 Uji Modifikasi Atribut Read-Only Profil (`2.2.1`)
Login terlebih dahulu sambil menyimpan cookie ke `cookies.txt`:
```powershell
curl.exe -c cookies.txt -X POST "$BASE_URL/api/auth/login" `
  -H "Content-Type: application/json" `
  -d "{\"identifier\":\"222110088\",\"password\":\"Password123!#\"}"

# Coba ubah prodi / nip_npm (read-only)
curl.exe -i -b cookies.txt -X PATCH "$BASE_URL/api/users/profile" `
  -H "Content-Type: application/json" `
  -d "{\"no_hp\":\"081234567899\",\"prodi\":\"Admin Sistem\"}"
```
- **Ekspektasi PASS:** Ditolak **HTTP `400`** oleh `updateProfileSchema.strict()`. Hanya `{"no_hp":"081234567899"}` yang diterima (**HTTP `200`**).

### 2.3 Uji Manipulasi Switch-Role (`2.2.2`, `V8`)
```powershell
# 1. Peran di luar allowlist
curl.exe -i -b cookies.txt -X POST "$BASE_URL/api/auth/switch-role" `
  -H "Content-Type: application/json" `
  -d "{\"targetRole\":\"SUPERADMIN\"}"

# 2. Peran valid tapi bukan milik Taruna
curl.exe -i -b cookies.txt -X POST "$BASE_URL/api/auth/switch-role" `
  -H "Content-Type: application/json" `
  -d "{\"targetRole\":\"ADMIN\"}"
```
- **Ekspektasi PASS:** Percobaan #1 → **HTTP `400`**; Percobaan #2 → **HTTP `403 Forbidden`** + tercatat `SWITCH_ROLE_FORBIDDEN` di `audit_logs`.

### 2.4 Uji Kunci Urutan Alur / No Skipping Steps (`2.3.1`)
```powershell
# 1. Akses halaman & API terproteksi tanpa cookie sesi
curl.exe -i "$BASE_URL/dashboard"
curl.exe -i "$BASE_URL/api/admin/users"
curl.exe -i "$BASE_URL/api/proposals"
```
- **Ekspektasi PASS:** `/dashboard` me-redirect `307` ke `/`; `/api/admin/users` dan `/api/proposals` ditolak **HTTP `401 Unauthorized`** sejak lapisan `src/proxy.ts`.
- **Uji Lompat Status Proposal:** Login sebagai `DIREKTUR` (`197205201998031001`), lalu coba `POST /api/proposals/<id_proposal_MENUNGGU_VALIDASI_PRODI>/approve-funding` dengan password benar.
- **Ekspektasi PASS:** Ditolak **HTTP `409 Conflict`** (*"Urutan alur tidak valid"*), memaksa alur reguler atau jalur `/bypass-assign` dengan alasan tertulis.

---

## 3. Simulasi V3 — Cookie Aman, HSTS, CORS Allowlist, & Anti-CSRF

### 3.1 Inspeksi Header Keamanan & Cookie (`3.3.1`, `3.4.1`, `V7`)
```powershell
curl.exe -i -X POST "$BASE_URL/api/auth/login" `
  -H "Content-Type: application/json" `
  -d "{\"identifier\":\"198503152010121001\",\"password\":\"Password123!#\"}"
```
Periksa header respons (atau lewat **Browser DevTools → Network → Headers** dan **Application → Cookies → `https://draf-pkm.vercel.app`**):
- **`Set-Cookie`:**
  - Di production HTTPS (`https://draf-pkm.vercel.app`): `__Secure-session_token=...; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800`
  - Di `http://localhost:3000` (dev): `session_token=...; Path=/; HttpOnly; SameSite=Lax; Max-Age=1800`
  - Verifikasi via DevTools Console pada `https://draf-pkm.vercel.app/dashboard`: ketik `document.cookie` → token sesi **tidak boleh terbaca** (membuktikan `HttpOnly`).
- **`Cache-Control`:** `no-store, no-cache, must-revalidate, private`.
- **`X-Content-Type-Options`:** `nosniff`.
- **`X-Frame-Options`:** `DENY`.
- **`Strict-Transport-Security`** *(aktif di `https://draf-pkm.vercel.app`)*: `max-age=31536000; includeSubDomains`.

### 3.2 Uji Pembatasan CORS Tanpa Wildcard (`3.4.2`)
```powershell
curl.exe -i -X POST "$BASE_URL/api/auth/login" `
  -H "Origin: https://attacker-evil.example" `
  -H "Content-Type: application/json" `
  -d "{\"identifier\":\"198503152010121001\",\"password\":\"Password123!#\"}"
```
- **Ekspektasi PASS:** Ditolak **HTTP `403 Forbidden`** (`{"error":"Akses lintas origin (CORS/CSRF) tidak diizinkan"}`) dan **tidak ada** header `Access-Control-Allow-Origin: *`.

### 3.3 Uji Anti-CSRF (`3.5.1`, `3.5.2`, `3.5.3`)
```powershell
# 1. Simulasi permintaan cross-site dari situs lain
curl.exe -i -b cookies.txt -X POST "$BASE_URL/api/auth/logout" `
  -H "Sec-Fetch-Site: cross-site"

# 2. Simulasi simple-request CSRF bertipe form-urlencoded
curl.exe -i -b cookies.txt -X POST "$BASE_URL/api/auth/switch-role" `
  -H "Content-Type: application/x-www-form-urlencoded" `
  -d "targetRole=ADMIN"
```
- **Ekspektasi PASS:** Percobaan #1 → **HTTP `403 Forbidden`**; Percobaan #2 → **HTTP `415 Unsupported Media Type`**.

---

## 4. Simulasi V7 & V8 — RBAC Default Deny, Isolasi Prodi, Anti-COI, & Terminasi Sesi

### 4.1 Akses Endpoint Peran Lain (`V8` — Default Deny)
Menggunakan cookie sesi `PENGUSUL` (`cookies.txt`):
```powershell
curl.exe -i -b cookies.txt "$BASE_URL/api/admin/users"
curl.exe -i -b cookies.txt "$BASE_URL/api/proposals/monitoring"
```
- **Ekspektasi PASS:** Keduanya ditolak **HTTP `403 Forbidden`** dan dicatat sebagai `ACCESS_DENIED_RBAC` di `audit_logs`.

### 4.2 Scope Isolation Kaprodi & Anti-COI Kaprodi/Reviewer (`V8`)
1. **Lintas Prodi:** Login sebagai **Dr. Budi Santoso** (`198503152010121001`, Prodi *Rekayasa Kriptografi*), pindah peran ke **`KAPRODI`**, lalu panggil `POST /api/proposals/<id_proposal_RKS>/validate-cpl`.
   - **Ekspektasi PASS:** Ditolak **HTTP `403 Forbidden`** (`IDOR_ACCESS_BLOCKED`).
2. **Anti-COI Kaprodi:** Dengan peran `KAPRODI` Dr. Budi, coba validasi CPL pada proposal di prodinya sendiri yang mencantumkan Dr. Budi sebagai Pembimbing/Ketua (misal `AGD-2026-003`).
   - **Ekspektasi PASS:** Ditolak **HTTP `403 Forbidden`** (`COI_VIOLATION_BLOCKED`).
3. **Anti-COI Reviewer:** Pindah peran Dr. Budi ke **`REVIEWER`**, lalu coba baca dokumen `GET /api/proposals/<id_proposal_milik_Budi>/document`.
   - **Ekspektasi PASS:** Ditolak **HTTP `403 Forbidden`**.

### 4.3 Pemutusan Sesi Seketika Saat Peran Dicabut (`V7`, `P08`)
1. **Tab 1:** Login sebagai **Dr. Ratna Wijaya** (`198304212009122001`), buka `/dashboard`.
2. **Tab 2 (Incognito):** Login sebagai **Sekretaris PPM** (`198609182011012003`) → klik **Kelola** pada Dr. Ratna → ubah daftar peran → **Simpan Perubahan**.
3. **Tab 1:** Segarkan halaman `/dashboard`.
- **Ekspektasi PASS:** `/api/auth/me` langsung mengembalikan **HTTP `401`** dan Dr. Ratna diarahkan keluar ke `/` seketika.

---

## 5. Simulasi V5 Level 1 — Keamanan Unggah & Unduh Berkas PDF

### 5.1 Uji File Palsu / Non-PDF (Anti-XXE & Magic Bytes — `1.5.1`, `5.2.2 L1`)
1. Buat file teks berisi `<?xml version="1.0"?><!DOCTYPE foo>` lalu ganti ekstensinya menjadi `palsu.pdf`.
2. Login sebagai `PENGUSUL`, klik **`+ Ajukan Proposal Baru`**, lalu unggah `palsu.pdf`.
- **Ekspektasi PASS:** Ditolak **HTTP `415 Unsupported Media Type`** karena 4 byte pertama bukan `%PDF` (`0x25 0x50 0x44 0x46`).

### 5.2 Uji Nama File UUID & Header Unduhan Aman (`5.3.1`, `3.2.1`)
1. Unggah berkas `.pdf` asli (< 10MB).
2. Amati `file_url` yang tersimpan: berformat `/uploads/proposals/doc-<UUIDv4>.pdf` (tidak dapat ditebak).
3. Uji unduhan melalui:
   ```powershell
   curl.exe -i -b cookies.txt "$BASE_URL/api/proposals/<id_proposal>/document?download=true"
   ```
- **Ekspektasi PASS:** Mengembalikan header `Content-Disposition: attachment; filename="proposal-....pdf"`, `X-Content-Type-Options: nosniff`, dan `Cache-Control: private, no-store`.

---

## 6. Menjalankan Seluruh Suite Pengujian Otomatis (Regresi Penuh)

Untuk menjalankan seluruh verifikasi keamanan secara otomatis dalam satu rangkaian melalui terminal PowerShell:

```powershell
# 1. Suite Verifikasi Penguatan OWASP ASVS L1 (Fase 3)
npx tsx tests/test-owasp-asvs-l1.ts

# 2. Suite Verifikasi Evidence Log Kelompok 1 (P01–P08)
npx tsx tests/test-evidence-log-k1.ts

# 3. Suite SAST & Validasi Input V1/V2 (XSS, SQLi, Safe URL, PDF Magic Bytes, Mass Assignment)
npx tsx scripts/test-v1-v2-validation.ts

# 4. Suite Autentikasi, Rate Limit, Cookie, & Idle Timeout
npx tsx scripts/test-auth-session.ts

# 5. Suite Hardening RBAC & Role Switching
npx tsx scripts/test-hardening-auth.ts

# 6. Suite Lapisan RBAC, Anti-COI, Alur Proposal, & Blind Review
npx tsx tests/test-rbac-layer.ts
npx tsx tests/test-coi-guard.ts
npx tsx tests/test-proposal-workflow.ts
npx tsx tests/test-reviewer-direktur.ts
```

Seluruh 9 skrip di atas harus berakhir dengan **`0 Failed` (100% PASS)**.
