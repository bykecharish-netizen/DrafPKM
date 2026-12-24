'use client';

import React, { useState, useEffect } from 'react';
import { Copy, FilePlus2, Search, UserPlus, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { KELOMPOK_KEILMUAN_OPTIONS, KEGIATAN_SCHEMES } from '@/constants/schemes';
import type { SopProposalItem } from '@/types/proposal';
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
  ownProposals?: SopProposalItem[];
  onOpenProfile?: () => void;
}

interface DirectoryPegawaiOption {
  id: string;
  nip: string;
  namaLengkap: string;
  gelar: string | null;
  prodi: string | null;
  jabatan: string | null;
}

interface SelectedTeamMember {
  userId: string;
  nip: string;
  namaLengkap: string;
  gelar: string | null;
  prodi: string | null;
  peranTim: string;
}

export default function ProposalModal({
  isOpen,
  onClose,
  onSuccess,
  ownProposals = [],
  onOpenProfile,
}: ProposalModalProps) {
  const { user } = useAuth();

  const [jenisKegiatan, setJenisKegiatan] = useState<'PENELITIAN' | 'PENGABDIAN_MASYARAKAT'>(
    'PENELITIAN'
  );
  const [skema, setSkema] = useState('Penelitian Terapan Internal Poltek SSN');
  const [judul, setJudul] = useState('');
  const [kelompokOverride, setKelompokOverride] = useState<string | null>(null);
  const kelompokKeilmuan =
    kelompokOverride ?? user?.kelompokKeilmuan ?? 'Kriptografi Terapan';
  const [lokasiMitra, setLokasiMitra] = useState('');
  const [ringkasanDasar, setRingkasanDasar] = useState('');
  const [izinPrinsipAtasan, setIzinPrinsipAtasan] = useState(false);
  const [izinPrinsipNomor, setIzinPrinsipNomor] = useState('');
  const [clonedFromProposalId, setClonedFromProposalId] = useState<string | null>(null);
  const [sourceCloneId, setSourceCloneId] = useState('');
  const [isCloningToServer, setIsCloningToServer] = useState(false);

  // Multi-member searchable master data picker
  const [teamMembers, setTeamMembers] = useState<SelectedTeamMember[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleInput, setMemberRoleInput] = useState('Anggota Peneliti');
  const [directoryResults, setDirectoryResults] = useState<DirectoryPegawaiOption[]>([]);
  const [isSearchingDir, setIsSearchingDir] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ownedCloneable = ownProposals.filter(
    (p) => !user?.id || !p.pemohon?.id || p.pemohon.id === user.id
  );

  // Lookup direktori pegawai berbasis server (debounced, maks. 20 hasil)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setIsSearchingDir(true);
      const qs = memberSearch.trim()
        ? `?q=${encodeURIComponent(memberSearch.trim())}&limit=20`
        : '?limit=20';
      fetch(apiUrl(`/api/directory/pegawai${qs}`), {
        credentials: 'same-origin',
        cache: 'no-store',
      })
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && data.success && Array.isArray(data.data)) {
            setDirectoryResults(
              data.data.filter((u: DirectoryPegawaiOption) => u.id !== user?.id)
            );
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsSearchingDir(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, memberSearch, user?.id]);

  const selectedSchemeMeta = KEGIATAN_SCHEMES.find((k) => k.code === jenisKegiatan);
  const profileIncomplete = !user?.noHp || !user?.kelompokKeilmuan;

  const handleAddMember = (pegawai: DirectoryPegawaiOption) => {
    if (teamMembers.some((m) => m.userId === pegawai.id)) return;
    if (teamMembers.length >= 10) {
      setErrorMessage('Maksimal 10 anggota tim tambahan per proposal.');
      return;
    }
    setTeamMembers((prev) => [
      ...prev,
      {
        userId: pegawai.id,
        nip: pegawai.nip,
        namaLengkap: pegawai.namaLengkap,
        gelar: pegawai.gelar,
        prodi: pegawai.prodi,
        peranTim:
          memberRoleInput.trim() ||
          (jenisKegiatan === 'PENELITIAN' ? 'Anggota Peneliti' : 'Anggota Pelaksana PkM'),
      },
    ]);
    setMemberSearch('');
  };

  const handleRemoveMember = (userId: string) => {
    setTeamMembers((prev) => prev.filter((m) => m.userId !== userId));
  };

  const handlePrefillFromPrevious = () => {
    setErrorMessage(null);
    const source = ownedCloneable.find((p) => p.id === sourceCloneId);
    if (!source) return;

    setJenisKegiatan(source.jenisKegiatan);
    setSkema(
      source.skema ||
        (source.jenisKegiatan === 'PENELITIAN'
          ? 'Penelitian Terapan Internal Poltek SSN'
          : 'PkM Kemitraan Masyarakat Poltek SSN')
    );
    if (source.kelompokKeilmuan) setKelompokOverride(source.kelompokKeilmuan);
    setLokasiMitra(source.lokasiMitra || '');
    setRingkasanDasar(source.ringkasanDasar || '');
    setClonedFromProposalId(source.id);
    // Reset wajib atribut alur SOP baru
    setIzinPrinsipAtasan(false);
    setIzinPrinsipNomor('');

    if (Array.isArray(source.members)) {
      const copied: SelectedTeamMember[] = source.members
        .filter((m) => Boolean(m.userId) && m.userId !== user?.id)
        .map((m) => ({
          userId: m.userId as string,
          nip: m.user?.nip || '-',
          namaLengkap: m.user?.namaLengkap || '-',
          gelar: m.user?.gelar ?? null,
          prodi: m.user?.prodi ?? null,
          peranTim: m.peranTim,
        }));
      setTeamMembers(copied);
    }
  };

  const handleServerCloneToDraft = async () => {
    if (!sourceCloneId) return;
    setErrorMessage(null);
    setIsCloningToServer(true);
    try {
      const res = await fetch(apiUrl('/api/proposals/clone'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceProposalId: sourceCloneId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyalin proposal menjadi draf baru.');
      }
      setSourceCloneId('');
      onClose();
      onSuccess?.(data.message);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menyalin draf.');
    } finally {
      setIsCloningToServer(false);
    }
  };

  const resetFormState = () => {
    setJudul('');
    setLokasiMitra('');
    setRingkasanDasar('');
    setIzinPrinsipNomor('');
    setIzinPrinsipAtasan(false);
    setClonedFromProposalId(null);
    setSourceCloneId('');
    setTeamMembers([]);
    setMemberSearch('');
    setFile(null);
    setErrorMessage(null);
  };

  const submitProposal = async (saveAsDraft: boolean) => {
    setErrorMessage(null);

    if (judul.trim().length < 5) {
      setErrorMessage('Judul proposal minimal 5 karakter.');
      return;
    }

    if (!saveAsDraft && !izinPrinsipAtasan) {
      setErrorMessage(
        'Konfirmasi izin prinsip atasan langsung wajib dicentang sebelum diajukan ke Kaprodi.'
      );
      return;
    }

    if (!saveAsDraft || file) {
      const fileError = await validateClientPdfFile(file);
      if (fileError || !file) {
        setErrorMessage(fileError || 'Berkas draft proposal format .PDF wajib diunggah.');
        return;
      }
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append('judul', judul.trim());
      formData.append('jenisKegiatan', jenisKegiatan);
      if (skema.trim()) formData.append('skema', skema.trim());
      formData.append('kelompokKeilmuan', kelompokKeilmuan);
      if (lokasiMitra.trim()) formData.append('lokasiMitra', lokasiMitra.trim());
      if (ringkasanDasar.trim()) formData.append('ringkasanDasar', ringkasanDasar.trim());
      if (clonedFromProposalId) {
        formData.append('clonedFromProposalId', clonedFromProposalId);
      }
      formData.append('izinPrinsipAtasan', izinPrinsipAtasan ? 'true' : 'false');
      if (izinPrinsipNomor.trim()) {
        formData.append('izinPrinsipNomor', izinPrinsipNomor.trim());
      }
      formData.append('isDraft', saveAsDraft ? 'true' : 'false');
      if (file) formData.append('file', file);

      if (teamMembers.length > 0) {
        formData.append(
          'anggota',
          JSON.stringify(
            teamMembers.map((m) => ({
              userId: m.userId,
              peranTim: m.peranTim.trim(),
            }))
          )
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
        throw new Error(data.error || 'Gagal menyimpan proposal');
      }

      resetFormState();
      onClose();
      onSuccess?.(data.message);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setIsLoading(false);
    }
  };

  const filteredDirectory = directoryResults.filter(
    (u) => !teamMembers.some((m) => m.userId === u.id)
  );

  return (
    <NeoBrutalModal
      isOpen={isOpen}
      onClose={() => {
        setErrorMessage(null);
        onClose();
      }}
      title="Pengajuan Proposal Baru (SOP 28/PS/09/2026)"
      subtitle="Identitas pengusul terisi otomatis dari server & di-snapshot saat pengajuan"
      icon={<FilePlus2 className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      {/* Panel Read-Only Identitas Pengusul (Auto-Fill dari Sesi/Server) */}
      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#161615]/15">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#161615]">
            Identitas Pengusul (Read-Only • Otomatis Server)
          </span>
          {(profileIncomplete || onOpenProfile) && onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="text-[11px] font-bold text-[#E04F16] underline decoration-2 underline-offset-2 hover:text-[#161615] cursor-pointer"
            >
              {profileIncomplete ? 'Lengkapi No. HP / Keilmuan →' : 'Perbarui Profil →'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          <div>
            <span className="text-[#4A4945]">Nama:</span>{' '}
            <strong className="text-[#161615]">
              {user?.namaLengkap || '-'}
              {user?.gelar ? `, ${user.gelar}` : ''}
            </strong>
          </div>
          <div>
            <span className="text-[#4A4945]">NIP:</span>{' '}
            <span className="font-mono font-bold text-[#161615]">{user?.nip || '-'}</span>
          </div>
          <div>
            <span className="text-[#4A4945]">Email:</span>{' '}
            <span className="font-mono text-[#161615]">{user?.email || '-'}</span>
          </div>
          <div>
            <span className="text-[#4A4945]">Prodi / Unit:</span>{' '}
            <strong className="text-[#161615]">{user?.prodi || 'Pusat PPM'}</strong>
          </div>
          <div>
            <span className="text-[#4A4945]">Jabatan:</span>{' '}
            <strong className="text-[#161615]">{user?.jabatan || '-'}</strong>
          </div>
          <div>
            <span className="text-[#4A4945]">No. HP / Keilmuan:</span>{' '}
            <span className="font-mono text-[#161615]">
              {user?.noHp || '(kosong)'}
            </span>{' '}
            • <span className="text-[#161615]">{user?.kelompokKeilmuan || '(kosong)'}</span>
          </div>
        </div>
      </div>

      {/* Salin Metadata dari Proposal Sebelumnya (Server-Backed, Anti-IDOR) */}
      {ownedCloneable.length > 0 && (
        <div className="p-3 bg-[#E0F2FE]/60 border-2 border-[#161615] rounded-lg space-y-2">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0C4A6E] flex items-center gap-1.5">
            <Copy className="w-3.5 h-3.5" />
            <span>Salin Metadata dari Proposal Sebelumnya (Opsional)</span>
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              className={`${NB_INPUT_CLASS} flex-1`}
              value={sourceCloneId}
              onChange={(e) => setSourceCloneId(e.target.value)}
            >
              <option value="">-- Pilih proposal milik Anda --</option>
              {ownedCloneable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nomorProposal || 'DRAFT'} — {p.judul.slice(0, 65)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!sourceCloneId || isCloningToServer}
              onClick={handlePrefillFromPrevious}
              className={`${NB_BTN_SECONDARY} whitespace-nowrap`}
            >
              Isi Form
            </button>
            <button
              type="button"
              disabled={!sourceCloneId || isCloningToServer}
              onClick={handleServerCloneToDraft}
              className="px-3 py-2 rounded-md border-2 border-[#161615] bg-[#F3B72B] hover:bg-[#E7AA1E] text-[#161615] text-xs font-extrabold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {isCloningToServer ? 'Menyalin...' : 'Duplikasi Draf'}
            </button>
          </div>
          {clonedFromProposalId && (
            <p className="text-[11px] font-medium text-[#0C4A6E]">
              Metadata dan susunan tim telah diisi dari proposal sebelumnya. Nomor proposal, status,
              dan izin prinsip tetap di-reset untuk usulan baru.
            </p>
          )}
        </div>
      )}

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submitProposal(false);
        }}
      >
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
                setMemberRoleInput(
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
            <label className={NB_LABEL_CLASS}>Lokasi / Mitra (Opsional)</label>
            <input
              type="text"
              className={NB_INPUT_CLASS}
              value={lokasiMitra}
              onChange={(e) => setLokasiMitra(e.target.value)}
              placeholder="Contoh: Lab Kriptografi / Pemkab Bogor"
            />
          </div>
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

        <div>
          <label className={NB_LABEL_CLASS}>Ringkasan Dasar (Opsional)</label>
          <textarea
            rows={2}
            className={NB_INPUT_CLASS}
            placeholder="Ringkasan singkat tujuan/luaran (dapat disalin ke proposal lanjutan)..."
            value={ringkasanDasar}
            onChange={(e) => setRingkasanDasar(e.target.value)}
          />
        </div>

        {/* Pemilih Anggota Tim Berbasis Lookup Master Data (Multi-Member Searchable Picker) */}
        <div className="p-3.5 rounded-lg border-2 border-[#161615] bg-white space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`${NB_LABEL_CLASS} mb-0`}>
              Susunan Anggota Tim (Lookup Master Data • {teamMembers.length}/10)
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative sm:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#4A4945] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                className={`${NB_INPUT_CLASS} pl-9`}
                placeholder="Cari NIP, nama dosen, prodi, atau jabatan..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
              />
            </div>
            <input
              type="text"
              className={NB_INPUT_CLASS}
              placeholder="Peran anggota"
              value={memberRoleInput}
              onChange={(e) => setMemberRoleInput(e.target.value)}
            />
          </div>

          <div className="max-h-32 overflow-y-auto border border-[#161615]/30 rounded-md divide-y divide-[#161615]/10 bg-[#FAF7F0]">
            {isSearchingDir ? (
              <p className="p-2 text-[11px] text-[#4A4945]">Mencari direktori pegawai...</p>
            ) : filteredDirectory.length === 0 ? (
              <p className="p-2 text-[11px] text-[#4A4945]">Tidak ada pegawai cocok yang tersedia.</p>
            ) : (
              filteredDirectory.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleAddMember(u)}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#F3B72B]/30 flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                >
                  <span className="truncate text-[#161615]">
                    <strong>
                      {u.namaLengkap}
                      {u.gelar ? `, ${u.gelar}` : ''}
                    </strong>{' '}
                    <span className="font-mono text-[#4A4945]">({u.nip})</span> •{' '}
                    <span className="text-[#4A4945]">{u.prodi || '-'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#161615] shrink-0">
                    <UserPlus className="w-3 h-3" />
                    Tambah
                  </span>
                </button>
              ))
            )}
          </div>

          {teamMembers.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {teamMembers.map((m) => (
                <span
                  key={m.userId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#161615] bg-[#DCEEE2] text-[#14532D] text-[11px] font-semibold"
                >
                  <span>
                    {m.namaLengkap} ({m.peranTim})
                  </span>
                  <button
                    type="button"
                    aria-label={`Hapus ${m.namaLengkap}`}
                    onClick={() => handleRemoveMember(m.userId)}
                    className="p-0.5 rounded hover:bg-[#14532D]/15 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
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
              <strong>Wajib saat pengajuan final:</strong> Saya menyatakan telah memperoleh{' '}
              <strong>izin prinsip atasan langsung</strong> sesuai SOP 28/PS/09/2026.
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

        <div>
          <label className={NB_LABEL_CLASS}>
            Berkas Draft Proposal (.PDF maks 10 MB — opsional saat Simpan Draf)
          </label>
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="w-full p-2 border-2 border-[#161615] rounded-md bg-white text-xs text-[#4A4945] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-[1.5px] file:border-[#161615] file:text-xs file:font-bold file:bg-[#F3B72B] file:text-[#161615] hover:file:bg-[#E7AA1E] cursor-pointer"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t-2 border-[#161615]">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading || isCloningToServer}
            className={NB_BTN_SECONDARY}
          >
            Batal
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isLoading || isCloningToServer}
              onClick={() => void submitProposal(true)}
              className="px-3.5 py-2 rounded-md border-2 border-[#161615] bg-[#F3B72B] hover:bg-[#E7AA1E] text-[#161615] text-xs font-extrabold shadow-[2px_2px_0px_#161615] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer disabled:opacity-50"
            >
              {isLoading ? 'Menyimpan...' : 'Simpan Draf ke Server'}
            </button>
            <button
              type="submit"
              disabled={isLoading || isCloningToServer}
              className={NB_BTN_PRIMARY}
            >
              {isLoading ? 'Mengunggah...' : 'Ajukan ke Kaprodi'}
            </button>
          </div>
        </div>
      </form>
    </NeoBrutalModal>
  );
}
