'use client';

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, FileText, Lock, X } from 'lucide-react';
import { formatSlaCountdown, type SopProposalItem } from '@/types/proposal';
import { isSafeUrl } from '@/lib/security/sanitization';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';

interface ReviewModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function ReviewModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: ReviewModalProps) {
  const initialOwnReview = proposal?.reviews?.[0];
  const [skorSubstansi, setSkorSubstansi] = useState(initialOwnReview?.skorSubstansi ?? 80);
  const [skorMetodologi, setSkorMetodologi] = useState(initialOwnReview?.skorMetodologi ?? 80);
  const [skorLuaran, setSkorLuaran] = useState(initialOwnReview?.skorLuaran ?? 80);
  const [rekomendasiHasil, setRekomendasiHasil] = useState<'DITERIMA' | 'REVISI' | 'DITOLAK'>(
    initialOwnReview?.rekomendasiHasil === 'REVISI' || initialOwnReview?.rekomendasiHasil === 'DITOLAK'
      ? initialOwnReview.rekomendasiHasil
      : 'DITERIMA'
  );
  const [catatanPenilaian, setCatatanPenilaian] = useState(
    initialOwnReview?.catatanPenilaian ?? ''
  );
  const [isLocked, setIsLocked] = useState(false);
  const [password, setPassword] = useState('');

