'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, ShieldCheck, UserCog } from 'lucide-react';
import { KELOMPOK_KEILMUAN_OPTIONS } from '@/services/profileService';
import { formatRoleLabel } from '@/lib/utils/formatters';
import { apiUrl } from '@/lib/utils/basePath';
import { handleAuthHttpStatus } from '@/lib/utils/clientAuthGuard';
import {
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalModal,
} from '@/components/dashboard/ui/NeoBrutalModal';

interface ManagedUserItem {
  id: string;
  nip: string;
  email: string;
  namaLengkap: string;
  gelar: string | null;
  jabatan: string | null;
  prodi: string | null;
  kelompokKeilmuan: string | null;
  isActive: boolean;
  verificationStatus: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';
  availabilityStatus: 'AKTIF' | 'TUGAS_BELAJAR' | 'NONAKTIF';
  roles: string[];
  roleAssignments?: Array<{ role: string; skPenunjukan: string | null }>;
  activeSessions: number;
}

const ALL_SOP_ROLES = [
  'PEMOHON',
  'KAPRODI',
  'STAF_DATA_PPM',
  'SEKRETARIS_PPM',
  'KAPUS_PPM',
  'ADMIN_UMUM_PPM',
  'REVIEWER',
  'DIREKTUR',
] as const;

interface UserManagementPanelProps {
  onNotify: (message: string) => void;
}

