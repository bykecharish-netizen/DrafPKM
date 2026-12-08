'use client';

import React, { useState } from 'react';
import { AlertCircle, Clock, Stamp, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface DisposisiDirekturModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function DisposisiDirekturModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: DisposisiDirekturModalProps) {
  const [decision, setDecision] = useState<
    'SETUJUI_DISPOSISI' | 'KEMBALIKAN_PERBAIKAN' | 'TOLAK'
  >('SETUJUI_DISPOSISI');
  const [catatan, setCatatan] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (catatan.trim().length < 3) {
      setErrorMessage('Catatan disposisi Direktur wajib diisi minimal 3 karakter.');
      return;
    }

    if (!password) {
      setErrorMessage('Konfirmasi kata sandi Direktur wajib diisi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/disposisi`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          catatan: catatan.trim(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan disposisi Direktur');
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
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#0F766E]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <Stamp className="w-5 h-5 text-[#C8962E]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Disposisi Pimpinan atas Proposal &amp; Nota Dinas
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

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-1.5">
            <div className="flex items-center justify-between font-mono">
              <span className="text-[#1D5FD6] font-semibold">
                Nota Dinas: {proposal.nomorNotaDinas || '-'}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309]">
                <Clock className="w-3 h-3" />
                SLA Disposisi 1 Hari
              </span>
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <p className="text-[11px] text-slate-500">
              Nomor Proposal: {proposal.nomorProposal || '-'} • TTE Kapus:{' '}
              {proposal.tteNotaDinasAt ? 'Terverifikasi' : '-'}
            </p>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDecision('SETUJUI_DISPOSISI')}
                className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                  decision === 'SETUJUI_DISPOSISI'
                    ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Setujui Disposisi</span>
                <span className="block text-[10px] mt-0.5">Susun Sprin / Kepdir</span>
              </button>
              <button
                type="button"
                onClick={() => setDecision('KEMBALIKAN_PERBAIKAN')}
                className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                  decision === 'KEMBALIKAN_PERBAIKAN'
                    ? 'border-[#B45309] bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Arahan Perbaikan</span>
                <span className="block text-[10px] mt-0.5">Kembalikan proposal</span>
              </button>
              <button
                type="button"
                onClick={() => setDecision('TOLAK')}
                className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                  decision === 'TOLAK'
                    ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Tolak Usulan</span>
                <span className="block text-[10px] mt-0.5">Hentikan proses</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Arahan / Catatan Disposisi Direktur *
              </label>
              <textarea
                rows={3}
                required
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Tuliskan disposisi persetujuan atau arahan perbaikan Direktur..."
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Konfirmasi Kata Sandi Akun Direktur *
              </label>
              <input
                type="password"
                required
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Masukkan kata sandi akun Direktur"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isLoading ? 'Menyimpan...' : 'Sahkan Disposisi'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
