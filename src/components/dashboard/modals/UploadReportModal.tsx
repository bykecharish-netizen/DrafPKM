'use client';

import React, { useState } from 'react';
import { Clock, FileCheck2 } from 'lucide-react';
import {
  formatSlaCountdown,
  getAdminDocLabel,
  type SopProposalItem,
} from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';
import {
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
  validateClientPdfFile,
} from '@/components/dashboard/ui/NeoBrutalModal';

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

    // ASVS v5.0.0-5.2.1 & v5.0.0-5.2.2: Pra-validasi ukuran (<=10 MB), ekstensi, MIME, dan magic bytes %PDF-
    const fileError = await validateClientPdfFile(file);
    if (fileError || !file) {
      setErrorMessage(fileError || 'Berkas laporan akhir format .PDF wajib diunggah.');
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
    <NeoBrutalModal
      isOpen={isOpen && Boolean(proposal)}
      onClose={onClose}
      title="Unggah Laporan Akhir Kegiatan"
      subtitle="Penyerahan laporan akhir ke Staf Data PPM untuk pengarsipan"
      icon={<FileCheck2 className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
          <span className="font-bold text-[#161615]">
            {proposal.nomorProposal || proposal.id}
          </span>
          <span className="font-bold text-[#14532D]">
            {getAdminDocLabel(proposal.jenisKegiatan)}:{' '}
            {proposal.nomorDokumenAdministrasi || '-'}
          </span>
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#4A4945] pt-1 border-t border-[#161615]/15">
          <span>
            Ketua / Snapshot:{' '}
            <strong className="text-[#161615]">
              {proposal.snapshotNama || proposal.pemohon?.namaLengkap || '-'}
            </strong>
          </span>
          <span>
            NIP:{' '}
            <strong className="font-mono text-[#161615]">
              {proposal.snapshotNip || proposal.pemohon?.nip || '-'}
            </strong>
          </span>
          <span>
            Prodi:{' '}
            <strong className="text-[#161615]">
              {proposal.snapshotProdi || proposal.prodi}
            </strong>
          </span>
          <span>
            Kegiatan:{' '}
            <strong className="text-[#161615]">
              {proposal.jenisKegiatan === 'PENELITIAN' ? 'Penelitian' : 'PkM'}
            </strong>
          </span>
          {proposal.members && proposal.members.length > 0 && (
            <span className="sm:col-span-2">
              Anggota Tim:{' '}
              <strong className="text-[#161615]">
                {proposal.members.map((m) => m.user?.namaLengkap || '-').join(', ')}
              </strong>
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-0.5">
          {executionSla && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#DCEEE2] border border-[#161615] text-[#14532D] font-mono text-[10px] font-bold">
              <Clock className="w-3 h-3" />
              <span>{executionSla}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E0F2FE] border border-[#161615] text-[#0C4A6E] font-mono text-[10px] font-bold">
            Batas serah laporan pasca-selesai: 2 Hari
          </span>
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className={NB_LABEL_CLASS}>
            Berkas PDF Laporan Akhir (.PDF maks 10 MB) *
          </label>
          <input
            accept=".pdf,application/pdf"
            className="w-full p-2 border-2 border-[#161615] rounded-md bg-white text-xs text-[#4A4945] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-[1.5px] file:border-[#161615] file:text-xs file:font-bold file:bg-[#DCEEE2] file:text-[#14532D] cursor-pointer"
            required
            type="file"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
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
          <button type="submit" disabled={isLoading} className={NB_BTN_PRIMARY}>
            {isLoading ? 'Mengunggah...' : 'Serahkan Laporan Akhir'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
