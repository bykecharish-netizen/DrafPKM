'use client';

import React, { useState } from 'react';
import { UserCog } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { KELOMPOK_KEILMUAN_OPTIONS } from '@/constants/schemes';
import { apiUrl } from '@/lib/utils/basePath';
import {
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
} from '@/components/dashboard/ui/NeoBrutalModal';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (message?: string) => void;
}

export default function ProfileModal({ isOpen, onClose, onSuccess }: ProfileModalProps) {
  const { user, refreshUser } = useAuth();
  const [noHp, setNoHp] = useState(user?.noHp || '');
  const [kelompokKeilmuan, setKelompokKeilmuan] = useState(
    user?.kelompokKeilmuan || 'Kriptografi Terapan'
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const payload: { noHp?: string; kelompokKeilmuan?: string } = {
      kelompokKeilmuan,
    };
    if (noHp.trim()) {
      payload.noHp = noHp.trim();
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl('/api/users/profile'), {
        method: 'PATCH',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui profil.');
      }

      await refreshUser();
      onSuccess?.(data.message || 'Profil berhasil diperbarui.');
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <NeoBrutalModal
      isOpen={isOpen}
      onClose={onClose}
      title="Profil & Kontak Pengusul"
      subtitle="Identitas resmi institusi bersifat read-only dari Master Data"
      icon={<UserCog className="w-4 h-4" />}
      maxWidthClass="max-w-lg"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <span className="text-[#4A4945] block">Nama Lengkap</span>
          <strong className="text-[#161615]">
            {user.namaLengkap}
            {user.gelar ? `, ${user.gelar}` : ''}
          </strong>
        </div>
        <div>
          <span className="text-[#4A4945] block">NIP</span>
          <span className="font-mono font-bold text-[#161615]">{user.nip}</span>
        </div>
        <div>
          <span className="text-[#4A4945] block">Email Institusi</span>
          <span className="font-mono text-[#161615] break-all">{user.email}</span>
        </div>
        <div>
          <span className="text-[#4A4945] block">Program Studi / Jabatan</span>
          <strong className="text-[#161615]">
            {user.prodi || 'Pusat PPM'}
            {user.jabatan ? ` • ${user.jabatan}` : ''}
          </strong>
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <label className={NB_LABEL_CLASS}>Kelompok Keilmuan</label>
          <select
            className={NB_INPUT_CLASS}
            value={kelompokKeilmuan}
            onChange={(e) => setKelompokKeilmuan(e.target.value)}
            disabled={isLoading}
          >
            {KELOMPOK_KEILMUAN_OPTIONS.map((kk) => (
              <option key={kk} value={kk}>
                {kk}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={NB_LABEL_CLASS}>Nomor HP Aktif</label>
          <input
            type="tel"
            className={`${NB_INPUT_CLASS} font-mono`}
            placeholder="Contoh: 081234567890"
            value={noHp}
            onChange={(e) => setNoHp(e.target.value)}
            disabled={isLoading}
          />
          <p className="text-[11px] text-[#4A4945] mt-1">
            Digunakan untuk koordinasi proposal serta snapshot otomatis pada lembar pengesahan.
          </p>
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
          <button type="submit" disabled={isLoading} className={NB_BTN_PRIMARY}>
            {isLoading ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
