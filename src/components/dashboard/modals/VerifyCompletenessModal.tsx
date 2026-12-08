'use client';

import React, { useState } from 'react';
import { AlertCircle, Archive, ClipboardCheck, Clock, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface VerifyCompletenessModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  mode: 'COMPLETENESS' | 'ARCHIVE_REPORT';
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function VerifyCompletenessModal({
  isOpen,
  proposal,
  mode,
  onClose,
  onSuccess,
}: VerifyCompletenessModalProps) {
  const [approved, setApproved] = useState(true);
  const [nomorProposal, setNomorProposal] = useState('');
  const [catatan, setCatatan] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const isReportMode = mode === 'ARCHIVE_REPORT';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const endpoint = isReportMode
        ? apiUrl(`/api/proposals/${proposal.id}/report`)
        : apiUrl(`/api/proposals/${proposal.id}/verify-completeness`);

      const payload = isReportMode
        ? {
            approved,
            catatan: catatan.trim() || undefined,
          }
        : {
            complete: approved,
            nomorProposal: nomorProposal.trim() || undefined,
            catatan: catatan.trim() || undefined,
          };

      const res = await fetch(endpoint, {
        method: isReportMode ? 'PATCH' : 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan verifikasi Staf Data PPM');
      }

      setNomorProposal('');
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
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] to-[#0F766E]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              {isReportMode ? (
                <Archive className="w-5 h-5 text-[#0F766E]" />
              ) : (
                <ClipboardCheck className="w-5 h-5 text-[#1D5FD6]" />
              )}
              <h3 className="text-base font-bold text-[#0B1F4B]">
                {isReportMode
                  ? 'Penerimaan & Pengarsipan Laporan Akhir'
                  : 'Verifikasi Kelengkapan & Penomoran Proposal'}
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
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-slate-500">
                {proposal.nomorProposal || 'Belum Bernomor'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D5FD6]">
                <Clock className="w-3 h-3" />
                {isReportMode ? 'SLA Arsip: 15 Menit' : 'SLA Cek Berkas: 30 Menit'}
              </span>
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <p className="text-[11px] text-slate-500">
              Pemohon: {proposal.pemohon?.namaLengkap || '-'} • {proposal.prodi}
            </p>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setApproved(true)}
                className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                  approved
                    ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">
                  {isReportMode ? 'Terima & Arsipkan (DIARSIPKAN)' : 'Lengkap & Terbitkan Nomor'}
                </span>
                <span className="block text-[11px] mt-1 opacity-85">
                  {isReportMode
                    ? 'Simpan laporan akhir resmi ke database PPM'
                    : 'Teruskan ke Sekretaris PPM untuk cek POK'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setApproved(false)}
                className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                  !approved
                    ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                    : 'border-[#E2E8F0] bg-white text-slate-600'
                }`}
              >
                <span className="font-bold block">
                  {isReportMode ? 'Kembalikan Perbaikan Laporan' : 'Tidak Lengkap / Kembalikan'}
                </span>
                <span className="block text-[11px] mt-1 opacity-85">
                  Kembalikan ke Pemohon untuk dilengkapi
                </span>
              </button>
            </div>

            {!isReportMode && approved && (
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Nomor Proposal (Opsional — Otomatis jika dikosongkan)
                </label>
                <input
                  type="text"
                  className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Contoh: PRP-PEN-2026-006"
                  value={nomorProposal}
                  onChange={(e) => setNomorProposal(e.target.value)}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Catatan Pemeriksaan {approved ? '(Opsional)' : '*'}
              </label>
              <textarea
                rows={3}
                required={!approved}
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Catatan kelengkapan administrasi atau pengarsipan..."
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
                  approved
                    ? 'bg-[#0F766E] hover:bg-[#0D9488]'
                    : 'bg-[#BE123C] hover:bg-[#9F1239]'
                }`}
              >
                {isLoading
                  ? 'Menyimpan...'
                  : isReportMode
                  ? approved
                    ? 'Arsipkan ke Database PPM'
                    : 'Kembalikan Laporan'
                  : approved
                  ? 'Verifikasi & Teruskan ke POK'
                  : 'Kembalikan ke Pemohon'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
