'use client';

import React, { useState } from 'react';
import { Archive, ClipboardCheck, Clock } from 'lucide-react';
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
    <NeoBrutalModal
      isOpen={isOpen && Boolean(proposal)}
      onClose={onClose}
      title={
        isReportMode
          ? 'Penerimaan & Pengarsipan Laporan Akhir'
          : 'Verifikasi Kelengkapan & Penomoran Proposal'
      }
      subtitle={
        isReportMode
          ? 'SLA Pengarsipan Laporan Staf Data PPM: 15 Menit'
          : 'SLA Pemeriksaan Kelengkapan Berkas: 30 Menit'
      }
      icon={
        isReportMode ? (
          <Archive className="w-4 h-4" />
        ) : (
          <ClipboardCheck className="w-4 h-4" />
        )
      }
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold text-[#161615]">
            {proposal.nomorProposal || 'Belum Bernomor'}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#E0F2FE] border border-[#161615] text-[#0C4A6E]">
            <Clock className="w-3 h-3" />
            {isReportMode ? 'SLA Arsip: 15 Menit' : 'SLA Cek Berkas: 30 Menit'}
          </span>
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <p className="text-[11px] text-[#4A4945]">
          Pemohon (Snapshot):{' '}
          <strong className="text-[#161615]">
            {proposal.snapshotNama || proposal.pemohon?.namaLengkap || '-'}
          </strong>{' '}
          (<span className="font-mono">{proposal.snapshotNip || proposal.pemohon?.nip || '-'}</span>)
          • {proposal.snapshotProdi || proposal.prodi}
        </p>
        <a
          href={apiUrl(`/api/proposals/${proposal.id}/summary-sheet`)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0C4A6E] underline decoration-2 underline-offset-2 hover:text-[#161615]"
        >
          Unduh Lembar Pengesahan Otomatis (PDF)
        </a>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setApproved(true)}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              approved
                ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">
              {isReportMode ? 'Terima & Arsipkan (DIARSIPKAN)' : 'Lengkap & Terbitkan Nomor'}
            </span>
            <span className="block text-[11px] mt-1">
              {isReportMode
                ? 'Simpan laporan akhir resmi ke database PPM'
                : 'Teruskan ke Sekretaris PPM untuk cek POK'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setApproved(false)}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              !approved
                ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">
              {isReportMode ? 'Kembalikan Perbaikan Laporan' : 'Tidak Lengkap / Kembalikan'}
            </span>
            <span className="block text-[11px] mt-1">
              Kembalikan ke Pemohon untuk dilengkapi
            </span>
          </button>
        </div>

        {!isReportMode && approved && (
          <div>
            <label className={NB_LABEL_CLASS}>
              Nomor Proposal (Opsional — Otomatis jika dikosongkan)
            </label>
            <input
              type="text"
              className={`${NB_INPUT_CLASS} font-mono`}
              placeholder="Contoh: PRP-PEN-2026-006"
              value={nomorProposal}
              onChange={(e) => setNomorProposal(e.target.value)}
            />
          </div>
        )}

        <div>
          <label className={NB_LABEL_CLASS}>
            Catatan Pemeriksaan {approved ? '(Opsional)' : '*'}
          </label>
          <textarea
            rows={3}
            required={!approved}
            className={NB_INPUT_CLASS}
            placeholder="Catatan kelengkapan administrasi atau pengarsipan..."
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
            className={approved ? NB_BTN_PRIMARY : NB_BTN_DANGER}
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
    </NeoBrutalModal>
  );
}
