'use client';

import React, { useState } from 'react';
import { CheckCircle2, Clock, FileText, Lock, ClipboardCheck } from 'lucide-react';
import { formatSlaCountdown, type SopProposalItem } from '@/types/proposal';
import { isSafeUrl } from '@/lib/security/sanitization';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';
import {
  NB_BTN_DARK,
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
} from '@/components/dashboard/ui/NeoBrutalModal';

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

  // ASVS v5.0.0-14.3.1: Hapus kata sandi plaintext dari state klien saat modal ditutup
  const handleClose = () => {
    setPassword('');
    setErrorMessage(null);
    onClose();
  };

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

      setPassword('');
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
        isVerifyRevisionMode
          ? 'Pemeriksaan Revisi Proposal (Pereviu Internal)'
          : 'Form Penilaian Proposal (Blind Review)'
      }
      subtitle="Identitas pengusul dan penilaian 2 pereviu lainnya dirahasiakan"
      icon={<ClipboardCheck className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono font-bold text-[#161615]">
            {proposal.nomorProposal || proposal.id}
          </span>
          {slaLabel && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF3C7] border border-[#161615] text-[#78350F] font-mono text-[11px] font-bold">
              <Clock className="w-3 h-3" />
              <span>{slaLabel}</span>
            </span>
          )}
        </div>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-[#4A4945]">
            Pemohon: <strong className="text-[#161615]">[PENELAAHAN ANONIM]</strong>
          </span>
          <button
            type="button"
            onClick={handleOpenDocument}
            className={`${NB_BTN_DARK} inline-flex items-center gap-1.5 text-[11px] py-1.5 px-3`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Unduh Naskah Anonim (.PDF)</span>
          </button>
        </div>
      </div>

      {isVerifyRevisionMode ? (
        <form className="space-y-4" onSubmit={handleSubmitVerifyRevision}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setStatusVerifikasi('DISETUJUI')}
              className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
                statusVerifikasi === 'DISETUJUI'
                  ? 'bg-[#DCEEE2] text-[#14532D] shadow-[3px_3px_0px_#161615]'
                  : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
              }`}
            >
              <span className="font-extrabold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Revisi Sesuai &amp; Disetujui</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStatusVerifikasi('PERLU_PERBAIKAN_ULANG')}
              className={`p-3 rounded-lg border-2 border-[#161615] text-left text-xs transition-all cursor-pointer ${
                statusVerifikasi === 'PERLU_PERBAIKAN_ULANG'
                  ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[3px_3px_0px_#161615]'
                  : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
              }`}
            >
              <span className="font-extrabold block">Perlu Perbaikan Ulang</span>
            </button>
          </div>

          <div>
            <label className={NB_LABEL_CLASS}>Catatan Pemeriksaan Revisi *</label>
            <textarea
              rows={3}
              required
              className={NB_INPUT_CLASS}
              placeholder="Jelaskan hasil pengecekan perbaikan naskah revisi..."
              value={catatanVerifikasi}
              onChange={(e) => setCatatanVerifikasi(e.target.value)}
            />
          </div>

          <div className="pt-3 border-t-2 border-[#161615] flex justify-end gap-2.5">
            <button type="button" onClick={handleClose} className={NB_BTN_SECONDARY}>
              Batal
            </button>
            <button type="submit" disabled={isLoading} className={NB_BTN_PRIMARY}>
              {isLoading ? 'Menyimpan...' : 'Simpan Verifikasi Revisi'}
            </button>
          </div>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmitReview}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={NB_LABEL_CLASS}>Substansi &amp; Urgensi (35%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={skorSubstansi}
                onChange={(e) => setSkorSubstansi(Number(e.target.value))}
                className={`${NB_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={NB_LABEL_CLASS}>Metodologi &amp; Desain (35%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={skorMetodologi}
                onChange={(e) => setSkorMetodologi(Number(e.target.value))}
                className={`${NB_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={NB_LABEL_CLASS}>Target Luaran &amp; RAB (30%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={skorLuaran}
                onChange={(e) => setSkorLuaran(Number(e.target.value))}
                className={`${NB_INPUT_CLASS} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3.5 rounded-lg bg-[#FAF7F0] border-2 border-[#161615]">
            <div className="text-xs">
              <span className="text-[#4A4945] font-medium">Total Skor Terbobot:</span>{' '}
              <strong className="font-mono text-base text-[#161615]">{totalScore} / 100</strong>
            </div>
            <div>
              <select
                value={rekomendasiHasil}
                onChange={(e) =>
                  setRekomendasiHasil(e.target.value as 'DITERIMA' | 'REVISI' | 'DITOLAK')
                }
                className={`${NB_INPUT_CLASS} font-bold`}
              >
                <option value="DITERIMA">Rekomendasi: DITERIMA</option>
                <option value="REVISI">Rekomendasi: REVISI</option>
                <option value="DITOLAK">Rekomendasi: DITOLAK</option>
              </select>
            </div>
          </div>

          <div>
            <label className={NB_LABEL_CLASS}>Catatan Evaluasi Tertulis *</label>
            <textarea
              rows={3}
              required
              className={NB_INPUT_CLASS}
              placeholder="Tuliskan masukan substansi, metodologi, atau hal yang perlu diperbaiki..."
              value={catatanPenilaian}
              onChange={(e) => setCatatanPenilaian(e.target.value)}
            />
          </div>

          <div className="p-3.5 rounded-lg border-2 border-[#161615] bg-[#E0F2FE]/60 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-extrabold text-[#161615] cursor-pointer">
              <input
                type="checkbox"
                checked={isLocked}
                onChange={(e) => setIsLocked(e.target.checked)}
                className="accent-[#161615] w-4 h-4"
              />
              <Lock className="w-3.5 h-3.5 text-[#0C4A6E]" />
              <span>Kunci Penilaian Permanen &amp; Tanda Tangan Digital</span>
            </label>

            {isLocked && (
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Masukkan kata sandi akun Pereviu untuk mengunci penilaian"
                className={NB_INPUT_CLASS}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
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
            <button type="submit" disabled={isLoading} className={NB_BTN_PRIMARY}>
              {isLoading
                ? 'Menyimpan...'
                : isLocked
                ? 'Kunci & Kirim Penilaian'
                : 'Simpan Draft Penilaian'}
            </button>
          </div>
        </form>
      )}
    </NeoBrutalModal>
  );
}
