'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, ShieldCheck, UserCog, X } from 'lucide-react';
import { KELOMPOK_KEILMUAN_OPTIONS } from '@/services/profileService';
import { formatRoleLabel } from '@/lib/utils/formatters';
import { apiUrl } from '@/lib/utils/basePath';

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
      className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] inline-flex items-center justify-center shrink-0">
            <UserCog className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0B1F4B] tracking-[-0.02em]">
              Manajemen Peran &amp; Penunjukan Pegawai/Dosen
            </h2>
            <p className="text-[11px] text-slate-500">
              Setiap perubahan peran atau SK penunjukan tercatat ke AuditLog dan otomatis memutus sesi aktif terkait
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[#F4F7FB] p-1 rounded-lg border border-[#E2E8F0] text-xs">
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
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  statusFilter === key
                    ? 'bg-[#0B1F4B] text-white font-semibold'
                    : 'text-slate-600 hover:text-[#0B1F4B]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={fetchUsers}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-xs font-semibold text-[#0B1F4B] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#1D5FD6] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F4F7FB] text-[11px] uppercase tracking-wider text-slate-500 border-b border-[#E2E8F0]">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Identitas &amp; Prodi</th>
              <th className="py-2.5 px-3 font-semibold">Keilmuan &amp; Ketersediaan</th>
              <th className="py-2.5 px-3 font-semibold">Peran SOP</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-4 font-semibold text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-[#F4F7FB]/50 align-top">
                <td className="py-3 px-4">
                  <p className="font-semibold text-[#0B1F4B]">
                    {u.namaLengkap}
                    {u.gelar ? `, ${u.gelar}` : ''}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {u.nip} • {u.prodi || '-'}
                  </p>
                  {u.jabatan && <p className="text-[11px] text-slate-500">{u.jabatan}</p>}
                </td>
                <td className="py-3 px-3 space-y-1">
                  <p className="text-[#0B1F4B] font-medium">{u.kelompokKeilmuan || '-'}</p>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                      u.availabilityStatus === 'AKTIF'
                        ? 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]'
                        : u.availabilityStatus === 'TUGAS_BELAJAR'
                        ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {u.availabilityStatus}
                  </span>
                </td>
                <td className="py-3 px-3">
                  <div className="flex flex-wrap gap-1">
                    {u.roles.map((r) => (
                      <span
                        key={r}
                        className="px-2 py-0.5 rounded bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-[10px] font-semibold text-[#0B1F4B]"
                      >
                        {formatRoleLabel(r)}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="py-3 px-3">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                      u.verificationStatus === 'VERIFIED'
                        ? 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]'
                        : u.verificationStatus === 'PENDING_VERIFICATION'
                        ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                        : 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]'
                    }`}
                  >
                    {u.verificationStatus}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => openEditor(u)}
                    className="px-2.5 py-1 rounded border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-[#0B1F4B] font-semibold text-[11px] cursor-pointer"
                  >
                    Atur Peran &amp; Status
                  </button>
                </td>
              </tr>
            ))}

            {!isLoading && users.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-500">
                  Tidak ada akun pengguna yang sesuai dengan filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0B1F4B]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl max-w-lg w-full border border-[#E2E8F0] shadow-2xl overflow-hidden">
            <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#1D5FD6]" />
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                <div>
                  <h3 className="text-sm font-bold text-[#0B1F4B]">
                    Atur Peran SOP &amp; Status Dosen
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {editingUser.namaLengkap} ({editingUser.nip})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="p-1 text-slate-400 hover:text-[#0B1F4B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Kelompok Keilmuan
                </label>
                <select
                  value={editKelompok}
                  onChange={(e) => setEditKelompok(e.target.value)}
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white text-[#0B1F4B]"
                >
                  {KELOMPOK_KEILMUAN_OPTIONS.map((kk) => (
                    <option key={kk} value={kk}>
                      {kk}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                    Ketersediaan Dosen
                  </label>
                  <select
                    value={editAvailability}
                    onChange={(e) =>
                      setEditAvailability(
                        e.target.value as 'AKTIF' | 'TUGAS_BELAJAR' | 'NONAKTIF'
                      )
                    }
                    className="w-full text-xs rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white text-[#0B1F4B]"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="TUGAS_BELAJAR">TUGAS_BELAJAR</option>
                    <option value="NONAKTIF">NONAKTIF</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                    Status Verifikasi
                  </label>
                  <select
                    value={editVerification}
                    onChange={(e) =>
                      setEditVerification(
                        e.target.value as 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'
                      )
                    }
                    className="w-full text-xs rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white text-[#0B1F4B]"
                  >
                    <option value="VERIFIED">VERIFIED</option>
                    <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1.5">
                  Penetapan 8 Peran SOP (Multi-Peran)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_SOP_ROLES.map((r) => {
                    const checked = editRoles.includes(r);
                    return (
                      <label
                        key={r}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer ${
                          checked
                            ? 'bg-[#EFF6FF] border-[#1D5FD6] text-[#0B1F4B] font-semibold'
                            : 'bg-white border-[#E2E8F0] text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRole(r)}
                          className="rounded border-slate-300"
                        />
                        <span>{formatRoleLabel(r)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {(editRoles.includes('SEKRETARIS_PPM') || editRoles.includes('REVIEWER')) && (
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                    Nomor SK Penunjukan Direktur (Sekretaris PPM / Pereviu)
                  </label>
                  <input
                    type="text"
                    value={editSkPenunjukan}
                    onChange={(e) => setEditSkPenunjukan(e.target.value)}
                    placeholder="Contoh: SK-DIR/015/IX/2026"
                    className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] px-3 py-2 bg-white"
                  />
                </div>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-[#F4F7FB] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan & Sinkronkan Sesi'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
