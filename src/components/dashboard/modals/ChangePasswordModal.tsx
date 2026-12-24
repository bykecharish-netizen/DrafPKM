'use client';

import React, { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { apiUrl } from '@/lib/utils/basePath';

export interface ChangePasswordModalProps {
  isOpen: boolean;
  forced?: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const INPUT_CLASS =
  'w-full h-11 px-3.5 text-sm bg-white text-[#161615] placeholder:text-[#4A4945]/60 border-2 border-[#161615] rounded-md transition-shadow focus:outline-none focus:bg-[#FFFDF7] focus:shadow-[3px_3px_0px_#161615] disabled:opacity-60 disabled:cursor-not-allowed';

export default function ChangePasswordModal({
  isOpen,
  forced = false,
  onClose,
  onSuccess,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const hasMinLength = newPassword.length >= 12;
  const hasRecommendedLength = newPassword.length >= 15;
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  const handleClose = () => {
    if (forced || isSubmitting) return;
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setErrorMessage(null);
    setSuccessMessage(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (newPassword.length < 12) {
      setErrorMessage('Kata sandi baru minimal 12 karakter (disarankan 15+ karakter).');
      return;
    }

    if (newPassword.length > 128) {
      setErrorMessage('Kata sandi baru maksimal 128 karakter.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/auth/change-password'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengganti kata sandi');
      }

      // ASVS v5.0.0-14.3.1: Bersihkan seluruh state kata sandi plaintext setelah sukses
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMessage(data.message || 'Kata sandi berhasil diperbarui.');

      setTimeout(() => {
        onSuccess?.();
        if (!forced) {
          onClose();
        }
      }, 900);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat mengganti kata sandi';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-modal-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#161615]/60 flex items-center justify-center p-4"
    >
      <div className="relative bg-white border-2 border-[#161615] rounded-xl max-w-md w-full shadow-[6px_6px_0px_#161615] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAF7F0] border-b-2 border-[#161615] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-md bg-[#F3B72B] border-2 border-[#161615] flex items-center justify-center text-[#161615]">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2
                id="change-password-modal-title"
                className="text-sm font-extrabold text-[#161615] tracking-tight"
              >
                {forced ? 'Wajib Ganti Kata Sandi Awal' : 'Ganti Kata Sandi Akun'}
              </h2>
              <p className="text-[11px] text-[#4A4945]">
                {forced
                  ? 'Perbarui kata sandi awal sebelum mengakses fitur SIM-PKM.'
                  : 'Sesi Anda akan diregenerasi otomatis setelah perubahan.'}
              </p>
            </div>
          </div>

          {!forced && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Tutup dialog ganti kata sandi"
              className="p-1.5 rounded-md border-2 border-[#161615] bg-white hover:bg-[#FCE4E4] text-[#161615] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {successMessage && (
            <div
              role="status"
              className="p-3 bg-[#DCEEE2] border-2 border-[#161615] rounded-md text-xs text-[#14532D] font-medium flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="p-3 bg-[#FCE4E4] border-2 border-[#161615] rounded-md text-xs text-[#991B1B] font-medium flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="cp-current"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              {forced ? 'KODE AKTIVASI / SANDI SAAT INI' : 'KATA SANDI SAAT INI'}
            </label>
            <div className="relative">
              <input
                id="cp-current"
                type={showCurrent ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Masukkan kata sandi saat ini"
                className={`${INPUT_CLASS} pr-10`}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? 'Sembunyikan sandi saat ini' : 'Tampilkan sandi saat ini'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded text-[#4A4945] hover:text-[#161615] hover:bg-[#F6F3EB] cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="cp-new"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              KATA SANDI BARU
            </label>
            <div className="relative">
              <input
                id="cp-new"
                type={showNew ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Min. 12 karakter (disarankan frasa 15+ karakter)"
                className={`${INPUT_CLASS} pr-10`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? 'Sembunyikan sandi baru' : 'Tampilkan sandi baru'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded text-[#4A4945] hover:text-[#161615] hover:bg-[#F6F3EB] cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="cp-confirm"
              className="block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]"
            >
              KONFIRMASI KATA SANDI BARU
            </label>
            <input
              id="cp-confirm"
              type={showNew ? 'text' : 'password'}
              required
              autoComplete="new-password"
              placeholder="Ulangi kata sandi baru"
              className={`${INPUT_CLASS} ${passwordsMismatch ? 'bg-[#FCE4E4]' : ''}`}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#161615] font-mono ${
                hasMinLength ? 'bg-[#DCEEE2] text-[#14532D] font-semibold' : 'bg-[#F6F3EB] text-[#4A4945]'
              }`}
            >
              <Check className="w-3 h-3" />
              <span>
                {hasRecommendedLength
                  ? '15+ karakter (disarankan)'
                  : 'Min. 12 karakter (bebas spasi/UTF-8)'}
              </span>
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#161615] font-mono ${
                passwordsMatch
                  ? 'bg-[#DCEEE2] text-[#14532D] font-semibold'
                  : passwordsMismatch
                  ? 'bg-[#FCE4E4] text-[#991B1B] font-semibold'
                  : 'bg-[#F6F3EB] text-[#4A4945]'
              }`}
            >
              <Check className="w-3 h-3" />
              <span>{passwordsMismatch ? 'Belum cocok' : 'Konfirmasi cocok'}</span>
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#161615]/15">
            {!forced && (
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="h-10 px-4 rounded-md border-2 border-[#161615] bg-[#F6F3EB] hover:bg-[#EBE5D6] text-xs font-bold text-[#161615] cursor-pointer"
              >
                Batal
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-10 px-5 rounded-md border-2 border-[#161615] bg-[#E04F16] hover:bg-[#C94310] text-xs font-bold text-white shadow-[3px_3px_0px_#161615] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Menyimpan...' : 'Simpan Kata Sandi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
