# Kebijakan Keamanan Autentikasi & Manajemen Sesi SIM-PKM Poltek SSN

Dokumen ini mendefinisikan kontrol keamanan autentikasi dan manajemen sesi untuk aplikasi **SIM-PKM Politeknik Siber dan Sandi Negara (Poltek SSN)** sesuai **OWASP Application Security Verification Standard (ASVS) Version 5.0.0 Level 1** (Domain **V6 – Authentication** dan **V7 – Session Management**).

---

## 1. Kontrol Anti-Brute Force & Pencegahan Malicious Account Lockout (`v5.0.0-6.1.1`, `6.3.1`)

### 1.1 Mekanisme Rate Limiting & Progressive Cooldown
Seluruh endpoint autentikasi sensitif dilindungi oleh rate limiter terpadu (`src/lib/auth/rate-limit.ts`) yang dikunci berdasarkan kombinasi **`(scope, clientIp, normalizedIdentifier)`**:

| Endpoint | Scope | Batas Gagal / Jendela | Cooldown Progresif | Jendela Reset |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/login` | `login` | 5 percobaan gagal per `(IP, identifier)` | Gagal ke-2: `2 dtk` → ke-3: `4 dtk` → ke-4: `8 dtk` → ke-5+: `900 dtk` (15 mnt) | 15 menit (otomatis) |
| `POST /api/auth/register` | `register` | 5 percobaan gagal per `(IP, nip)` | Gagal ke-2: `2 dtk` → ke-3: `4 dtk` → ke-4: `8 dtk` → ke-5+: `900 dtk` (15 mnt) | 15 menit (otomatis) |
| `POST /api/auth/activate` | `activate` | 5 percobaan gagal per `(IP, identifier)` | Gagal ke-2: `2 dtk` → ke-3: `4 dtk` → ke-4: `8 dtk` → ke-5+: `900 dtk` (15 mnt) | 15 menit (otomatis) |
| `POST /api/auth/change-password` | `change-password` | 5 percobaan gagal per `(IP, nip)` | Gagal ke-2: `2 dtk` → ke-3: `4 dtk` → ke-4: `8 dtk` → ke-5+: `900 dtk` (15 mnt) | 15 menit (otomatis) |

Selain batas per kombinasi `(IP, identifier)`, sistem juga menerapkan batas agregat per alamat IP (`30` kegagalan per `15` menit per scope) untuk meredam serangan *credential stuffing* lintas akun dari satu sumber IP.

Untuk konsistensi lintas instance serverless/restart, endpoint login juga memeriksa histori kegagalan pada tabel `AuditLog` PostgreSQL yang terikat pada **`ipAddress` dan `targetId` yang sama**.

### 1.2 Pencegahan Malicious Account Lockout (Anti-DoS)
Sistem **secara sengaja tidak menerapkan penguncian akun global (`global account lockout`)** dan **tidak pernah mengunci akun secara permanen**:
1. **Isolasi per `(IP, identifier)`**: Jika penyerang dari IP `A` melakukan brute force terhadap NIP pengguna sah `X`, hanya pasangan `(A, X)` yang dikenai *progressive cooldown* dan respons `429 Too Many Requests` (`Retry-After`). Pengguna sah `X` yang masuk dari jaringan/IP `B` tetap dapat login tanpa terblokir.
2. **Otomatis Kedaluwarsa (Non-Permanen)**: Seluruh status pembatasan sementara otomatis kedaluwarsa setelah durasi cooldown (`2–8 detik` atau maksimal `15 menit`) dan langsung di-reset saat autentikasi valid berhasil.
3. **Respon Seragam (Anti-Enumerasi)**: Kegagalan kredensial selalu mengembalikan pesan seragam (`NIP/email atau kata sandi salah`) dengan verifikasi hash konstan-waktu (*dummy hash verification*).

---

## 2. Kebijakan & Penyimpanan Kata Sandi Modern (`v5.0.0-6.2.1` s.d. `6.2.8`)

- **Panjang Minimum & Maksimum (`6.2.1`)**: Minimal **12 karakter** (UI merekomendasikan *passphrase* **15+ karakter**), maksimal **128 karakter**.
- **Ganti Kata Sandi Mandiri (`6.2.2`, `6.2.3`)**: Seluruh pengguna terautentikasi dapat mengganti kata sandi melalui `POST /api/auth/change-password` dengan verifikasi wajib `currentPassword` + `newPassword` di server.
- **Daftar Kata Sandi Umum (`6.2.4`)**: Modul lokal `src/lib/security/password-policy.ts` memuat lebih dari **3.000 kata sandi paling umum** (`>= 8` karakter) dan menolak penggunaan kata sandi yang cocok dengan daftar tersebut maupun yang mengandung NIP/bagian lokal email pengguna.
- **Tanpa Pembatasan Komposisi Karakter (`6.2.5`)**: Tidak ada kewajiban huruf kapital, angka, atau simbol; seluruh karakter UTF-8 dan spasi diizinkan penuh (mendukung *passphrase* alami seperti `"kampus siber aman selalu"`).
- **Kenyamanan & Masking Input (`6.2.6`, `6.2.7`)**: Seluruh kolom kata sandi menggunakan `type="password"` (dengan opsi *show/hide*), tidak pernah memblokir `paste`, serta menyertakan atribut `autoComplete="current-password"` / `"new-password"` untuk *password manager*.
- **Verifikasi Eksak & Hashing Tanpa Pemotongan (`6.2.8`)**: Kata sandi diverifikasi persis sesuai input mentah pengguna tanpa `.trim()`, tanpa `.toLowerCase()`, dan tanpa pemotongan panjang. Hash baru menggunakan **`crypto.scrypt`** (`N=16384, r=8, p=1, keyLen=64`, salt acak 16-byte CSPRNG, komparasi `crypto.timingSafeEqual`) yang memproses hingga 128 karakter penuh tanpa batasan 72-byte, sambil menjaga kompatibilitas verifikasi mundur untuk hash `bcrypt` lama di database.

---

## 3. Siklus Hidup Faktor Awal & Penghapusan KBA (`v5.0.0-6.3.2`, `6.4.1`, `6.4.2`)

- **Tanpa Akun Default Lemah (`6.3.2`)**: Tidak terdapat akun generik aktif seperti `root`, `admin`, atau `sa` dengan kata sandi bawaan lemah.
- **Kode Aktivasi / Faktor Awal CSPRNG (`6.4.1`)**: Pejabat berwenang (`KAPUS_PPM`, `DIREKTUR`, `ADMIN_UMUM_PPM`) menerbitkan kode aktivasi/faktor awal melalui `POST /api/auth/activation-code` menggunakan `crypto.randomBytes(18).toString('base64url')` (144-bit entropi, 24 karakter, memenuhi kebijakan sandi). Hanya hash SHA-256 yang disimpan di server dengan masa berlaku singkat (**15 menit**) dan status **sekali pakai** (*single-use*). Setelah ditebus lewat `POST /api/auth/activate`, bendera `mustChangePassword` diaktifkan sehingga seluruh API operasional SIM-PKM menolak akses (`403 PASSWORD_CHANGE_REQUIRED`) hingga pengguna mengganti kata sandinya melalui `POST /api/auth/change-password`.
- **Tanpa KBA / Password Hint (`6.4.2`)**: Tidak ada *password hint* maupun pertanyaan rahasia di skema database, API, atau antarmuka.

---

## 4. Manajemen Sesi (`v5.0.0-7.2.1` s.d. `7.4.2`)

- **Verifikasi Sesi di Backend Tepercaya (`7.2.1`)**: Seluruh rute terproteksi memverifikasi cookie sesi langsung ke tabel `sessions` PostgreSQL (tidak pernah mempercayai `localStorage` atau klaim klien).
- **Token Dinamis CSPRNG 256-bit (`7.2.2`, `7.2.3`)**: Token sesi dibangkitkan dengan `crypto.randomBytes(32).toString('base64url')` (256-bit entropi $\ge$ 128-bit), hanya hash SHA-256 yang disimpan di database, dan dikirim lewat cookie `HttpOnly`, `SameSite=Lax`, `Path=/`:
  - **Production root (`/`)**: nama cookie `__Host-session` dengan `Secure: true`, `Path=/`, dan tanpa atribut `Domain`.
  - **Production shared-domain subpath (mis. `https://si-ppm.web.id/kelompok_1`)**: nama cookie `__Secure-pkm_session` dengan `Secure: true`, `Path=/kelompok_1`, dan tanpa atribut `Domain` agar cookie terisolasi dari subfolder kelompok lain dan tetap patuh aturan browser (RFC 6265bis melarang prefix `__Host-` memakai `Path` selain `/`).
  - **Localhost / Development**: nama cookie `pkm_session` dengan `Secure: false` dan `Path=NEXT_PUBLIC_BASE_PATH || '/'` agar kompatibel dengan `http://localhost:3000`.
- **Regenerasi Sesi (`7.2.4`)**: Token sesi baru diterbitkan dan token sesi lama segera dicabut di server pada setiap proses **login**, **aktivasi**, **ganti peran**, dan **ganti kata sandi** (ganti kata sandi juga memutus seluruh sesi lain milik akun tersebut).
- **Penghentian Sesi Menyeluruh (`7.4.1`, `7.4.2`)**:
  - `POST /api/auth/logout` menghapus baris sesi di database dan menghapus seluruh cookie sesi; percobaan *replay* token lama langsung ditolak `401 Unauthorized`.
  - Penonaktifan akun, pencabutan verifikasi, perubahan status ketersediaan menjadi `NONAKTIF`, atau perubahan peran melalui `PATCH /api/admin/users/[id]` menjalankan penghapusan seluruh sesi aktif pengguna tersebut **secara atomik di dalam satu transaksi database (`prisma.$transaction`)**.
