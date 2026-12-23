'use client';

import React, { useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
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

interface ValidateRipModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function ValidateRipModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: ValidateRipModalProps) {
  const [approved, setApproved] = useState(true);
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
      setErrorMessage('Catatan validasi kesesuaian RIP/RIPKM minimal 3 karakter.');
      return;
    }

    if (approved && !password) {
      setErrorMessage('Konfirmasi kata sandi wajib diisi untuk TTE persetujuan Kaprodi.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/validate-rip`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approved,
          kesesuaianRipRipkm: approved,
          catatan: catatan.trim(),
          password: approved ? password : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan validasi RIP/RIPKM');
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
      title="Validasi Kesesuaian Tema RIP / RIPKM (Kaprodi)"
      subtitle="Pemeriksaan keselarasan topik penelitian/PkM program studi"
      icon={<ShieldCheck className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1">
        <p className="font-mono text-[11px] text-[#4A4945]">
          Prodi: <strong className="text-[#161615]">{proposal.prodi}</strong> •{' '}
          {proposal.pemohon?.namaLengkap || '-'}
        </p>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <p className="text-[11px] text-[#4A4945]">
          Izin Prinsip Atasan:{' '}
          <strong className="text-[#14532D]">
            {proposal.izinPrinsipAtasan ? 'Terlampir/Dikonfirmasi' : 'Belum'}
            {proposal.izinPrinsipNomor ? ` (${proposal.izinPrinsipNomor})` : ''}
          </strong>
        </p>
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
            <span className="font-extrabold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>Setujui &amp; TTE Tema</span>
            </span>
            <span className="block text-[11px] mt-1">
              Tema sesuai RIP/RIPKM, teruskan ke Staf Data PPM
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
            <span className="font-extrabold block">Kembalikan untuk Revisi</span>
            <span className="block text-[11px] mt-1">
              Tema belum selaras dengan RIP/RIPKM Prodi
            </span>
          </button>
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Catatan Telaah Tema RIP/RIPKM *</label>
          <textarea
            rows={3}
            required
            className={NB_INPUT_CLASS}
            placeholder="Berikan catatan kesesuaian tema terhadap RIP/RIPKM program studi..."
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
          />
        </div>

        {approved && (
          <div>
            <label className={NB_LABEL_CLASS}>Konfirmasi Kata Sandi Akun (TTE Kaprodi) *</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              className={NB_INPUT_CLASS}
              placeholder="Masukkan kata sandi akun Kaprodi"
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
            className={approved ? NB_BTN_PRIMARY : NB_BTN_DANGER}
          >
            {isLoading
              ? 'Memproses...'
              : approved
              ? 'Setujui & TTE Tema'
              : 'Kembalikan ke Pemohon'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
