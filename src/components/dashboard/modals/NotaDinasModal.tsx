'use client';

import React, { useState } from 'react';
import { Clock, FileCheck, Send } from 'lucide-react';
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

interface NotaDinasModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  activeRole: string;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function NotaDinasModal({
  isOpen,
  proposal,
  activeRole,
  onClose,
  onSuccess,
}: NotaDinasModalProps) {
  const [kapusAction, setKapusAction] = useState<'SIGN_TTE' | 'RETURN_DRAFT'>('SIGN_TTE');
  const [nomorNotaDinas, setNomorNotaDinas] = useState('');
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

  const isKapus = activeRole === 'KAPUS_PPM';
  const isAlreadySignedTte = Boolean(proposal.tteNotaDinasAt);
  const adminAction: 'SUBMIT_DRAFT' | 'FORWARD_DIREKTUR' = isAlreadySignedTte
    ? 'FORWARD_DIREKTUR'
    : 'SUBMIT_DRAFT';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const action = isKapus ? kapusAction : adminAction;
    if (action === 'SIGN_TTE' && !password) {
      setErrorMessage('Konfirmasi kata sandi wajib diisi untuk TTE Nota Dinas Kapus PPM.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/nota-dinas`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          nomorNotaDinas: nomorNotaDinas.trim() || undefined,
          catatan: catatan.trim() || undefined,
          password: action === 'SIGN_TTE' ? password : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses Nota Dinas Pengantar');
      }

      setNomorNotaDinas('');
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
        isKapus
          ? 'Pemeriksaan & TTE Nota Dinas Pengantar'
          : isAlreadySignedTte
          ? 'Sampaikan Proposal & Nota Dinas ke Direktur'
          : 'Penyusunan Draf Nota Dinas Pengantar'
      }
      subtitle="Koordinasi administrasi Nota Dinas Pengantar Fase 4"
      icon={
        isAlreadySignedTte ? (
          <Send className="w-4 h-4" />
        ) : (
          <FileCheck className="w-4 h-4" />
        )
      }
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1.5">
        <div className="flex items-center justify-between font-mono">
          <span className="font-bold text-[#161615]">
            {proposal.nomorProposal || proposal.id}
          </span>
          {!isKapus && !isAlreadySignedTte && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-[#FEF3C7] border border-[#161615] text-[#78350F]">
              <Clock className="w-3 h-3" />
              SLA Draf 180 Menit
            </span>
          )}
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
        {proposal.nomorNotaDinas && (
          <p className="font-mono text-[11px] text-[#4A4945]">
            Nomor Nota Dinas: <strong className="text-[#161615]">{proposal.nomorNotaDinas}</strong>{' '}
            {proposal.tteNotaDinasAt ? '• Sudah TTE Kapus PPM' : '• Menunggu TTE Kapus PPM'}
          </p>
        )}
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        {!isKapus && !isAlreadySignedTte && (
          <div>
            <label className={NB_LABEL_CLASS}>
              Nomor Nota Dinas (Opsional — Otomatis jika kosong)
            </label>
            <input
              type="text"
              className={`${NB_INPUT_CLASS} font-mono`}
              placeholder="Contoh: ND-PPM/011/2026"
              value={nomorNotaDinas}
              onChange={(e) => setNomorNotaDinas(e.target.value)}
            />
          </div>
        )}

        {isKapus && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setKapusAction('SIGN_TTE')}
                className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
                  kapusAction === 'SIGN_TTE'
                    ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                    : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
                }`}
              >
                <span className="font-extrabold block">Setujui &amp; Bubuhkan TTE</span>
                <span className="block text-[11px] mt-0.5">
                  Nota Dinas siap diteruskan ke Direktur
                </span>
              </button>
              <button
                type="button"
                onClick={() => setKapusAction('RETURN_DRAFT')}
                className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
                  kapusAction === 'RETURN_DRAFT'
                    ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                    : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
                }`}
              >
                <span className="font-extrabold block">Kembalikan ke Admin Umum</span>
                <span className="block text-[11px] mt-0.5">Perlu perbaikan redaksi draf</span>
              </button>
            </div>

            {kapusAction === 'SIGN_TTE' && (
              <div>
                <label className={NB_LABEL_CLASS}>
                  Konfirmasi Kata Sandi Akun (TTE Kapus PPM) *
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  className={NB_INPUT_CLASS}
                  placeholder="Masukkan kata sandi Kepala Pusat PPM"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}
          </>
        )}

        <div>
          <label className={NB_LABEL_CLASS}>Catatan Administrasi</label>
          <textarea
            rows={2}
            className={NB_INPUT_CLASS}
            placeholder="Keterangan tambahan penyusunan atau pemeriksaan Nota Dinas..."
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
          />
        </div>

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
            className={isKapus && kapusAction === 'RETURN_DRAFT' ? NB_BTN_DANGER : NB_BTN_PRIMARY}
          >
            {isLoading
              ? 'Memproses...'
              : isKapus
              ? kapusAction === 'SIGN_TTE'
                ? 'Bubuhkan TTE Nota Dinas'
                : 'Kembalikan Draf'
              : isAlreadySignedTte
              ? 'Sampaikan ke Direktur'
              : 'Ajukan Draf ke Kapus PPM'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
