'use client';

import React, { useState } from 'react';
import { AlertCircle, Clock, UploadCloud, X } from 'lucide-react';
import { formatSlaCountdown, type SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface RevisionModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function RevisionModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: RevisionModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [catatanRevisi, setCatatanRevisi] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const slaInfo = formatSlaCountdown(proposal.slaRevisiBatasAt, 'SLA Revisi (3 Hari)');
  const returnReason =
    proposal.catatanKaprodi ||
    proposal.catatanKelengkapan ||
    proposal.catatanAnggaranPok ||
    proposal.disposisiDirekturCatatan ||
    null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!file) {
      setErrorMessage('Berkas perbaikan proposal format .PDF wajib diunggah.');
      return;
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Format berkas harus berupa dokumen .PDF yang sah.');
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (catatanRevisi.trim()) {
        formData.append('catatanRevisi', catatanRevisi.trim());
      }

      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/revision`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengunggah berkas revisi');
      }

      setFile(null);
      setCatatanRevisi('');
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
        <div className="h-[2px] w-full bg-[#BE123C]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <UploadCloud className="w-5 h-5 text-[#B45309]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Unggah Perbaikan / Revisi Proposal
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
              <span className="text-slate-500">Nomor Proposal:</span>
              <span className="font-semibold text-[#1D5FD6]">
                {proposal.nomorProposal || proposal.id}
              </span>
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            {slaInfo && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] font-mono text-[11px] font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>{slaInfo}</span>
              </div>
            )}
            {returnReason && (
              <div className="pt-2 border-t border-[#E2E8F0]">
                <span className="text-[11px] font-semibold text-[#BE123C]">
                  Catatan Pengembalian:
                </span>
                <p className="text-slate-700 mt-0.5">{returnReason}</p>
              </div>
            )}
          </div>

          <form className="mt-4 space-y-3.5" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Ringkasan Perbaikan / Tanggapan Revisi
              </label>
              <textarea
                rows={3}
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Jelaskan perbaikan yang telah dilakukan terhadap catatan revisi..."
                value={catatanRevisi}
                onChange={(e) => setCatatanRevisi(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Berkas Dokumen Revisi (.PDF maks 10 MB) *
              </label>
              <input
                accept=".pdf,application/pdf"
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#FFFBEB] file:text-[#B45309]"
                required
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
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
                className="px-4 py-2 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isLoading ? 'Mengunggah...' : 'Unggah Berkas Revisi'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
