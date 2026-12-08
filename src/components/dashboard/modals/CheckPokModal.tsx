'use client';

import React, { useState } from 'react';
import { AlertCircle, Wallet, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface CheckPokModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function CheckPokModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: CheckPokModalProps) {
  const [available, setAvailable] = useState(true);
  const [paguAnggaran, setPaguAnggaran] = useState('');
  const [catatan, setCatatan] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const parsedPagu = paguAnggaran.trim() ? Number(paguAnggaran) : undefined;
      if (parsedPagu !== undefined && (Number.isNaN(parsedPagu) || parsedPagu < 0)) {
        throw new Error('Pagu anggaran harus berupa angka non-negatif.');
      }

      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/check-pok`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          available,
          paguAnggaran: parsedPagu,
          catatan: catatan.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan pemeriksaan anggaran POK');
      }

      setPaguAnggaran('');
      setCatatan('');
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
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] to-[#C8962E]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#C8962E]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Pemeriksaan Ketersediaan Anggaran POK PPM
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
            <span className="font-mono text-[11px] text-[#1D5FD6] font-semibold">
              {proposal.nomorProposal || proposal.id}
            </span>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <p className="text-[11px] text-slate-500">
              Pemohon: {proposal.pemohon?.namaLengkap || '-'} • {proposal.prodi}
            </p>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAvailable(true)}
                className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                  available
                    ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Anggaran POK Tersedia</span>
                <span className="block text-[11px] mt-1 opacity-85">
                  Teruskan ke Kepala Pusat PPM untuk penunjukan 3 pereviu
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAvailable(false)}
                className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                  !available
                    ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Anggaran Tidak Sesuai / Kosong</span>
                <span className="block text-[11px] mt-1 opacity-85">
                  Informasikan ke Pemohon bahwa POK belum tersedia
                </span>
              </button>
            </div>

            {available && (
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Estimasi Pagu Anggaran (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Contoh: 45000000"
                  value={paguAnggaran}
                  onChange={(e) => setPaguAnggaran(e.target.value)}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Catatan POK &amp; Referensi MAK {!available && '*'}
              </label>
              <textarea
                rows={3}
                required={!available}
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Contoh: Tersedia pada MAK 525119 POK Pusat PPM TA 2026..."
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />
            </div>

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
                  available
                    ? 'bg-[#0B1F4B] hover:bg-[#1D5FD6]'
                    : 'bg-[#BE123C] hover:bg-[#9F1239]'
                }`}
              >
                {isLoading
                  ? 'Menyimpan...'
                  : available
                  ? 'Teruskan ke Kapus PPM'
                  : 'Kirim Notifikasi ke Pemohon'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
