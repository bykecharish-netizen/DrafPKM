'use client';

import React, { useState } from 'react';
import { Wallet } from 'lucide-react';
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

interface CheckPokModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function CheckPokModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: CheckPokModalProps) {
  const [available, setAvailable] = useState(true);
  const [paguAnggaran, setPaguAnggaran] = useState('');
  const [catatan, setCatatan] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const parsedPagu = paguAnggaran.trim() ? Number(paguAnggaran) : undefined;
      if (parsedPagu !== undefined && (Number.isNaN(parsedPagu) || parsedPagu < 0)) {
        throw new Error('Pagu anggaran harus berupa angka non-negatif.');
      }

      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/check-pok`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          available,
          paguAnggaran: parsedPagu,
          catatan: catatan.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan pemeriksaan anggaran POK');
      }

      setPaguAnggaran('');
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
      title="Pemeriksaan Ketersediaan Anggaran POK PPM"
      subtitle="Verifikasi ketersediaan mata anggaran sebelum penunjukan 3 Pereviu Internal"
      icon={<Wallet className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1">
        <span className="font-mono text-[11px] font-bold text-[#161615]">
          {proposal.nomorProposal || proposal.id}
        </span>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <p className="text-[11px] text-[#4A4945]">
          Pemohon: {proposal.pemohon?.namaLengkap || '-'} • {proposal.prodi}
        </p>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setAvailable(true)}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              available
                ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Anggaran POK Tersedia</span>
            <span className="block text-[11px] mt-1">
              Teruskan ke Kepala Pusat PPM untuk penunjukan 3 pereviu
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAvailable(false)}
            className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
              !available
                ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
            }`}
          >
            <span className="font-extrabold block">Anggaran Tidak Sesuai / Kosong</span>
            <span className="block text-[11px] mt-1">
              Informasikan ke Pemohon bahwa POK belum tersedia
            </span>
          </button>
        </div>

        {available && (
          <div>
            <label className={NB_LABEL_CLASS}>Estimasi Pagu Anggaran (Rp)</label>
            <input
              type="number"
              min={0}
              step={100000}
              className={`${NB_INPUT_CLASS} font-mono`}
              placeholder="Contoh: 45000000"
              value={paguAnggaran}
              onChange={(e) => setPaguAnggaran(e.target.value)}
            />
          </div>
        )}

        <div>
          <label className={NB_LABEL_CLASS}>
            Catatan POK &amp; Referensi MAK {!available && '*'}
          </label>
          <textarea
            rows={3}
            required={!available}
            className={NB_INPUT_CLASS}
            placeholder="Contoh: Tersedia pada MAK 525119 POK Pusat PPM TA 2026..."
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
            className={available ? NB_BTN_PRIMARY : NB_BTN_DANGER}
          >
            {isLoading
              ? 'Menyimpan...'
              : available
              ? 'Teruskan ke Kapus PPM'
              : 'Kirim Notifikasi ke Pemohon'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
