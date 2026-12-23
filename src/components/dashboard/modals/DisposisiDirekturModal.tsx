'use client';

import React, { useState } from 'react';
import { Clock, Stamp } from 'lucide-react';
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

interface DisposisiDirekturModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function DisposisiDirekturModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: DisposisiDirekturModalProps) {
  const [decision, setDecision] = useState<
    'SETUJUI_DISPOSISI' | 'KEMBALIKAN_PERBAIKAN' | 'TOLAK'
  >('SETUJUI_DISPOSISI');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (catatan.trim().length < 3) {
      setErrorMessage('Catatan disposisi Direktur wajib diisi minimal 3 karakter.');
      return;
    }

    if (!password) {
      setErrorMessage('Konfirmasi kata sandi Direktur wajib diisi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/disposisi`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          catatan: catatan.trim(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan disposisi Direktur');
      }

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
      title="Disposisi Pimpinan atas Proposal & Nota Dinas"
      subtitle="Keputusan Direktur atas usulan ber-Nota Dinas TTE Kepala Pusat PPM"
      icon={<Stamp className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1.5">
        <div className="flex items-center justify-between font-mono">
          <span className="font-bold text-[#161615]">
            Nota Dinas: {proposal.nomorNotaDinas || '-'}
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-[#FEF3C7] border border-[#161615] text-[#78350F]">
            <Clock className="w-3 h-3" />
            SLA Disposisi 1 Hari
          </span>
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <p className="text-[11px] text-[#4A4945]">
          Nomor Proposal: <span className="font-mono">{proposal.nomorProposal || '-'}</span> • TTE Kapus:{' '}
          <strong className="text-[#14532D]">
            {proposal.tteNotaDinasAt ? 'Terverifikasi' : '-'}
          </strong>
        </p>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setDecision('SETUJUI_DISPOSISI')}
            className={`p-2.5 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              decision === 'SETUJUI_DISPOSISI'
                ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Setujui Disposisi</span>
            <span className="block text-[10px] mt-0.5">Susun Sprin / Kepdir</span>
          </button>
          <button
            type="button"
            onClick={() => setDecision('KEMBALIKAN_PERBAIKAN')}
            className={`p-2.5 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              decision === 'KEMBALIKAN_PERBAIKAN'
                ? 'bg-[#FEF3C7] text-[#78350F] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Arahan Perbaikan</span>
            <span className="block text-[10px] mt-0.5">Kembalikan proposal</span>
          </button>
          <button
            type="button"
            onClick={() => setDecision('TOLAK')}
            className={`p-2.5 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              decision === 'TOLAK'
                ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Tolak Usulan</span>
            <span className="block text-[10px] mt-0.5">Hentikan proses</span>
          </button>
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Arahan / Catatan Disposisi Direktur *</label>
          <textarea
            rows={3}
            required
            className={NB_INPUT_CLASS}
            placeholder="Tuliskan disposisi persetujuan atau arahan perbaikan Direktur..."
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
          />
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Konfirmasi Kata Sandi Akun Direktur *</label>
          <input
            type="password"
            required
            autoComplete="current-password"
            className={NB_INPUT_CLASS}
            placeholder="Masukkan kata sandi akun Direktur"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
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
            className={decision === 'TOLAK' ? NB_BTN_DANGER : NB_BTN_PRIMARY}
          >
            {isLoading ? 'Menyimpan...' : 'Sahkan Disposisi'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
