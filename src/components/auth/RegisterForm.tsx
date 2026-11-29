'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';

const inputBaseClass =
  'w-full h-11 px-3.5 text-[13.5px] rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:border-[#0284C7] focus:ring-4 focus:ring-sky-500/10 focus:outline-none transition-all';

export default function RegisterForm() {
  const router = useRouter();

  const [nipNpm, setNipNpm] = useState('');
  const [email, setEmail] = useState('');
  const [noHp, setNoHp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const hasMinLength = password.length >= 8;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (nipNpm.trim().length < 5) {
      setErrorMessage('NIP atau NPM wajib diisi minimal 5 karakter.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Kata sandi minimal harus 8 karakter.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nip_npm: nipNpm.trim(),
          email: email.trim(),
          no_hp: noHp.trim() || undefined,
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Gagal melakukan registrasi');
      }

      setSuccessMessage(data.message || 'Registrasi akun berhasil!');
      setTimeout(() => {
        router.push('/login');
      }, 2000);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan sistem';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between font-sans text-slate-800 antialiased selection:bg-sky-100 selection:text-sky-900 relative overflow-x-hidden">
      {/* Fixed Fullscreen Background: Tetap penuh saat di-scroll, bendera Poltek SSN jelas di sisi kanan */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none bg-[#071933]">
        <img
          src="/images/bg-poltekssn.jpeg"
          alt="Latar Belakang Poltek SSN"
          className="w-full h-full object-cover object-right"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#061E45]/85 via-slate-900/40 to-transparent pointer-events-none" />
        <div className="absolute inset-0 bg-slate-950/10 pointer-events-none" />
      </div>

      {/* Top Navigation */}
      <header className="absolute top-6 left-6 right-6 z-20 flex justify-between items-center pointer-events-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-2 whitespace-nowrap px-4 py-2 rounded-full bg-[#061E45]/80 backdrop-blur-md border border-white/25 text-white text-xs font-medium hover:bg-[#061E45] transition shadow-md group"
        >
          <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
          <span>Kembali ke Beranda</span>
        </Link>
      </header>

      {/* Main Form Container: Anchored left on desktop so Poltek SSN flag on the right remains unobstructed */}
      <main className="min-h-screen flex items-center justify-center lg:justify-start lg:pl-14 xl:pl-24 px-4 sm:px-6 py-24 relative z-10">
        <section className="w-full max-w-[500px] bg-white/97 backdrop-blur-xl border border-white/80 shadow-[0_24px_60px_rgba(6,30,69,0.32)] rounded-2xl overflow-hidden my-auto">
          {/* Thin Institutional Top Accent */}
          <div className="h-[3px] w-full bg-gradient-to-r from-[#061E45] via-[#0284C7] to-[#F59E0B]" />

          <div className="p-6 sm:p-8">
            {/* Header */}
            <div className="flex items-center gap-3.5 pb-5 border-b border-slate-100">
              <img
                src="/images/logo-poltekssn.png"
                alt="Logo Resmi Poltek SSN"
                className="w-11 h-11 object-contain shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-xl font-bold text-[#0F172A] tracking-tight leading-tight">
                  Aktivasi Akun Baru
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  SIM-PKM Politeknik Siber dan Sandi Negara
                </p>
              </div>
            </div>

            {/* Info Provisioning Otomatis */}
            <div className="mt-5 px-3.5 py-2.5 rounded-xl bg-sky-50/70 border border-sky-200/70 flex items-start gap-2.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Nama, program studi, dan hak akses peran (Taruna, Dosen, Kaprodi, atau Reviewer)
                akan otomatis diverifikasi dari data resmi <strong>Master SDM / Siakad</strong>{' '}
                berdasarkan NIP/NPM Anda.
              </p>
            </div>

            {/* Alert Sukses */}
            {successMessage && (
              <div
                role="status"
                className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMessage} Mengalihkan ke halaman masuk...</span>
              </div>
            )}

            {/* Alert Error */}
            {errorMessage && (
              <div
                role="alert"
                className="mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
            )}

            <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
              {/* NIP / NPM */}
              <div className="space-y-1.5">
                <label
                  htmlFor="reg-nip-npm"
                  className="block text-xs font-medium text-slate-600"
                >
                  Nomor Induk (NIP / NPM) <span className="text-rose-500">*</span>
                </label>
                <input
                  id="reg-nip-npm"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="Contoh: 2423102007 atau 198705122011011005"
                  className={`${inputBaseClass} font-mono`}
                  value={nipNpm}
                  onChange={(e) => setNipNpm(e.target.value)}
                />
              </div>

              {/* Kontak */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Email Dinas <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="nama@poltekssn.ac.id"
                    className={inputBaseClass}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-hp"
                    className="block text-xs font-medium text-slate-600"
                  >
                    No. WhatsApp <span className="text-slate-400 font-normal">(Opsional)</span>
                  </label>
                  <input
                    id="reg-hp"
                    type="tel"
                    autoComplete="tel"
                    placeholder="081234567890"
                    className={`${inputBaseClass} font-mono`}
                    value={noHp}
                    onChange={(e) => setNoHp(e.target.value)}
                  />
                </div>
              </div>

              {/* Kata Sandi */}
              <div className="pt-1 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Kata Sandi <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        placeholder="Minimal 8 karakter"
                        className={`${inputBaseClass} pr-10`}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-confirm-password"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Konfirmasi Sandi <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="reg-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      placeholder="Ulangi kata sandi"
                      className={`${inputBaseClass} ${
                        passwordsMismatch
                          ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/10'
                          : ''
                      }`}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>

                {/* Clean Inline Password Checklist */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] pt-0.5">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      hasMinLength ? 'text-emerald-600 font-medium' : 'text-slate-400'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Minimal 8 karakter</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      passwordsMatch
                        ? 'text-emerald-600 font-medium'
                        : passwordsMismatch
                        ? 'text-rose-600 font-medium'
                        : 'text-slate-400'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {passwordsMismatch ? 'Konfirmasi belum cocok' : 'Konfirmasi cocok'}
                    </span>
                  </span>
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-11 px-4 bg-[#0F172A] hover:bg-[#0284C7] text-white font-semibold text-sm rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Memverifikasi &amp; Mendaftarkan...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>Aktivasi Akun</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Footer */}
            <footer className="border-t border-slate-100 pt-5 mt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
              <div>
                Sudah memiliki akun?{' '}
                <Link href="/login" className="text-[#0284C7] font-semibold hover:underline">
                  Masuk ke Portal
                </Link>
              </div>
              <span className="text-[11px] text-slate-400">Unit PPM • Poltek SSN 2026</span>
            </footer>
          </div>
        </section>
      </main>
    </div>
  );
}
