'use client';

import React, { useState } from 'react';

interface KapusApproveModalProps {
  isOpen: boolean;
  proposal: {
    id: string;
    judul: string;
    no_agenda: string | null;
    no_registrasi: string | null;
    tahap: string;
    status: string;
    skor_rata_rata: number | null;
  } | null;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}

export default function KapusApproveModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: KapusApproveModalProps) {
  const [decision, setDecision] = useState<'FORWARD_DIREKTUR' | 'APPROVE_MONEV' | 'RETURN_REVISION'>(
    'FORWARD_DIREKTUR'
  );
  const [catatan, setCatatan] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setErrorMessage('Kata sandi konfirmasi wajib diisi untuk pengesahan Kapus PPM.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/proposals/${proposal.id}/kapus-approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          catatan: catatan.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan keputusan Kapus PPM');
      }

      setPassword('');
      setCatatan('');
      onClose();
      onSuccess(data.message || 'Keputusan Kepala Pusat PPM berhasil disahkan.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E2E8F0] my-8">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-2">
            <span className="material-symbols-outlined text-[#1D5FD6]">verified</span>
            <h3 className="text-base font-bold text-[#0B1F4B]">
              Persetujuan &amp; Rekomendasi Kapus PPM
            </h3>
          </div>
          <button
            type="button"
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
            onClick={onClose}
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {errorMessage && (
          <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
            {errorMessage}
          </div>
        )}

        <div className="mt-4 p-3 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-1">
          <div className="flex items-center justify-between font-mono">
            <span className="text-slate-500">{proposal.no_registrasi || proposal.no_agenda}</span>
            <span className="font-semibold text-[#0B1F4B]">
              Tahap: {proposal.tahap}
              {proposal.skor_rata_rata !== null ? ` • Skor: ${proposal.skor_rata_rata}` : ''}
            </span>
          </div>
          <p className="font-semibold text-[#0B1F4B] leading-snug">{proposal.judul}</p>
        </div>

        <form className="mt-4 space-y-3.5" onSubmit={handleSubmit}>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Keputusan Kepala Pusat PPM
            </label>
            <select
              className="w-full text-xs rounded-lg border border-slate-300 py-2 px-3 bg-white"
              value={decision}
              onChange={(e) =>
                setDecision(
                  e.target.value as 'FORWARD_DIREKTUR' | 'APPROVE_MONEV' | 'RETURN_REVISION'
                )
              }
            >
              <option value="FORWARD_DIREKTUR">
                Setujui &amp; Teruskan ke Penetapan Direktur (MENUNGGU_PENETAPAN)
              </option>
              <option value="APPROVE_MONEV">
                Sahkan Laporan / Rekap Monev Akhir (SELESAI)
              </option>
              <option value="RETURN_REVISION">
                Kembalikan ke Pengusul untuk Perbaikan (REVISI)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan Pimpinan PPM (Opsional)
            </label>
            <textarea
              rows={3}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Ringkasan rekomendasi atau catatan verifikasi lintas tahap..."
              className="w-full text-xs rounded-lg border border-slate-300 p-2.5 bg-white focus:border-[#1D5FD6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Konfirmasi Kata Sandi Kapus PPM <span className="text-rose-500">*</span>
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi akun untuk pengesahan digital"
              className="w-full text-xs rounded-lg border border-slate-300 py-2 px-3 bg-white focus:border-[#1D5FD6] focus:outline-none"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-4 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#132E6B] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoading ? 'Mengesahkan...' : 'Sahkan Keputusan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
