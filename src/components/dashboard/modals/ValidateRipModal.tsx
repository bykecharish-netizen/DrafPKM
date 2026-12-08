'use client';

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface ValidateRipModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function ValidateRipModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: ValidateRipModalProps) {
  const [approved, setApproved] = useState(true);
  const [catatan, setCatatan] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (catatan.trim().length < 3) {
      setErrorMessage('Catatan validasi kesesuaian RIP/RIPKM minimal 3 karakter.');
      return;
    }

    if (approved && !password) {
      setErrorMessage('Konfirmasi kata sandi wajib diisi untuk TTE persetujuan Kaprodi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/validate-rip`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approved,
          kesesuaianRipRipkm: approved,
          catatan: catatan.trim(),
          password: approved ? password : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan validasi RIP/RIPKM');
      }

      setCatatan('');
      setPassword('');
      onClose();
      onSuccess(data.message);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0B1F4B]/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-xl max-w-lg w-full border border-[#E2E8F0] shadow-2xl my-8 overflow-hidden">
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] to-[#1D5FD6]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#1D5FD6]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Validasi Kesesuaian Tema RIP / RIPKM (Kaprodi)
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-[#0B1F4B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMessage && (
            <div className="mt-3 p-3 bg-[#FFF1F2] border border-[#FECDD3] rounded-lg text-xs text-[#BE123C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-1">
            <p className="font-mono text-[11px] text-slate-500">
              Prodi: <strong className="text-[#0B1F4B]">{proposal.prodi}</strong> •{' '}
              {proposal.pemohon?.namaLengkap || '-'}
            </p>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <p className="text-[11px] text-slate-600">
              Izin Prinsip Atasan:{' '}
              <strong className="text-[#0F766E]">
                {proposal.izinPrinsipAtasan ? 'Terlampir/Dikonfirmasi' : 'Belum'}
                {proposal.izinPrinsipNomor ? ` (${proposal.izinPrinsipNomor})` : ''}
              </strong>
            </p>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setApproved(true)}
                className={`p-3 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                  approved
                    ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Setujui &amp; TTE Tema</span>
                </span>
                <span className="block text-[11px] mt-1 opacity-85">
                  Tema sesuai RIP/RIPKM, teruskan ke Staf Data PPM
                </span>
              </button>

              <button
                type="button"
                onClick={() => setApproved(false)}
                className={`p-3 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                  !approved
                    ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Kembalikan untuk Revisi</span>
                <span className="block text-[11px] mt-1 opacity-85">
                  Tema belum selaras dengan RIP/RIPKM Prodi
                </span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Catatan Telaah Tema RIP/RIPKM *
              </label>
              <textarea
                rows={3}
                required
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Berikan catatan kesesuaian tema terhadap RIP/RIPKM program studi..."
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />
            </div>

            {approved && (
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Konfirmasi Kata Sandi Akun (TTE Kaprodi) *
                </label>
                <input
                  type="password"
                  required
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Masukkan kata sandi akun Kaprodi"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-[#F4F7FB] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  approved
                    ? 'bg-[#0F766E] hover:bg-[#0D9488]'
                    : 'bg-[#BE123C] hover:bg-[#9F1239]'
                }`}
              >
                {isLoading
                  ? 'Memproses...'
                  : approved
                  ? 'Setujui & TTE Tema'
                  : 'Kembalikan ke Pemohon'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
