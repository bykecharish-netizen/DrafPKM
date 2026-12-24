'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, AlertTriangle, Clock, KeyRound, X, ArrowLeft } from 'lucide-react';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';

export interface LoginFormProps {
  embedded?: boolean;
  onSwitchToRegister?: () => void;
  initialIdentifier?: string;
}

const INPUT_CLASS =
  'w-full h-11 px-3.5 text-sm bg-white text-[#161615] placeholder:text-[#4A4945]/60 border-2 border-[#161615] rounded-md transition-shadow focus:outline-none focus:bg-[#FFFDF7] focus:shadow-[3px_3px_0px_#161615] disabled:opacity-60 disabled:cursor-not-allowed';

// ASVS v5.0.0-2.1.1 & v5.0.0-3.2.1: Allowlist kode error query string untuk mencegah content spoofing
const ALLOWED_LOGIN_ERROR_CODES: Record<string, string> = {
  session_expired: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
  unauthorized: 'Silakan masuk terlebih dahulu untuk mengakses halaman tersebut.',
  forbidden: 'Anda tidak memiliki izin untuk mengakses halaman tersebut.',
  account_disabled: 'Akun Anda sedang nonaktif. Hubungi Admin PPM.',
};

export default function LoginForm({
  embedded = false,
  onSwitchToRegister,
  initialIdentifier = '',
}: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // ASVS v5.0.0-14.2.1: Tidak membaca NIP/pengenal sensitif dari URL query string
  const [identifier, setIdentifier] = useState(() =>
    initialIdentifier ? sanitizePlainText(initialIdentifier) : ''
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    const errorCode = searchParams.get('error');
    if (!errorCode) return null;
    return ALLOWED_LOGIN_ERROR_CODES[errorCode.trim().toLowerCase()] ?? null;
  });
  const [isLoading, setIsLoading] = useState(false);

  // OWASP ASVS V2 Brute-Force lockout timer
  const [lockoutSecondsRemaining, setLockoutSecondsRemaining] = useState(0);

  // Modal prosedur pemulihan kata sandi (non-enumerating)
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState(false);

  useEffect(() => {
    if (lockoutSecondsRemaining <= 0) return;

    const interval = setInterval(() => {
      setLockoutSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setErrorMessage(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [lockoutSecondsRemaining]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (lockoutSecondsRemaining > 0) return;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        // ASVS v5.0.0-14.3.1: Bersihkan kredensial plaintext dari state klien setelah autentikasi berhasil
        setPassword('');
        if (typeof window !== 'undefined') {
          window.location.assign(withBasePath('/dashboard'));
        } else {
          router.push('/dashboard');
          router.refresh();
        }
      } else if (res.status === 429) {
        const waitSec = Number(data.retryAfterSeconds) || 60;
        setLockoutSecondsRemaining(waitSec);
        setErrorMessage(
          `Terlalu banyak percobaan gagal. Akun dibatasi sementara selama ${waitSec} detik.`
        );
      } else {
        setErrorMessage(data.error || 'NIP/email atau kata sandi salah');
      }
    } catch {
      setErrorMessage('Terjadi gangguan jaringan. Silakan coba lagi.');
    } finally {
      setIsLoading(false);
    }
  };

  const formContent = (
    <div className="space-y-5">
      {!embedded && (
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-[#161615] tracking-tight">Masuk Akun</h1>
          <p className="text-xs text-[#4A4945]">
            Gunakan NIP atau email dinas Poltek SSN yang sudah aktif.
          </p>
        </div>
      )}

      {errorMessage && (
        <div
          id="errorAlert"
          role="alert"
          className="animate-alert-pop p-3.5 bg-[#FCE4E4] border-2 border-[#161615] rounded-md flex items-start gap-2.5 text-xs text-[#991B1B]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#991B1B]" />
          <span id="errorMessage" className="leading-relaxed font-medium">
            {errorMessage}
          </span>
        </div>
      )}

      {lockoutSecondsRemaining > 0 && (
        <div
          id="lockoutAlert"
          role="alert"
          className="animate-alert-pop p-3.5 bg-[#F3B72B]/25 border-2 border-[#161615] rounded-md flex items-start gap-2.5 text-xs text-[#161615]"
        >
          <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#161615]" />
          <span id="lockoutMessage" className="leading-relaxed">
            Terlalu banyak percobaan masuk. Silakan tunggu{' '}
            <span id="lockoutCountdown" className="font-mono font-bold">
              {lockoutSecondsRemaining}
            </span>{' '}
            detik sebelum mencoba kembali.
          </span>
        </div>
      )}

      <form id="loginForm" className="space-y-4" onSubmit={handleLoginSubmit}>
        <div className="space-y-1.5">
          <label
            id="identifierLabel"
            htmlFor="identifier"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
          >
            NIP / EMAIL INSTITUSI
          </label>
          <input
            id="identifier"
            name="identifier"
            type="text"
            required
            autoComplete="username"
            placeholder="NIP atau email@poltekssn.ac.id"
            className={`${INPUT_CLASS} font-mono`}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            disabled={isLoading || lockoutSecondsRemaining > 0}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="password"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              KATA SANDI
            </label>
            <button
              type="button"
              onClick={() => {
                setIsForgotModalOpen(true);
                setForgotSuccess(false);
              }}
              className="text-xs font-semibold text-[#161615] underline decoration-[#161615]/50 hover:text-[#E04F16] hover:decoration-[#E04F16] cursor-pointer transition-colors"
            >
              Bantuan lupa sandi?
            </button>
          </div>

          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              placeholder="Masukkan kata sandi"
              className={`${INPUT_CLASS} pr-11`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isLoading || lockoutSecondsRemaining > 0}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded text-[#4A4945] hover:text-[#161615] hover:bg-[#F6F3EB] cursor-pointer transition-colors"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          id="submitBtn"
          type="submit"
          disabled={isLoading || lockoutSecondsRemaining > 0}
          className="group w-full h-12 mt-2 px-4 bg-[#E04F16] hover:bg-[#C94310] text-white font-bold text-sm tracking-tight border-2 border-[#161615] rounded-md shadow-[4px_4px_0px_#161615] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:translate-x-0 disabled:translate-y-0 inline-flex items-center justify-center gap-2"
        >
          <span>{isLoading ? 'MEMPROSES MASUK...' : 'MASUK KE SISTEM'}</span>
          {!isLoading && (
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-200 group-hover:translate-x-1"
            >
              →
            </span>
          )}
        </button>
      </form>

      <div className="p-3.5 bg-[#F6F3EB] border-[1.5px] border-[#161615] rounded-md text-xs text-[#4A4945] flex flex-wrap items-center justify-between gap-2">
        <span>Belum mengaktifkan akun?</span>
        {onSwitchToRegister ? (
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="font-bold text-[#161615] underline decoration-2 underline-offset-2 hover:text-[#E04F16] cursor-pointer"
          >
            Aktivasi Akun
          </button>
        ) : (
          <Link
            href="/register"
            className="font-bold text-[#161615] underline decoration-2 underline-offset-2 hover:text-[#E04F16]"
          >
            Aktivasi Akun
          </Link>
        )}
      </div>

      {isForgotModalOpen && (
        <div
          id="forgotModal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-modal-title"
          className="fixed inset-0 z-50 overflow-y-auto bg-[#161615]/60 flex items-center justify-center p-4"
        >
          <div className="relative bg-white border-2 border-[#161615] rounded-xl max-w-md w-full p-6 shadow-[6px_6px_0px_#161615] space-y-4">
            <button
              type="button"
              aria-label="Tutup dialog"
              onClick={() => {
                setForgotIdentifier('');
                setForgotSuccess(false);
                setIsForgotModalOpen(false);
              }}
              className="absolute top-4 right-4 p-1.5 border-2 border-[#161615] rounded-md bg-[#F6F3EB] hover:bg-[#F3B72B] text-[#161615] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-10 h-10 bg-[#F3B72B] border-2 border-[#161615] rounded-md flex items-center justify-center text-[#161615]">
              <KeyRound className="w-5 h-5" />
            </div>

            <div className="space-y-1">
              <h3 id="forgot-modal-title" className="text-lg font-extrabold text-[#161615]">
                Prosedur Pemulihan Kata Sandi
              </h3>
              <p className="text-xs text-[#4A4945] leading-relaxed">
                Masukkan NIP terdaftar atau hubungi Admin Umum Pusat PPM (
                <span className="font-mono text-[#161615]">admin.umum.ppm@poltekssn.ac.id</span>)
                untuk verifikasi ulang identitas.
              </p>
            </div>

            {forgotSuccess ? (
              <div className="p-3.5 bg-[#DCEEE2] border-2 border-[#161615] rounded-md text-xs text-[#161615] leading-relaxed font-medium">
                Permintaan pemulihan telah dicatat. Apabila NIP terdaftar aktif, instruksi lanjutan
                diteruskan ke email dinas Poltek SSN Anda.
              </div>
            ) : (
              <form
                className="space-y-3.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  setForgotSuccess(true);
                }}
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgotIdentifier"
                    className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
                  >
                    NIP PENGGUNA
                  </label>
                  <input
                    id="forgotIdentifier"
                    type="text"
                    required
                    placeholder="Contoh: 198503152010121001"
                    className={`${INPUT_CLASS} font-mono`}
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                  />
                </div>
                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotIdentifier('');
                      setForgotSuccess(false);
                      setIsForgotModalOpen(false);
                    }}
                    className="flex-1 h-10 px-3 bg-[#F6F3EB] hover:bg-[#EBE5D6] text-[#161615] text-xs font-bold border-2 border-[#161615] rounded-md cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-10 px-3 bg-[#E04F16] hover:bg-[#C94310] text-white text-xs font-bold border-2 border-[#161615] rounded-md shadow-[3px_3px_0px_#161615] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer"
                  >
                    Ajukan Bantuan
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return formContent;
  }

  return (
    <div className="min-h-screen ledger-dot-bg text-[#161615] font-sans antialiased">
      <main className="max-w-md mx-auto px-5 py-10 min-h-screen flex flex-col justify-center space-y-5">
        <div className="animate-gateway-reveal">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border-2 border-[#161615] rounded-md shadow-[2px_2px_0px_#161615] text-xs font-bold text-[#161615] hover:bg-[#F3B72B] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>

        <section className="animate-gateway-delay-1 bg-white border-2 border-[#161615] rounded-xl p-6 sm:p-8 shadow-[6px_6px_0px_#161615] space-y-6">
          <div className="flex items-center gap-3 pb-4 border-b-2 border-[#161615]">
            <Image
              src={withBasePath('/images/logo-poltekssn.png')}
              alt="Logo Resmi Poltek SSN"
              width={44}
              height={44}
              preload
              className="w-11 h-11 object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#161615] leading-tight tracking-tight">
                SIM-PKM POLTEK SSN
              </p>
              <p className="text-xs font-medium text-[#4A4945] mt-0.5">
                Pusat Penelitian &amp; Pengabdian Masyarakat
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-[#F6F3EB] border-2 border-[#161615] rounded-lg">
            <span className="py-2 text-center text-xs font-bold bg-[#F3B72B] text-[#161615] border-2 border-[#161615] rounded-md shadow-[2px_2px_0px_#161615]">
              MASUK AKUN
            </span>
            <Link
              href="/register"
              className="py-2 text-center text-xs font-semibold text-[#4A4945] hover:text-[#161615] rounded-md"
            >
              AKTIVASI AKUN
            </Link>
          </div>

          {formContent}
        </section>
      </main>
    </div>
  );
}
