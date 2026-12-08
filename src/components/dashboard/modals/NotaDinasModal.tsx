'use client';

import React, { useState } from 'react';
import { AlertCircle, Clock, FileCheck, Send, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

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
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0B1F4B]/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-xl max-w-lg w-full border border-[#E2E8F0] shadow-2xl my-8 overflow-hidden">
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] to-[#1D5FD6]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              {isAlreadySignedTte ? (
                <Send className="w-5 h-5 text-[#0F766E]" />
              ) : (
                <FileCheck className="w-5 h-5 text-[#1D5FD6]" />
              )}
              <h3 className="text-base font-bold text-[#0B1F4B]">
                {isKapus
                  ? 'Pemeriksaan & TTE Nota Dinas Pengantar'
                  : isAlreadySignedTte
                  ? 'Sampaikan Proposal & Nota Dinas ke Direktur'
                  : 'Penyusunan Draf Nota Dinas Pengantar'}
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

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-1.5">
            <div className="flex items-center justify-between font-mono">
              <span className="text-[#1D5FD6] font-semibold">
                {proposal.nomorProposal || proposal.id}
              </span>
              {!isKapus && !isAlreadySignedTte && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D5FD6]">
                  <Clock className="w-3 h-3" />
                  SLA Draf 180 Menit
                </span>
              )}
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            {proposal.nomorNotaDinas && (
              <p className="font-mono text-[11px] text-slate-600">
                Nomor Nota Dinas: <strong>{proposal.nomorNotaDinas}</strong>{' '}
                {proposal.tteNotaDinasAt ? '• ✅ Sudah TTE Kapus PPM' : '• Menunggu TTE Kapus PPM'}
              </p>
            )}
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            {!isKapus && !isAlreadySignedTte && (
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Nomor Nota Dinas (Opsional — Otomatis jika kosong)
                </label>
                <input
                  type="text"
                  className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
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
                    className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                      kapusAction === 'SIGN_TTE'
                        ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                        : 'border-[#E2E8F0] bg-white text-slate-600'
                    }`}
                  >
                    <span className="font-bold block">Setujui &amp; Bubuhkan TTE</span>
                    <span className="block text-[11px] mt-0.5">
                      Nota Dinas siap diteruskan ke Direktur
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setKapusAction('RETURN_DRAFT')}
                    className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                      kapusAction === 'RETURN_DRAFT'
                        ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                        : 'border-[#E2E8F0] bg-white text-slate-600'
                    }`}
                  >
                    <span className="font-bold block">Kembalikan ke Admin Umum</span>
                    <span className="block text-[11px] mt-0.5">Perlu perbaikan redaksi draf</span>
                  </button>
                </div>

                {kapusAction === 'SIGN_TTE' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                      Konfirmasi Kata Sandi Akun (TTE Kapus PPM) *
                    </label>
                    <input
                      type="password"
                      required
                      className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                      placeholder="Masukkan kata sandi Kepala Pusat PPM"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Catatan Administrasi
              </label>
              <textarea
                rows={2}
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                placeholder="Keterangan tambahan penyusunan atau pemeriksaan Nota Dinas..."
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />
            </div>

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
                className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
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
        </div>
      </div>
    </div>
  );
}
