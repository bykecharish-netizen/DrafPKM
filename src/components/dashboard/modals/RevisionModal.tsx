'use client';

import React, { useState } from 'react';
import { Clock, UploadCloud } from 'lucide-react';
import { formatSlaCountdown, type SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';
import {
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
  validateClientPdfFile,
} from '@/components/dashboard/ui/NeoBrutalModal';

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

    // ASVS v5.0.0-5.2.1 & v5.0.0-5.2.2: Pra-validasi ukuran (<=10 MB), ekstensi, MIME, dan magic bytes %PDF-
    const fileError = await validateClientPdfFile(file);
    if (fileError || !file) {
      setErrorMessage(fileError || 'Berkas perbaikan proposal format .PDF wajib diunggah.');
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
    <NeoBrutalModal
      isOpen={isOpen && Boolean(proposal)}
      onClose={onClose}
      title="Unggah Perbaikan / Revisi Proposal"
      subtitle="Perbarui dokumen PDF sesuai catatan penelaah atau verifikator"
      icon={<UploadCloud className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-2">
        <div className="flex items-center justify-between font-mono">
          <span className="text-[#4A4945]">Nomor Proposal:</span>
          <span className="font-bold text-[#161615]">
            {proposal.nomorProposal || proposal.id}
          </span>
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#4A4945] pt-1 border-t border-[#161615]/15">
          <span>
            Pengusul:{' '}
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
            Prodi / Unit:{' '}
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
        {slaInfo && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FEF3C7] border border-[#161615] text-[#78350F] font-mono text-[11px] font-bold">
            <Clock className="w-3.5 h-3.5" />
            <span>{slaInfo}</span>
          </div>
        )}
        {returnReason && (
          <div className="p-2.5 rounded bg-[#FCE4E4] border border-[#161615] text-[#991B1B]">
            <span className="text-[11px] font-bold uppercase font-mono">
              Catatan Pengembalian:
            </span>
            <p className="mt-0.5 text-[#161615]">{returnReason}</p>
          </div>
        )}
      </div>

      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className={NB_LABEL_CLASS}>Ringkasan Perbaikan / Tanggapan Revisi</label>
          <textarea
            rows={3}
            className={NB_INPUT_CLASS}
            placeholder="Jelaskan perbaikan yang telah dilakukan terhadap catatan revisi..."
            value={catatanRevisi}
            onChange={(e) => setCatatanRevisi(e.target.value)}
          />
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Berkas Dokumen Revisi (.PDF maks 10 MB) *</label>
          <input
            accept=".pdf,application/pdf"
            className="w-full p-2 border-2 border-[#161615] rounded-md bg-white text-xs text-[#4A4945] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-[1.5px] file:border-[#161615] file:text-xs file:font-bold file:bg-[#FEF3C7] file:text-[#78350F] cursor-pointer"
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
            {isLoading ? 'Mengunggah...' : 'Unggah Berkas Revisi'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
