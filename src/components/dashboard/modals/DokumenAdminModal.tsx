'use client';

import React, { useState } from 'react';
import { AlertCircle, FileSignature, X } from 'lucide-react';
import { getAdminDocLabel, type SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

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
              <FileSignature className="w-5 h-5 text-[#0F766E]" />
              <h3 className="text-base font-bold text-[#0B1F4B]">
                {isAdminUmum
                  ? `Penyusunan Draf ${docTitle}`
                  : isKapus
                  ? `Pemeriksaan Draf ${docTitle}`
                  : `Pengesahan ${docTitle} (Direktur)`}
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

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-1">
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#1D5FD6] font-semibold">
                {proposal.nomorProposal || proposal.id}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D5FD6] font-semibold">
                {docTitle}
              </span>
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            {proposal.nomorDokumenAdministrasi && (
              <p className="font-mono text-[11px] text-slate-600">
                Nomor Dokumen: <strong>{proposal.nomorDokumenAdministrasi}</strong>
              </p>
            )}
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            {isAdminUmum && (
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Nomor {docTitle} (Opsional — Otomatis jika kosong)
                </label>
                <input
                  type="text"
                  className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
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
                  className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                    subAction === 'PROCEED'
                      ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                      : 'border-[#E2E8F0] bg-white text-slate-600'
                  }`}
                >
                  <span className="font-bold block">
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
                  className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                    subAction === 'RETURN_DRAFT'
                      ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                      : 'border-[#E2E8F0] bg-white text-slate-600'
                  }`}
                >
                  <span className="font-bold block">Kembalikan ke Admin Umum</span>
                  <span className="block text-[11px] mt-0.5">Draf perlu diperbaiki</span>
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Catatan Dokumen Administrasi
              </label>
              <textarea
                rows={2}
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Catatan pemeriksaan atau nomor referensi surat..."
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />
            </div>

            {needsPassword && (
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Konfirmasi Kata Sandi Akun *
                </label>
                <input
                  type="password"
                  required
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Masukkan kata sandi akun untuk tanda tangan pengesahan"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isLoading}
                className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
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
        </div>
      </div>
    </div>
  );
}
