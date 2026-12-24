'use client';

import React, { useState } from 'react';
import { FileSignature } from 'lucide-react';
import { getAdminDocLabel, type SopProposalItem } from '@/types/proposal';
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

interface DokumenAdminModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  activeRole: string;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function DokumenAdminModal({
  isOpen,
  proposal,
  activeRole,
  onClose,
  onSuccess,
}: DokumenAdminModalProps) {
  const [subAction, setSubAction] = useState<'PROCEED' | 'RETURN_DRAFT'>('PROCEED');
  const [nomorDokumen, setNomorDokumen] = useState('');
  const [catatan, setCatatan] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  // ASVS v5.0.0-14.3.1: Hapus kata sandi plaintext dari state klien saat modal ditutup
  const handleClose = () => {
    setPassword('');
    setErrorMessage(null);
    onClose();
  };

  const docTitle = getAdminDocLabel(proposal.jenisKegiatan);
  const isAdminUmum = activeRole === 'ADMIN_UMUM_PPM';
  const isKapus = activeRole === 'KAPUS_PPM';
  const isDirektur = activeRole === 'DIREKTUR';

  const resolvedApiAction = isAdminUmum
    ? 'SUBMIT_DRAFT'
    : subAction === 'RETURN_DRAFT'
    ? 'RETURN_DRAFT'
    : isKapus
    ? 'APPROVE_DRAFT'
    : 'SIGN_ADMIN_DOC';

  const needsPassword =
    resolvedApiAction === 'APPROVE_DRAFT' || resolvedApiAction === 'SIGN_ADMIN_DOC';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (needsPassword && !password) {
      setErrorMessage('Konfirmasi kata sandi wajib diisi untuk tindakan pengesahan.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/admin-document`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: resolvedApiAction,
          nomorDokumenAdministrasi:
            isAdminUmum && nomorDokumen.trim() ? nomorDokumen.trim() : undefined,
          catatan: catatan.trim() || undefined,
          password: needsPassword ? password : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Gagal memproses ${docTitle}`);
      }

      setNomorDokumen('');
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
    <NeoBrutalModal
      isOpen={isOpen && Boolean(proposal)}
      onClose={handleClose}
      title={
        isAdminUmum
          ? `Penyusunan Draf ${docTitle}`
          : isKapus
          ? `Pemeriksaan Draf ${docTitle}`
          : `Pengesahan ${docTitle} (Direktur)`
      }
      subtitle="Dokumen pelaksanaan resmi sesuai jenis kegiatan SOP 28/PS/09/2026"
      icon={<FileSignature className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
          <span className="font-bold text-[#161615]">
            {proposal.nomorProposal || proposal.id}
          </span>
          <span className="px-2 py-0.5 rounded bg-[#E0F2FE] border border-[#161615] text-[#0C4A6E] font-bold">
            {docTitle}
          </span>
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <p className="text-[11px] text-[#4A4945]">
          Pengusul:{' '}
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
        {proposal.nomorDokumenAdministrasi && (
          <p className="font-mono text-[11px] text-[#4A4945]">
            Nomor Dokumen: <strong className="text-[#161615]">{proposal.nomorDokumenAdministrasi}</strong>
          </p>
        )}
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        {isAdminUmum && (
          <div>
            <label className={NB_LABEL_CLASS}>
              Nomor {docTitle} (Opsional — Otomatis jika kosong)
            </label>
            <input
              type="text"
              className={`${NB_INPUT_CLASS} font-mono`}
              placeholder={
                proposal.jenisKegiatan === 'PENELITIAN'
                  ? 'Contoh: SPRIN-PPM/2026/001'
                  : 'Contoh: KEPDIR-PPM/2026/001'
              }
              value={nomorDokumen}
              onChange={(e) => setNomorDokumen(e.target.value)}
            />
          </div>
        )}

        {(isKapus || isDirektur) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSubAction('PROCEED')}
              className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
                subAction === 'PROCEED'
                  ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                  : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
              }`}
            >
              <span className="font-extrabold block">
                {isKapus ? 'Setujui Draf & Teruskan' : `Sahkan ${docTitle}`}
              </span>
              <span className="block text-[11px] mt-0.5">
                {isKapus
                  ? 'Teruskan untuk pengesahan Direktur'
                  : 'Mulai masa pelaksanaan (SLA 180 hari)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubAction('RETURN_DRAFT')}
              className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
                subAction === 'RETURN_DRAFT'
                  ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                  : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
              }`}
            >
              <span className="font-extrabold block">Kembalikan ke Admin Umum</span>
              <span className="block text-[11px] mt-0.5">Draf perlu diperbaiki</span>
            </button>
          </div>
        )}

        <div>
          <label className={NB_LABEL_CLASS}>Catatan Dokumen Administrasi</label>
          <textarea
            rows={2}
            className={NB_INPUT_CLASS}
            placeholder="Catatan pemeriksaan atau nomor referensi surat..."
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
          />
        </div>

        {needsPassword && (
          <div>
            <label className={NB_LABEL_CLASS}>Konfirmasi Kata Sandi Akun *</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              className={NB_INPUT_CLASS}
              placeholder="Masukkan kata sandi akun untuk tanda tangan pengesahan"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        )}

        <div className="pt-3 border-t-2 border-[#161615] flex justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={isLoading}
            className={NB_BTN_SECONDARY}
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className={
              !isAdminUmum && subAction === 'RETURN_DRAFT' ? NB_BTN_DANGER : NB_BTN_PRIMARY
            }
          >
            {isLoading
              ? 'Memproses...'
              : isAdminUmum
              ? `Ajukan Draf ${docTitle}`
              : subAction === 'RETURN_DRAFT'
              ? 'Kembalikan Draf'
              : isKapus
              ? 'Setujui Draf ke Direktur'
              : `Sahkan ${docTitle}`}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
