'use client';

import React, { useState, useEffect } from 'react';
import { AlertCircle, FilePlus2, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { KELOMPOK_KEILMUAN_OPTIONS } from '@/services/profileService';
import { KEGIATAN_SCHEMES } from '@/constants/schemes';
import { apiUrl } from '@/lib/utils/basePath';

interface ProposalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (message?: string) => void;
}

interface DirectoryUserOption {
  id: string;
  nip: string;
  namaLengkap: string;
  gelar: string | null;
  prodi: string | null;
  roles: string[];
}

export default function ProposalModal({ isOpen, onClose, onSuccess }: ProposalModalProps) {
  const { user } = useAuth();

  const [jenisKegiatan, setJenisKegiatan] = useState<'PENELITIAN' | 'PENGABDIAN_MASYARAKAT'>(
    'PENELITIAN'
  );
  const [skema, setSkema] = useState('Penelitian Terapan Internal Poltek SSN');
  const [judul, setJudul] = useState('');
  const [kelompokOverride, setKelompokOverride] = useState<string | null>(null);
  const kelompokKeilmuan =
    kelompokOverride ?? user?.kelompokKeilmuan ?? 'Kriptografi Terapan';
  const [izinPrinsipAtasan, setIzinPrinsipAtasan] = useState(false);
  const [izinPrinsipNomor, setIzinPrinsipNomor] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [peranTim, setPeranTim] = useState('Anggota Peneliti');
  const [isDraft, setIsDraft] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const [availableUsers, setAvailableUsers] = useState<DirectoryUserOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    fetch(apiUrl('/api/users'), {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.data)) {
          setAvailableUsers(
            data.data.filter((u: DirectoryUserOption) => u.id !== user?.id)
          );
        }
      })
      .catch(() => {});
  }, [isOpen, user?.id]);

  if (!isOpen) return null;

  const selectedSchemeMeta = KEGIATAN_SCHEMES.find((k) => k.code === jenisKegiatan);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (judul.trim().length < 5) {
      setErrorMessage('Judul proposal minimal 5 karakter.');
      return;
    }

    if (!izinPrinsipAtasan) {
      setErrorMessage(
        'Konfirmasi izin prinsip atasan langsung wajib dicentang sesuai SOP 28/PS/09/2026.'
      );
      return;
    }

    if (!file) {
      setErrorMessage('Berkas draft proposal format .PDF wajib diunggah.');
      return;
    }

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Format berkas wajib .PDF yang sah.');
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append('judul', judul.trim());
      formData.append('jenisKegiatan', jenisKegiatan);
      if (skema.trim()) formData.append('skema', skema.trim());
      formData.append('kelompokKeilmuan', kelompokKeilmuan);
      formData.append('izinPrinsipAtasan', 'true');
      if (izinPrinsipNomor.trim()) {
        formData.append('izinPrinsipNomor', izinPrinsipNomor.trim());
      }
      formData.append('isDraft', isDraft ? 'true' : 'false');
      formData.append('file', file);

      if (selectedMemberId) {
        formData.append(
          'anggota',
          JSON.stringify([{ userId: selectedMemberId, peranTim: peranTim.trim() }])
        );
      }

      const res = await fetch(apiUrl('/api/proposals'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengajukan proposal');
      }

      setJudul('');
      setIzinPrinsipNomor('');
      setIzinPrinsipAtasan(false);
      setSelectedMemberId('');
      setFile(null);
      onClose();
      onSuccess?.(data.message);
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
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#1D5FD6]" />

        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] inline-flex items-center justify-center">
                <FilePlus2 className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-base font-bold text-[#0B1F4B]">
                  Pengajuan Proposal Baru (SOP 28/PS/09/2026)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Identitas pemohon dan program studi diisi otomatis dari sesi terverifikasi
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F4B] hover:bg-[#F4F7FB] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMessage && (
            <div className="mt-4 p-3 bg-[#FFF1F2] border border-[#FECDD3] rounded-lg text-xs text-[#BE123C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <span className="text-slate-500">Pemohon:</span>{' '}
                <strong className="text-[#0B1F4B]">{user?.namaLengkap || '-'}</strong>
              </div>
              <div>
                <span className="text-slate-500">NIP:</span>{' '}
                <span className="font-mono font-semibold text-[#0B1F4B]">{user?.nip || '-'}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Program Studi / Unit:</span>{' '}
                <strong className="text-[#1D5FD6]">{user?.prodi || 'Pusat PPM'}</strong>
              </div>
            </div>
          </div>

          <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Jenis Kegiatan *
                </label>
                <select
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white text-[#0B1F4B]"
                  value={jenisKegiatan}
                  onChange={(e) => {
                    const val = e.target.value as 'PENELITIAN' | 'PENGABDIAN_MASYARAKAT';
                    setJenisKegiatan(val);
                    setSkema(
                      val === 'PENELITIAN'
                        ? 'Penelitian Terapan Internal Poltek SSN'
                        : 'PkM Kemitraan Masyarakat Poltek SSN'
                    );
                    setPeranTim(
                      val === 'PENELITIAN' ? 'Anggota Peneliti' : 'Anggota Pelaksana PkM'
                    );
                  }}
                >
                  <option value="PENELITIAN">Penelitian</option>
                  <option value="PENGABDIAN_MASYARAKAT">
                    Pengabdian kepada Masyarakat (PkM)
                  </option>
                </select>
                {selectedSchemeMeta && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Dokumen pengesahan akhir:{' '}
                    <strong className="text-[#0B1F4B]">{selectedSchemeMeta.adminDocLabel}</strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Kelompok Keilmuan *
                </label>
                <select
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white text-[#0B1F4B]"
                  value={kelompokKeilmuan}
                  onChange={(e) => setKelompokOverride(e.target.value)}
                >
                  {KELOMPOK_KEILMUAN_OPTIONS.map((kk) => (
                    <option key={kk} value={kk}>
                      {kk}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Sub-Skema / Fokus Riset
              </label>
              <input
                type="text"
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white text-[#0B1F4B]"
                value={skema}
                onChange={(e) => setSkema(e.target.value)}
                placeholder="Contoh: Penelitian Terapan Internal Poltek SSN"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Judul Proposal *
              </label>
              <input
                type="text"
                required
                className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white text-[#0B1F4B]"
                placeholder="Tuliskan judul proposal secara lengkap dan jelas..."
                value={judul}
                onChange={(e) => setJudul(e.target.value)}
              />
            </div>

            {/* Konfirmasi Izin Prinsip Atasan Langsung */}
            <div className="p-3.5 rounded-xl border border-[#DBEAFE] bg-[#EFF6FF]/60 space-y-2.5">
              <label className="flex items-start gap-2.5 text-xs text-[#0B1F4B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={izinPrinsipAtasan}
                  onChange={(e) => setIzinPrinsipAtasan(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1D5FD6]"
                />
                <span>
                  <strong>Wajib:</strong> Saya menyatakan telah memperoleh{' '}
                  <strong>izin prinsip atasan langsung</strong> untuk melaksanakan kegiatan ini
                  sesuai SOP 28/PS/09/2026.
                </span>
              </label>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Nomor / Referensi Surat Izin Prinsip (Opsional)
                </label>
                <input
                  type="text"
                  className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-1.5 px-3 bg-white"
                  placeholder="Contoh: IP-RK/021/IX/2026"
                  value={izinPrinsipNomor}
                  onChange={(e) => setIzinPrinsipNomor(e.target.value)}
                />
              </div>
            </div>

            {/* Anggota Tim */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Anggota Tim Dosen (Opsional)
                </label>
                <select
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                >
                  <option value="">-- Tidak ada / Tambah anggota --</option>
                  {availableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.namaLengkap} ({u.nip} • {u.prodi || '-'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Peran Anggota
                </label>
                <input
                  type="text"
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  value={peranTim}
                  onChange={(e) => setPeranTim(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                Berkas Draft Proposal (.PDF maks 10 MB) *
              </label>
              <input
                type="file"
                required
                accept=".pdf,application/pdf"
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#EFF6FF] file:text-[#1D5FD6] hover:file:bg-[#DBEAFE]"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0]">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDraft}
                  onChange={(e) => setIsDraft(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Simpan sebagai Draft terlebih dahulu</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-[#F4F7FB] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isLoading
                    ? 'Mengunggah...'
                    : isDraft
                    ? 'Simpan Draft'
                    : 'Ajukan ke Kaprodi'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
