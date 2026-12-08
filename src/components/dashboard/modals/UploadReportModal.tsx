'use client';

import React, { useState } from 'react';
import { AlertCircle, Clock, FileCheck2, X } from 'lucide-react';
import {
  formatSlaCountdown,
  getAdminDocLabel,
  type SopProposalItem,
} from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface UploadReportModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function UploadReportModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: UploadReportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const executionSla = formatSlaCountdown(
    proposal.slaPelaksanaanBatasAt,
    'SLA Pelaksanaan (180 Hari)'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!file) {
      setErrorMessage('Berkas laporan akhir format .PDF wajib diunggah.');
      return;
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Format berkas wajib .PDF yang sah.');
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/report`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengunggah laporan akhir');
      }

      setFile(null);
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
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] to-[#0F766E]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[#0F766E]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Unggah Laporan Akhir Kegiatan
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
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#1D5FD6] font-semibold">
                {proposal.nomorProposal || proposal.id}
              </span>
              <span className="text-[#0F766E] font-semibold">
                {getAdminDocLabel(proposal.jenisKegiatan)}:{' '}
                {proposal.nomorDokumenAdministrasi || '-'}
              </span>
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {executionSla && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#0F766E] font-mono text-[10px]">
                  <Clock className="w-3 h-3" />
                  <span>{executionSla}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] font-mono text-[10px]">
                Batas serah laporan pasca-selesai: 2 Hari
              </span>
            </div>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Berkas PDF Laporan Akhir (.PDF maks 10 MB) *
              </label>
              <input
                accept=".pdf,application/pdf"
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#ECFDF5] file:text-[#0F766E]"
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
                className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isLoading ? 'Mengunggah...' : 'Serahkan Laporan Akhir'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
