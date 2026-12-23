'use client';

import React, { useState, useEffect } from 'react';
import { FilePlus2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { KELOMPOK_KEILMUAN_OPTIONS } from '@/services/profileService';
import { KEGIATAN_SCHEMES } from '@/constants/schemes';
import { apiUrl } from '@/lib/utils/basePath';
import {
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
  validateClientPdfFile,
} from '@/components/dashboard/ui/NeoBrutalModal';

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

    // ASVS v5.0.0-5.2.1 & v5.0.0-5.2.2: Pra-validasi ukuran (<=10 MB), ekstensi, MIME, dan magic bytes %PDF-
    const fileError = await validateClientPdfFile(file);
    if (fileError || !file) {
      setErrorMessage(fileError || 'Berkas draft proposal format .PDF wajib diunggah.');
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
    <NeoBrutalModal
      isOpen={isOpen}
      onClose={onClose}
      title="Pengajuan Proposal Baru (SOP 28/PS/09/2026)"
      subtitle="Identitas pemohon dan program studi diisi otomatis dari sesi terverifikasi"
      icon={<FilePlus2 className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <span className="text-[#4A4945]">Pemohon:</span>{' '}
            <strong className="text-[#161615]">{user?.namaLengkap || '-'}</strong>
          </div>
          <div>
            <span className="text-[#4A4945]">NIP:</span>{' '}
            <span className="font-mono font-bold text-[#161615]">{user?.nip || '-'}</span>
          </div>
          <div className="sm:col-span-2">
            <span className="text-[#4A4945]">Program Studi / Unit:</span>{' '}
            <strong className="text-[#161615]">{user?.prodi || 'Pusat PPM'}</strong>
          </div>
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className={NB_LABEL_CLASS}>Jenis Kegiatan *</label>
            <select
              className={NB_INPUT_CLASS}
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
              <p className="text-[11px] text-[#4A4945] mt-1">
                Dokumen pengesahan:{' '}
                <strong className="text-[#161615]">{selectedSchemeMeta.adminDocLabel}</strong>
              </p>
            )}
          </div>

          <div>
            <label className={NB_LABEL_CLASS}>Kelompok Keilmuan *</label>
            <select
              className={NB_INPUT_CLASS}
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
          <label className={NB_LABEL_CLASS}>Sub-Skema / Fokus Riset</label>
          <input
            type="text"
            className={NB_INPUT_CLASS}
            value={skema}
            onChange={(e) => setSkema(e.target.value)}
            placeholder="Contoh: Penelitian Terapan Internal Poltek SSN"
          />
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Judul Proposal *</label>
          <input
            type="text"
            required
            className={NB_INPUT_CLASS}
            placeholder="Tuliskan judul proposal secara lengkap dan jelas..."
            value={judul}
            onChange={(e) => setJudul(e.target.value)}
          />
        </div>

        {/* Konfirmasi Izin Prinsip Atasan Langsung */}
        <div className="p-3.5 rounded-lg border-2 border-[#161615] bg-[#FEF3C7]/60 space-y-2.5">
          <label className="flex items-start gap-2.5 text-xs text-[#161615] cursor-pointer">
            <input
              type="checkbox"
              checked={izinPrinsipAtasan}
              onChange={(e) => setIzinPrinsipAtasan(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#161615]"
            />
            <span>
              <strong>Wajib:</strong> Saya menyatakan telah memperoleh{' '}
              <strong>izin prinsip atasan langsung</strong> untuk melaksanakan kegiatan ini
              sesuai SOP 28/PS/09/2026.
            </span>
          </label>

          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-[#4A4945] mb-1">
              Nomor / Referensi Surat Izin Prinsip (Opsional)
            </label>
            <input
              type="text"
              className={`${NB_INPUT_CLASS} font-mono`}
              placeholder="Contoh: IP-RK/021/IX/2026"
              value={izinPrinsipNomor}
              onChange={(e) => setIzinPrinsipNomor(e.target.value)}
            />
          </div>
        </div>

        {/* Anggota Tim */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={NB_LABEL_CLASS}>Anggota Tim Dosen (Opsional)</label>
            <select
              className={NB_INPUT_CLASS}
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
            <label className={NB_LABEL_CLASS}>Peran Anggota</label>
            <input
              type="text"
              className={NB_INPUT_CLASS}
              value={peranTim}
              onChange={(e) => setPeranTim(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Berkas Draft Proposal (.PDF maks 10 MB) *</label>
          <input
            type="file"
            required
            accept=".pdf,application/pdf"
            className="w-full p-2 border-2 border-[#161615] rounded-md bg-white text-xs text-[#4A4945] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-[1.5px] file:border-[#161615] file:text-xs file:font-bold file:bg-[#F3B72B] file:text-[#161615] hover:file:bg-[#E7AA1E] cursor-pointer"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t-2 border-[#161615]">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#161615] cursor-pointer">
            <input
              type="checkbox"
              checked={isDraft}
              onChange={(e) => setIsDraft(e.target.checked)}
              className="accent-[#161615] w-4 h-4"
            />
            <span>Simpan sebagai Draft terlebih dahulu</span>
          </label>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className={NB_BTN_SECONDARY}
            >
              Batal
            </button>
            <button type="submit" disabled={isLoading} className={NB_BTN_PRIMARY}>
              {isLoading ? 'Mengunggah...' : isDraft ? 'Simpan Draft' : 'Ajukan ke Kaprodi'}
            </button>
          </div>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
