'use client';

import React, { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';
import {
  NB_BTN_DANGER,
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
} from '@/components/dashboard/ui/NeoBrutalModal';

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
    <NeoBrutalModal
      isOpen={isOpen && Boolean(proposal)}
      onClose={onClose}
      title="Koordinasi & Pemeriksaan Hasil Reviu (Sekretaris PPM)"
      subtitle="Rekap penilaian 3 Pereviu Internal untuk tindak lanjut Fase 4 atau revisi"
      icon={<ClipboardList className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1.5">
        <div className="flex items-center justify-between font-mono">
          <span className="font-bold text-[#161615]">
            {proposal.nomorProposal || proposal.id}
          </span>
          <span className="font-extrabold px-2 py-0.5 rounded bg-[#F3B72B] border border-[#161615] text-[#161615]">
            Rata-rata: {proposal.skorRataRata ?? '—'} / 100
          </span>
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
      </div>

      {/* Ringkasan 3 Pereviu */}
      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
        {reviews.map((r) => (
          <div
            key={r.reviewerSlot}
            className="p-3 rounded-lg border-2 border-[#161615] bg-white text-xs space-y-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-[#161615]">
                Slot {r.reviewerSlot}: {r.reviewer?.namaLengkap || 'Pereviu Internal'}
              </span>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="font-bold text-[#161615]">Skor: {r.skorTotal ?? '—'}</span>
                {r.rekomendasiHasil && (
                  <span className="px-2 py-0.5 rounded bg-[#FAF7F0] border border-[#161615] font-bold">
                    {r.rekomendasiHasil}
                  </span>
                )}
              </div>
            </div>
            {r.catatanPenilaian && (
              <p className="text-[#4A4945] text-[11px]">{r.catatanPenilaian}</p>
            )}
          </div>
        ))}
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setDecision('TERUSKAN_NOTA_DINAS')}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              decision === 'TERUSKAN_NOTA_DINAS'
                ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Teruskan ke Nota Dinas</span>
            <span className="block text-[10px] mt-0.5">Lanjut Fase 4 Admin Umum PPM</span>
          </button>

          <button
            type="button"
            onClick={() => setDecision('MINTA_REVISI_PEMOHON')}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              decision === 'MINTA_REVISI_PEMOHON'
                ? 'bg-[#FEF3C7] text-[#78350F] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Minta Revisi Pemohon</span>
            <span className="block text-[10px] mt-0.5">SLA perbaikan 3 hari</span>
          </button>

          <button
            type="button"
            onClick={() => setDecision('TOLAK')}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              decision === 'TOLAK'
                ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Tolak Proposal</span>
            <span className="block text-[10px] mt-0.5">Tidak lolos evaluasi</span>
          </button>
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Catatan Koordinasi Hasil Reviu</label>
          <textarea
            rows={2}
            className={NB_INPUT_CLASS}
            placeholder="Ringkasan tindak lanjut hasil reviu..."
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
          />
        </div>

        <div className="pt-3 border-t-2 border-[#161615] flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className={NB_BTN_SECONDARY}
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className={decision === 'TOLAK' ? NB_BTN_DANGER : NB_BTN_PRIMARY}
          >
            {isLoading ? 'Menyimpan...' : 'Simpan Keputusan Koordinasi'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
