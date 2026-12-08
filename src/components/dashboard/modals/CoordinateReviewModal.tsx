'use client';

import React, { useState } from 'react';
import { AlertCircle, ClipboardList, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface CoordinateReviewModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function CoordinateReviewModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: CoordinateReviewModalProps) {
  const [decision, setDecision] = useState<
    'TERUSKAN_NOTA_DINAS' | 'MINTA_REVISI_PEMOHON' | 'TOLAK'
  >('TERUSKAN_NOTA_DINAS');
  const [catatan, setCatatan] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const reviews = proposal.reviews || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/coordinate-review`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          catatan: catatan.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan koordinasi hasil reviu');
      }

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
      <div className="bg-white rounded-xl max-w-2xl w-full border border-[#E2E8F0] shadow-2xl my-8 overflow-hidden">
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#1D5FD6]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#1D5FD6]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Koordinasi &amp; Pemeriksaan Hasil Reviu (Sekretaris PPM)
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

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-2">
            <div className="flex items-center justify-between font-mono">
              <span className="text-[#1D5FD6] font-semibold">
                {proposal.nomorProposal || proposal.id}
              </span>
              <span className="font-bold text-[#0B1F4B]">
                Rata-rata: {proposal.skorRataRata ?? '—'} / 100
              </span>
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
          </div>

          {/* Ringkasan 3 Pereviu */}
          <div className="mt-4 space-y-2 max-h-56 overflow-y-auto pr-1">
            {reviews.map((r) => (
              <div
                key={r.reviewerSlot}
                className="p-3 rounded-lg border border-[#E2E8F0] bg-white text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0B1F4B]">
                    Slot {r.reviewerSlot}: {r.reviewer?.namaLengkap || 'Pereviu Internal'}
                  </span>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="font-bold text-[#1D5FD6]">Skor: {r.skorTotal ?? '—'}</span>
                    {r.rekomendasiHasil && (
                      <span className="px-2 py-0.5 rounded bg-[#F4F7FB] border border-[#E2E8F0] font-semibold">
                        {r.rekomendasiHasil}
                      </span>
                    )}
                  </div>
                </div>
                {r.catatanPenilaian && (
                  <p className="text-slate-600 text-[11px]">{r.catatanPenilaian}</p>
                )}
              </div>
            ))}
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDecision('TERUSKAN_NOTA_DINAS')}
                className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                  decision === 'TERUSKAN_NOTA_DINAS'
                    ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Teruskan ke Nota Dinas</span>
                <span className="block text-[10px] mt-0.5">
                  Lanjut Fase 4 Admin Umum PPM
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDecision('MINTA_REVISI_PEMOHON')}
                className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                  decision === 'MINTA_REVISI_PEMOHON'
                    ? 'border-[#B45309] bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">Minta Revisi Pemohon</span>
                <span className="block text-[10px] mt-0.5">SLA perbaikan 3 hari</span>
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
                <span className="font-bold block">Tolak Proposal</span>
                <span className="block text-[10px] mt-0.5">Tidak lolos evaluasi</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Catatan Koordinasi Hasil Reviu
              </label>
              <textarea
                rows={2}
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Ringkasan tindak lanjut hasil reviu..."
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
                className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isLoading ? 'Menyimpan...' : 'Simpan Keputusan Koordinasi'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