  const [statusVerifikasi, setStatusVerifikasi] = useState<'DISETUJUI' | 'PERLU_PERBAIKAN_ULANG'>(
    'DISETUJUI'
  );
  const [catatanVerifikasi, setCatatanVerifikasi] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !proposal) return null;

  const isVerifyRevisionMode = proposal.status === 'MENUNGGU_VERIFIKASI_REVISI';
  const totalScore =
    Math.round((skorSubstansi * 0.35 + skorMetodologi * 0.35 + skorLuaran * 0.3) * 10) / 10;

  const slaLabel = isVerifyRevisionMode
    ? formatSlaCountdown(proposal.slaCekRevisiBatasAt, 'SLA Cek Revisi (1 Hari)')
    : formatSlaCountdown(proposal.slaReviuBatasAt, 'SLA Reviu (10 Hari)');

  const handleOpenDocument = async () => {
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/document`), {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await res.json();
      const targetUrl: string | undefined = data.downloadUrl || data.documentUrl;
      if (res.ok && targetUrl && isSafeUrl(targetUrl)) {
        const resolved = targetUrl.startsWith('/') ? withBasePath(targetUrl) : targetUrl;
        window.open(resolved, '_blank', 'noopener,noreferrer');
      } else {
        setErrorMessage('Dokumen tidak tersedia atau gagal diverifikasi keamanannya.');
      }
    } catch {
      setErrorMessage('Gagal mengambil tautan dokumen proposal.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (catatanPenilaian.trim().length < 5) {
      setErrorMessage('Catatan telaah minimal 5 karakter.');
      return;
    }

    if (isLocked && !password) {
      setErrorMessage('Konfirmasi kata sandi wajib diisi untuk mengunci Form Penilaian.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/reviews/${proposal.id}`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skorSubstansi,
          skorMetodologi,
          skorLuaran,
          rekomendasiHasil,
          catatanPenilaian: catatanPenilaian.trim(),
          isLocked,
          password: isLocked ? password : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan Form Penilaian Proposal');
      }

      onClose();
      onSuccess(data.message);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitVerifyRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (catatanVerifikasi.trim().length < 3) {
      setErrorMessage('Catatan pemeriksaan revisi minimal 3 karakter.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/reviews/${proposal.id}/verify-revision`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          statusVerifikasi,
          catatanVerifikasi: catatanVerifikasi.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan hasil pemeriksaan revisi');
      }

      setCatatanVerifikasi('');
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
      <div className="bg-white rounded-xl max-w-2xl w-full border border-[#E2E8F0] shadow-2xl my-8 overflow-hidden">
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] to-[#0F766E]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div>
              <h3 className="text-base font-bold text-[#0B1F4B]">
                {isVerifyRevisionMode
                  ? 'Pemeriksaan Revisi Proposal (Pereviu Internal)'
                  : 'Form Penilaian Proposal (Blind Review)'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Identitas pengusul dan penilaian 2 pereviu lainnya dirahasiakan
              </p>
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

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold text-[#1D5FD6]">
                {proposal.nomorProposal || proposal.id}
              </span>
              {slaLabel && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] font-mono text-[11px]">
                  <Clock className="w-3 h-3" />
                  <span>{slaLabel}</span>
                </span>
              )}
            </div>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-500">
                Pemohon: <strong>[PENELAAHAN ANONIM]</strong>
              </span>
              <button
                type="button"
                onClick={handleOpenDocument}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-[11px] font-semibold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Unduh Naskah Anonim (.PDF)</span>
              </button>
            </div>
          </div>

          {isVerifyRevisionMode ? (
            <form className="mt-4 space-y-4" onSubmit={handleSubmitVerifyRevision}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setStatusVerifikasi('DISETUJUI')}
                  className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                    statusVerifikasi === 'DISETUJUI'
                      ? 'border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]'
                      : 'border-[#E2E8F0] bg-white text-slate-600'
                  }`}
                >
                  <span className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Revisi Sesuai &amp; Disetujui</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusVerifikasi('PERLU_PERBAIKAN_ULANG')}
                  className={`p-3 rounded-xl border text-left text-xs cursor-pointer ${
                    statusVerifikasi === 'PERLU_PERBAIKAN_ULANG'
                      ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]'
                      : 'border-[#E2E8F0] bg-white text-slate-600'
                  }`}
                >
                  <span className="font-bold block">Perlu Perbaikan Ulang</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Catatan Pemeriksaan Revisi *
                </label>
                <textarea
                  rows={3}
                  required
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Jelaskan hasil pengecekan perbaikan naskah revisi..."
                  value={catatanVerifikasi}
                  onChange={(e) => setCatatanVerifikasi(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isLoading ? 'Menyimpan...' : 'Simpan Verifikasi Revisi'}
                </button>
              </div>
            </form>
          ) : (
            <form className="mt-4 space-y-4" onSubmit={handleSubmitReview}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                    Substansi &amp; Urgensi (35%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={skorSubstansi}
                    onChange={(e) => setSkorSubstansi(Number(e.target.value))}
                    className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                    Metodologi &amp; Desain (35%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={skorMetodologi}
                    onChange={(e) => setSkorMetodologi(Number(e.target.value))}
                    className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                    Target Luaran &amp; RAB (30%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={skorLuaran}
                    onChange={(e) => setSkorLuaran(Number(e.target.value))}
                    className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0]">
                <div className="text-xs">
                  <span className="text-slate-500">Total Skor Terbobot:</span>{' '}
                  <strong className="font-mono text-base text-[#0B1F4B]">{totalScore} / 100</strong>
                </div>
                <div>
                  <select
                    value={rekomendasiHasil}
                    onChange={(e) =>
                      setRekomendasiHasil(e.target.value as 'DITERIMA' | 'REVISI' | 'DITOLAK')
                    }
                    className="w-full text-xs font-semibold rounded-lg border border-[#E2E8F0] py-1.5 px-3 bg-white"
                  >
                    <option value="DITERIMA">Rekomendasi: DITERIMA</option>
                    <option value="REVISI">Rekomendasi: REVISI</option>
                    <option value="DITOLAK">Rekomendasi: DITOLAK</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Catatan Evaluasi Tertulis *
                </label>
                <textarea
                  rows={3}
                  required
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Tuliskan masukan substansi, metodologi, atau hal yang perlu diperbaiki..."
                  value={catatanPenilaian}
                  onChange={(e) => setCatatanPenilaian(e.target.value)}
                />
              </div>

              <div className="p-3 rounded-xl border border-[#DBEAFE] bg-[#EFF6FF]/60 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0B1F4B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isLocked}
                    onChange={(e) => setIsLocked(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <Lock className="w-3.5 h-3.5 text-[#1D5FD6]" />
                  <span>Kunci Penilaian Permanen &amp; Tanda Tangan Digital</span>
                </label>

                {isLocked && (
                  <input
                    type="password"
                    required
                    placeholder="Masukkan kata sandi akun Pereviu untuk mengunci penilaian"
                    className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                )}
              </div>

              <div className="flex justify-end gap-2">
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
                    ? 'Menyimpan...'
                    : isLocked
                    ? 'Kunci & Kirim Penilaian'
                    : 'Simpan Draft Penilaian'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
