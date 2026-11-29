'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Check, RefreshCw, ShieldCheck, UserCog, X } from 'lucide-react';
import { KELOMPOK_KEILMUAN_OPTIONS } from '@/services/profileService';
import { formatRoleLabel } from '@/lib/utils/formatters';

interface ManagedUserItem {
  id: string;
  nip_npm: string;
  email: string;
  nama_lengkap: string;
  gelar: string | null;
  jabatan: string | null;
  prodi: string | null;
  kelompok_keilmuan: string | null;
  is_active: boolean;
  verification_status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';
  availability_status: 'AKTIF' | 'TUGAS_BELAJAR' | 'NONAKTIF';
  roles: string[];
  active_sessions: number;
}

const ALL_ROLES = [
  'PENGUSUL',
  'KAPRODI',
  'REVIEWER',
  'STAF_PPM',
  'SEKRETARIS_PPM',
  'KA_PPM',
  'DIREKTUR',
  'ADMIN',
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
  const [isSaving, setIsSaving] = useState(false);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const qs =
        statusFilter !== 'ALL' ? `?verification_status=${encodeURIComponent(statusFilter)}` : '';
      const res = await fetch(`/api/admin/users${qs}`, {
        headers: { 'Cache-Control': 'no-cache' },
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setUsers(json.data || []);
      }
    } catch (err) {
      console.error('Gagal mengambil data akun pengguna:', err);
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let active = true;
    const qs =
      statusFilter !== 'ALL' ? `?verification_status=${encodeURIComponent(statusFilter)}` : '';
    fetch(`/api/admin/users${qs}`, {
      headers: { 'Cache-Control': 'no-cache' },
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (active && ok && json.success) {
          setUsers(json.data || []);
        }
      })
      .catch((err) => {
        console.error('Gagal mengambil data akun pengguna:', err);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const parseApiResponse = async (res: Response) => {
    const rawText = await res.text();
    try {
      return rawText ? JSON.parse(rawText) : {};
    } catch {
      return {
        error: `Server mengembalikan respons tidak valid (HTTP ${res.status}). Silakan coba lagi atau periksa log server.`,
      };
    }
  };

  const handleQuickVerify = async (
    userItem: ManagedUserItem,
    nextStatus: 'VERIFIED' | 'REJECTED'
  ) => {
    try {
      const res = await fetch(`/api/admin/users/${userItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verification_status: nextStatus }),
      });
      const data = await parseApiResponse(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memperbarui status verifikasi');
      onNotify(
        nextStatus === 'VERIFIED'
          ? `Akun ${userItem.nama_lengkap} berhasil diverifikasi (VERIFIED).`
          : `Registrasi akun ${userItem.nama_lengkap} ditolak (REJECTED).`
      );
      fetchUsers();
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status verifikasi');
    }
  };

  const openEditor = (u: ManagedUserItem) => {
    setEditingUser(u);
    setEditKelompok(u.kelompok_keilmuan || 'Kriptografi Terapan');
    setEditAvailability(u.availability_status || 'AKTIF');
    setEditVerification(u.verification_status || 'VERIFIED');
    setEditRoles([...u.roles]);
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
      const res = await fetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kelompok_keilmuan: editKelompok,
          availability_status: editAvailability,
          verification_status: editVerification,
          roles: editRoles,
        }),
      });
      const data = await parseApiResponse(res);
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

  const pendingCount = users.filter((u) => u.verification_status === 'PENDING_VERIFICATION').length;

  return (
    <section
      id="manajemen-akun-section"
      aria-label="Modul Verifikasi Registrasi dan Manajemen Peran Sekretaris PPM"
      className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] inline-flex items-center justify-center shrink-0">
            <UserCog className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0B1F4B] tracking-[-0.02em]">
              Verifikasi Registrasi, Ketersediaan Dosen &amp; Manajemen Peran
            </h2>
            <p className="text-[11px] text-slate-500">
              Perubahan peran atau pencabutan akses otomatis memutus sesi aktif pengguna terkait secara instan
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[#F4F7FB] p-1 rounded-lg border border-[#E2E8F0] text-xs">
            {(
              [
                ['ALL', 'Semua'],
                ['PENDING_VERIFICATION', `Pending (${pendingCount})`],
                ['VERIFIED', 'Terverifikasi'],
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

      {/* Tabel Daftar Akun */}
      <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F4F7FB] text-[11px] uppercase tracking-wider text-slate-500 border-b border-[#E2E8F0]">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Identitas &amp; Prodi</th>
              <th className="py-2.5 px-3 font-semibold">Keilmuan &amp; Ketersediaan</th>
              <th className="py-2.5 px-3 font-semibold">Peran Aktif</th>
              <th className="py-2.5 px-3 font-semibold">Verifikasi</th>
              <th className="py-2.5 px-4 font-semibold text-right">Tindakan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-[#F4F7FB]/50 align-top">
                <td className="py-3 px-4">
                  <p className="font-semibold text-[#0B1F4B]">
                    {u.nama_lengkap}
                    {u.gelar ? `, ${u.gelar}` : ''}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {u.nip_npm} • {u.prodi || '-'}
                  </p>
                  {u.jabatan && <p className="text-[11px] text-slate-500">{u.jabatan}</p>}
                </td>
                <td className="py-3 px-3 space-y-1">
                  <p className="text-[#0B1F4B] font-medium">{u.kelompok_keilmuan || '-'}</p>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                      u.availability_status === 'AKTIF'
                        ? 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]'
                        : u.availability_status === 'TUGAS_BELAJAR'
                        ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {u.availability_status}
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
                      u.verification_status === 'VERIFIED'
                        ? 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]'
                        : u.verification_status === 'PENDING_VERIFICATION'
                        ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                        : 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]'
                    }`}
                  >
                    {u.verification_status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    {u.verification_status === 'PENDING_VERIFICATION' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleQuickVerify(u, 'VERIFIED')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Verifikasi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickVerify(u, 'REJECTED')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#BE123C] border border-[#FECDD3] text-[11px] font-semibold cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Tolak</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditor(u)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-[#0B1F4B] text-[11px] font-semibold cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3 text-[#1D5FD6]" />
                      <span>Kelola</span>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal Edit Akun & Peran */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E2E8F0] my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#0B1F4B]">
                Kelola Akun &amp; Peran — {editingUser.nama_lengkap}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form className="mt-4 space-y-4" onSubmit={handleSaveEdit}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Verifikasi Registrasi
                  </label>
                  <select
                    value={editVerification}
                    onChange={(e) =>
                      setEditVerification(
                        e.target.value as 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'
                      )
                    }
                    className="w-full text-xs rounded-lg border border-slate-300 py-2 px-3 bg-white"
                  >
                    <option value="VERIFIED">VERIFIED (Aktif)</option>
                    <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                    <option value="REJECTED">REJECTED (Ditolak)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Ketersediaan Dosen
                  </label>
                  <select
                    value={editAvailability}
                    onChange={(e) =>
                      setEditAvailability(
                        e.target.value as 'AKTIF' | 'TUGAS_BELAJAR' | 'NONAKTIF'
                      )
                    }
                    className="w-full text-xs rounded-lg border border-slate-300 py-2 px-3 bg-white"
                  >
                    <option value="AKTIF">AKTIF (Tersedia Menelaah)</option>
                    <option value="TUGAS_BELAJAR">TUGAS_BELAJAR (Dikecualikan dari Plotting)</option>
                    <option value="NONAKTIF">NONAKTIF</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kelompok Keilmuan
                </label>
                <select
                  value={editKelompok}
                  onChange={(e) => setEditKelompok(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-300 py-2 px-3 bg-white"
                >
                  {KELOMPOK_KEILMUAN_OPTIONS.map((kk) => (
                    <option key={kk} value={kk}>
                      {kk}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Penetapan / Pencabutan Peran (Pergantian Kaprodi, Reviewer, dll.)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_ROLES.map((r) => {
                    const checked = editRoles.includes(r);
                    return (
                      <label
                        key={r}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                          checked
                            ? 'bg-[#EFF6FF] border-[#1D5FD6] text-[#0B1F4B] font-semibold'
                            : 'bg-white border-[#E2E8F0] text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRole(r)}
                          className="rounded border-slate-300 text-[#1D5FD6]"
                        />
                        <span>{formatRoleLabel(r)}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-[11px] text-amber-700 mt-1.5">
                  Catatan keamanan: Perubahan peran otomatis memutus sesi aktif pengguna terkait.
                </p>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  disabled={isSaving}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#132E6B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