export default function UserManagementPanel({ onNotify }: UserManagementPanelProps) {
  const [users, setUsers] = useState<ManagedUserItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'
  >('ALL');
  const [editingUser, setEditingUser] = useState<ManagedUserItem | null>(null);
  const [editKelompok, setEditKelompok] = useState('');
  const [editAvailability, setEditAvailability] = useState<'AKTIF' | 'TUGAS_BELAJAR' | 'NONAKTIF'>(
    'AKTIF'
  );
  const [editVerification, setEditVerification] = useState<
    'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'
  >('VERIFIED');
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [editSkPenunjukan, setEditSkPenunjukan] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const qs =
        statusFilter !== 'ALL' ? `?verificationStatus=${encodeURIComponent(statusFilter)}` : '';
      const res = await fetch(apiUrl(`/api/admin/users${qs}`), {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      const json = await res.json();
      if (handleAuthHttpStatus(res.status, json)) return;
      if (res.ok && json.success) {
        setUsers(json.data || []);
      }
    } catch {
      // Abaikan gangguan sementara
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let cancelled = false;
    async function loadUsers() {
      try {
        const qs =
          statusFilter !== 'ALL' ? `?verificationStatus=${encodeURIComponent(statusFilter)}` : '';
        const res = await fetch(apiUrl(`/api/admin/users${qs}`), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        const json = await res.json();
        if (!cancelled && handleAuthHttpStatus(res.status, json)) return;
        if (!cancelled && res.ok && json.success) {
          setUsers(json.data || []);
        }
      } catch {
        // Abaikan gangguan sementara
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadUsers();
    return () => {
      cancelled = true;
    };
  }, [statusFilter]);

  const openEditor = (u: ManagedUserItem) => {
    setEditingUser(u);
    setEditKelompok(u.kelompokKeilmuan || 'Kriptografi Terapan');
    setEditAvailability(u.availabilityStatus || 'AKTIF');
    setEditVerification(u.verificationStatus || 'VERIFIED');
    setEditRoles([...u.roles]);
    const existingSk =
      u.roleAssignments?.find((ra) => ra.skPenunjukan)?.skPenunjukan || '';
    setEditSkPenunjukan(existingSk);
  };

  const toggleRole = (role: string) => {
    setEditRoles((prev) =>
      prev.includes(role)
        ? prev.length > 1
          ? prev.filter((r) => r !== role)
          : prev
        : [...prev, role]
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsSaving(true);
    try {
      const rolePayloads = editRoles.map((r) => ({
        role: r,
        skPenunjukan:
          (r === 'SEKRETARIS_PPM' || r === 'REVIEWER') && editSkPenunjukan.trim()
            ? editSkPenunjukan.trim()
            : null,
      }));

      const res = await fetch(apiUrl(`/api/admin/users/${editingUser.id}`), {
        method: 'PATCH',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kelompokKeilmuan: editKelompok,
          availabilityStatus: editAvailability,
          verificationStatus: editVerification,
          roles: rolePayloads,
        }),
      });
      const data = await res.json();
      if (handleAuthHttpStatus(res.status, data)) return;
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan perubahan akun');
      onNotify(data.message || 'Perubahan akun & peran berhasil disimpan.');
      setEditingUser(null);
      fetchUsers();
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      id="manajemen-akun-section"
      aria-label="Manajemen Peran dan Penunjukan Pimpinan"
      className="bg-white border-2 border-[#161615] rounded-xl shadow-[4px_4px_0px_#161615] overflow-hidden"
    >
      <div className="p-5 sm:p-6 border-b border-[#161615]/15 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-md bg-[#F3B72B] border-2 border-[#161615] text-[#161615] inline-flex items-center justify-center shrink-0">
            <UserCog className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#161615] tracking-tight">
              Manajemen Pengguna &amp; Peran
            </h2>
            <p className="text-xs text-[#4A4945]">
              Kelola verifikasi akun, ketersediaan dosen, dan penetapan peran
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-1 bg-[#F6F3EB] p-1 rounded-md border border-[#161615] text-xs">
            {(
              [
                ['ALL', 'Semua'],
                ['VERIFIED', 'Terverifikasi'],
                ['PENDING_VERIFICATION', 'Pending'],
                ['REJECTED', 'Ditolak'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 rounded text-xs transition-all cursor-pointer ${
                  statusFilter === key
                    ? 'bg-[#F3B72B] text-[#161615] font-bold border border-[#161615]'
                    : 'text-[#4A4945] font-medium hover:text-[#161615] border border-transparent'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={fetchUsers}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#161615] bg-white hover:bg-[#FAF7F0] text-xs font-bold text-[#161615] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-[#F6F3EB] text-[11px] font-bold uppercase tracking-wider text-[#161615] border-b border-[#161615]/20">
            <tr>
              <th className="py-3 px-4">Identitas &amp; Prodi</th>
              <th className="py-3 px-3">Keilmuan &amp; Ketersediaan</th>
              <th className="py-3 px-3">Peran</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-4 text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#161615]/15">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-[#FAF7F0] align-top transition-colors">
                <td className="py-3.5 px-4">
                  <p className="font-bold text-[#161615]">
                    {u.namaLengkap}
                    {u.gelar ? `, ${u.gelar}` : ''}
                  </p>
                  <p className="font-mono text-[11px] text-[#4A4945]">
                    {u.nip} • {u.prodi || '-'}
                  </p>
                  {u.jabatan && <p className="text-[11px] text-[#4A4945]">{u.jabatan}</p>}
                </td>
                <td className="py-3.5 px-3 space-y-1.5">
                  <p className="text-[#161615] font-medium">{u.kelompokKeilmuan || '-'}</p>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-bold border border-[#161615] ${
                      u.availabilityStatus === 'AKTIF'
                        ? 'bg-[#DCEEE2] text-[#14532D]'
                        : u.availabilityStatus === 'TUGAS_BELAJAR'
                        ? 'bg-[#FEF3C7] text-[#78350F]'
                        : 'bg-[#F6F3EB] text-[#4A4945]'
                    }`}
                  >
                    {u.availabilityStatus}
                  </span>
                </td>
                <td className="py-3.5 px-3">
                  <div className="flex flex-wrap gap-1">
                    {u.roles.map((r) => (
                      <span
                        key={r}
                        className="px-2 py-0.5 rounded bg-[#FAF7F0] border border-[#161615]/40 font-mono text-[10px] font-semibold text-[#161615]"
                      >
                        {formatRoleLabel(r)}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="py-3.5 px-3">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-bold border border-[#161615] ${
                      u.verificationStatus === 'VERIFIED'
                        ? 'bg-[#DCEEE2] text-[#14532D]'
                        : u.verificationStatus === 'PENDING_VERIFICATION'
                        ? 'bg-[#FEF3C7] text-[#78350F]'
                        : 'bg-[#FCE4E4] text-[#991B1B]'
                    }`}
                  >
                    {u.verificationStatus}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => openEditor(u)}
                    className="px-2.5 py-1.5 rounded-md border border-[#161615] bg-white hover:bg-[#F3B72B] text-[#161615] font-bold text-[11px] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Atur Peran &amp; Status
                  </button>
                </td>
              </tr>
            ))}

            {isLoading && users.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[#4A4945] font-medium">
                  Memuat daftar pengguna...
                </td>
              </tr>
            )}

            {!isLoading && users.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[#4A4945] font-medium">
                  Tidak ada akun pengguna yang sesuai dengan filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <NeoBrutalModal
        isOpen={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title="Atur Peran & Status Dosen"
        subtitle={editingUser ? `${editingUser.namaLengkap} (${editingUser.nip})` : undefined}
        icon={<UserCog className="w-4 h-4" />}
        maxWidthClass="max-w-lg"
      >
        {editingUser && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className={NB_LABEL_CLASS}>Kelompok Keilmuan</label>
              <select
                value={editKelompok}
                onChange={(e) => setEditKelompok(e.target.value)}
                className={NB_INPUT_CLASS}
              >
                {KELOMPOK_KEILMUAN_OPTIONS.map((kk) => (
                  <option key={kk} value={kk}>
                    {kk}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={NB_LABEL_CLASS}>Ketersediaan Dosen</label>
                <select
                  value={editAvailability}
                  onChange={(e) =>
                    setEditAvailability(
                      e.target.value as 'AKTIF' | 'TUGAS_BELAJAR' | 'NONAKTIF'
                    )
                  }
                  className={NB_INPUT_CLASS}
                >
                  <option value="AKTIF">AKTIF</option>
                  <option value="TUGAS_BELAJAR">TUGAS_BELAJAR</option>
                  <option value="NONAKTIF">NONAKTIF</option>
                </select>
              </div>

              <div>
                <label className={NB_LABEL_CLASS}>Status Verifikasi</label>
                <select
                  value={editVerification}
                  onChange={(e) =>
                    setEditVerification(
                      e.target.value as 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'
                    )
                  }
                  className={NB_INPUT_CLASS}
                >
                  <option value="VERIFIED">VERIFIED</option>
                  <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>

            <div>
              <label className={NB_LABEL_CLASS}>Penetapan Peran</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALL_SOP_ROLES.map((r) => {
                  const checked = editRoles.includes(r);
                  return (
                    <label
                      key={r}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-md border-2 border-[#161615] text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#F3B72B]/35 text-[#161615] font-extrabold'
                          : 'bg-white hover:bg-[#FAF7F0] text-[#4A4945] font-semibold'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRole(r)}
                        className="accent-[#161615]"
                      />
                      <span>{formatRoleLabel(r)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {(editRoles.includes('SEKRETARIS_PPM') || editRoles.includes('REVIEWER')) && (
              <div>
                <label className={NB_LABEL_CLASS}>
                  Nomor SK Penunjukan (Sekretaris PPM / Pereviu)
                </label>
                <input
                  type="text"
                  value={editSkPenunjukan}
                  onChange={(e) => setEditSkPenunjukan(e.target.value)}
                  placeholder="Contoh: SK-DIR/015/IX/2026"
                  className={`${NB_INPUT_CLASS} font-mono`}
                />
              </div>
            )}

            <div className="pt-3 border-t-2 border-[#161615] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className={NB_BTN_SECONDARY}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className={`${NB_BTN_PRIMARY} inline-flex items-center gap-1.5`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </form>
        )}
      </NeoBrutalModal>
    </section>
  );
}
