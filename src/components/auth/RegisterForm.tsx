'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';

export interface RegisterFormProps {
  embedded?: boolean;
  onSwitchToLogin?: (registeredNip?: string) => void;
}

const INPUT_CLASS =
  'w-full h-11 px-3.5 text-sm bg-white text-[#161615] placeholder:text-[#4A4945]/60 border-2 border-[#161615] rounded-md transition-shadow focus:outline-none focus:bg-[#FFFDF7] focus:shadow-[3px_3px_0px_#161615] disabled:opacity-60 disabled:cursor-not-allowed';

export default function RegisterForm({
  embedded = false,
  onSwitchToLogin,
}: RegisterFormProps) {
  const [nip, setNip] = useState('');
  const [email, setEmail] = useState('');
  const [noHp, setNoHp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const hasMinLength = password.length >= 12;
  const hasRecommendedLength = password.length >= 15;
  const hasMaxLength = password.length <= 128;
  const isLengthValid = hasMinLength && hasMaxLength;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!/^[0-9]{5,20}$/.test(nip.trim())) {
      setErrorMessage('NIP wajib berupa 5 hingga 20 digit angka resmi.');
      return;
    }

    if (password.length < 12) {
      setErrorMessage('Kata sandi minimal harus 12 karakter (disarankan 15+ karakter).');
      return;
    }

    if (password.length > 128) {
      setErrorMessage('Kata sandi maksimal 128 karakter.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak sesuai.');
      return;
    }

    setIsLoading(true);

    try {
      const cleanNip = nip.trim();
      const res = await fetch(apiUrl('/api/auth/register'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nip: cleanNip,
          email: email.trim(),
          noHp: noHp.trim() || undefined,
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Gagal melakukan registrasi');
      }

      // ASVS v5.0.0-14.3.1: Bersihkan kata sandi plaintext dari state klien setelah aktivasi berhasil
      setPassword('');
      setConfirmPassword('');
      setSuccessMessage(data.message || 'Aktivasi akun berhasil!');
      setTimeout(() => {
        if (onSwitchToLogin) {
          onSwitchToLogin(cleanNip);
        } else if (typeof window !== 'undefined') {
          window.location.assign(withBasePath('/login'));
        }
      }, 1500);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan sistem';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  const formContent = (
    <div className="space-y-4">
      {!embedded && (
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-[#161615] tracking-tight">Aktivasi Akun</h1>
        </div>
      )}

      <p className="text-xs text-[#4A4945] leading-relaxed">
        Gunakan NIP dan email institusi Poltek SSN Anda untuk aktivasi akun.
      </p>

      {successMessage && (
        <div
          role="status"
          className="animate-alert-pop p-3.5 bg-[#DCEEE2] border-2 border-[#161615] rounded-md text-xs text-[#161615] flex items-start gap-2.5 font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-[#161615] shrink-0 mt-0.5" />
          <span>{successMessage} Mengalihkan ke tab Masuk Akun...</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="animate-alert-pop p-3.5 bg-[#FCE4E4] border-2 border-[#161615] rounded-md text-xs text-[#991B1B] flex items-start gap-2.5 font-medium"
        >
          <AlertTriangle className="w-4 h-4 text-[#991B1B] shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorMessage}</span>
        </div>
      )}

      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="space-y-1.5">
          <label
            htmlFor="reg-nip"
            className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
          >
            NIP PEGAWAI / DOSEN <span className="text-[#E04F16]">*</span>
          </label>
          <input
            id="reg-nip"
            type="text"
            required
            autoComplete="username"
            placeholder="Contoh: 199103052018021007"
            className={`${INPUT_CLASS} font-mono`}
            value={nip}
            onChange={(e) => setNip(e.target.value)}
            disabled={isLoading}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              EMAIL INSTITUSI <span className="text-[#E04F16]">*</span>
            </label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              placeholder="nama@poltekssn.ac.id"
              className={INPUT_CLASS}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isLoading}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-hp"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              NO. HP <span className="font-normal text-[#4A4945]">(OPSIONAL)</span>
            </label>
            <input
              id="reg-hp"
              type="tel"
              autoComplete="tel"
              placeholder="081234567890"
              className={`${INPUT_CLASS} font-mono`}
              value={noHp}
              onChange={(e) => setNoHp(e.target.value)}
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="reg-password"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              KATA SANDI <span className="text-[#E04F16]">*</span>
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Min. 12 karakter (disarankan 15+)"
                className={`${INPUT_CLASS} pr-10`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded text-[#4A4945] hover:text-[#161615] hover:bg-[#F6F3EB] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-confirm-password"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              KONFIRMASI SANDI <span className="text-[#E04F16]">*</span>
            </label>
            <input
              id="reg-confirm-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="new-password"
              placeholder="Ulangi kata sandi"
              className={`${INPUT_CLASS} ${passwordsMismatch ? 'bg-[#FCE4E4]' : ''}`}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#161615] font-mono transition-colors duration-200 ${
              isLengthValid ? 'bg-[#DCEEE2] text-[#161615] font-semibold' : 'bg-[#F6F3EB] text-[#4A4945]'
            }`}
          >
            <Check className="w-3 h-3" />
            <span>
              {hasRecommendedLength
                ? '15+ karakter (sangat kuat)'
                : 'Min. 12 karakter (disarankan 15+)'}
            </span>
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#161615] font-mono transition-colors duration-200 ${
              passwordsMatch
                ? 'bg-[#DCEEE2] text-[#161615] font-semibold'
                : passwordsMismatch
                ? 'bg-[#FCE4E4] text-[#991B1B] font-semibold'
                : 'bg-[#F6F3EB] text-[#4A4945]'
            }`}
          >
            <Check className="w-3 h-3" />
            <span>{passwordsMismatch ? 'Sandi tidak cocok' : 'Konfirmasi cocok'}</span>
          </span>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="group w-full h-12 mt-1 px-4 bg-[#E04F16] hover:bg-[#C94310] text-white font-bold text-sm tracking-tight border-2 border-[#161615] rounded-md shadow-[4px_4px_0px_#161615] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:translate-x-0 disabled:translate-y-0 inline-flex items-center justify-center gap-2"
        >
          <span>{isLoading ? 'MEMVERIFIKASI & MENGAKTIFKAN...' : 'AKTIFKAN AKUN'}</span>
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

      <div className="p-3 bg-[#F6F3EB] border-[1.5px] border-[#161615] rounded-md text-xs text-[#4A4945] flex flex-wrap items-center justify-between gap-2">
        <span>Sudah memiliki akun aktif?</span>
        {onSwitchToLogin ? (
          <button
            type="button"
            onClick={() => onSwitchToLogin()}
            className="font-bold text-[#161615] underline decoration-2 underline-offset-2 hover:text-[#E04F16] cursor-pointer"
          >
            Masuk Akun
          </button>
        ) : (
          <Link
            href="/login"
            className="font-bold text-[#161615] underline decoration-2 underline-offset-2 hover:text-[#E04F16]"
          >
            Masuk Akun
          </Link>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return formContent;
  }

  return (
    <div className="min-h-screen ledger-dot-bg text-[#161615] font-sans antialiased">
      <main className="max-w-lg mx-auto px-5 py-10 min-h-screen flex flex-col justify-center space-y-5">
        <div className="animate-gateway-reveal">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-white border-2 border-[#161615] rounded-md shadow-[2px_2px_0px_#161615] text-xs font-bold text-[#161615] hover:bg-[#F3B72B] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>

        <section className="animate-gateway-delay-1 bg-white border-2 border-[#161615] rounded-xl p-6 sm:p-8 shadow-[6px_6px_0px_#161615] space-y-5">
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
            <Link
              href="/login"
              className="py-2 text-center text-xs font-semibold text-[#4A4945] hover:text-[#161615] rounded-md"
            >
              MASUK AKUN
            </Link>
            <span className="py-2 text-center text-xs font-bold bg-[#F3B72B] text-[#161615] border-2 border-[#161615] rounded-md shadow-[2px_2px_0px_#161615]">
              AKTIVASI AKUN
            </span>
          </div>

          {formContent}
        </section>
      </main>
    </div>
  );
}
