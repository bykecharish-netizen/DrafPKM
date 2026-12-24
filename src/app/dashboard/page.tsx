'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  useDashboardWorkspace,
  type WorkspaceNotificationItem,
} from '@/context/DashboardWorkspaceContext';
import { isSafeUrl } from '@/lib/security/sanitization';
import { sanitizeSearchInput } from '@/lib/utils/formatters';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';
import { handleAuthHttpStatus } from '@/lib/utils/clientAuthGuard';
import {
  SOP_SIX_PHASE_LABELS,
  formatSlaCountdown,
  getAdminDocLabel,
  getPhaseStepIndex,
  getProposalStatusMeta,
  type SopProposalItem,
} from '@/types/proposal';
import ProfileModal from '@/components/dashboard/modals/ProfileModal';
import ProposalModal from '@/components/dashboard/modals/ProposalModal';
import RevisionModal from '@/components/dashboard/modals/RevisionModal';
import ValidateRipModal from '@/components/dashboard/modals/ValidateRipModal';
import VerifyCompletenessModal from '@/components/dashboard/modals/VerifyCompletenessModal';
import CheckPokModal from '@/components/dashboard/modals/CheckPokModal';
import CoordinateReviewModal from '@/components/dashboard/modals/CoordinateReviewModal';
import AssignReviewersModal from '@/components/dashboard/modals/AssignReviewersModal';
import ReviewModal from '@/components/dashboard/modals/ReviewModal';
import NotaDinasModal from '@/components/dashboard/modals/NotaDinasModal';
import DisposisiDirekturModal from '@/components/dashboard/modals/DisposisiDirekturModal';
import DokumenAdminModal from '@/components/dashboard/modals/DokumenAdminModal';
import UploadReportModal from '@/components/dashboard/modals/UploadReportModal';
import KapusMonitoringPanel from '@/components/dashboard/panels/KapusMonitoringPanel';
import UserManagementPanel from '@/components/dashboard/panels/UserManagementPanel';
import {
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileDown,
  FileText,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  UserCog,
  X,
} from 'lucide-react';

type FilterTab = 'ALL' | 'MENUNGGU' | 'REVISI' | 'LOLOS' | 'DRAFT';

function getRoleSummary(role: string): { title: string; description: string } {
  switch (role) {
    case 'PEMOHON':
      return {
        title: 'Daftar Proposal Saya',
        description: 'Ajukan usulan baru, pantau status evaluasi, dan serahkan laporan akhir.',
      };
    case 'KAPRODI':
      return {
        title: 'Validasi Tema Program Studi',
        description: 'Tinjau kesesuaian tema proposal dosen terhadap RIP dan RIPKM program studi.',
      };
    case 'STAF_DATA_PPM':
      return {
        title: 'Antrean Kelengkapan & Pengarsipan',
        description: 'Verifikasi kelengkapan berkas proposal dan arsipkan laporan akhir kegiatan.',
      };
    case 'SEKRETARIS_PPM':
      return {
        title: 'Pemeriksaan POK & Koordinasi Reviu',
        description: 'Verifikasi ketersediaan anggaran POK dan tindak lanjuti hasil penilaian pereviu.',
      };
    case 'KAPUS_PPM':
      return {
        title: 'Seleksi, Penunjukan Pereviu & TTE',
        description: 'Tetapkan tim penelaah internal serta tanda tangani Nota Dinas dan draf surat.',
      };
    case 'ADMIN_UMUM_PPM':
      return {
        title: 'Persuratan & Dokumen Pelaksanaan',
        description: 'Susun Nota Dinas Pengantar dan draf Surat Perintah atau Keputusan Direktur.',
      };
    case 'REVIEWER':
      return {
        title: 'Penilaian Proposal Tertugas',
        description: 'Berikan penilaian naskah dan periksa perbaikan revisi yang ditugaskan.',
      };
    case 'DIREKTUR':
      return {
        title: 'Disposisi & Pengesahan Pimpinan',
        description: 'Tinjau Nota Dinas untuk disposisi dan sahkan Surat Perintah / Kepdir.',
      };
    default:
      return {
        title: 'Ruang Kerja SIM-PKM',
        description: 'Pengelolaan proposal penelitian dan pengabdian kepada masyarakat.',
      };
  }
}

const ACTION_BTN_PRIMARY =
  'px-3 py-1.5 rounded-md border-2 border-[#161615] bg-[#E04F16] hover:bg-[#C94310] text-white text-xs font-bold shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap';

const ACTION_BTN_DARK =
  'px-3 py-1.5 rounded-md border-2 border-[#161615] bg-[#161615] hover:bg-[#2C2C2A] text-white text-xs font-bold shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap';

const ACTION_BTN_AMBER =
  'px-3 py-1.5 rounded-md border-2 border-[#161615] bg-[#F3B72B] hover:bg-[#E7AA1E] text-[#161615] text-xs font-bold shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap';

export default function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  return <DashboardContent key={`${user.id}:${user.activeRole}`} />;
}

function DashboardContent() {
  const { user, refreshUser } = useAuth();
  const {
    activeSection,
    setActiveSection,
    proposals,
    setProposals,
    setUrgentBadgeCount,
    setNotifications,
    clearWorkspaceCache,
    consumePrefetchedProposals,
  } = useDashboardWorkspace();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [stafTab, setStafTab] = useState<'KELENGKAPAN' | 'LAPORAN' | 'SEMUA'>('KELENGKAPAN');
  const [direkturTab, setDirekturTab] = useState<'DISPOSISI_PENGESAHAN' | 'ARSIP_LAPORAN' | 'SEMUA'>(
    'DISPOSISI_PENGESAHAN'
  );
  const [jenisFilter, setJenisFilter] = useState<'ALL' | 'PENELITIAN' | 'PENGABDIAN_MASYARAKAT'>(
    'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDetailId, setExpandedDetailId] = useState<string | null>(null);
  const [monitoringRefreshTick, setMonitoringRefreshTick] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // State modal aksi
  const [isProposalModalOpen, setIsProposalModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [revisionProposal, setRevisionProposal] = useState<SopProposalItem | null>(null);
  const [ripProposal, setRipProposal] = useState<SopProposalItem | null>(null);
  const [completenessModalState, setCompletenessModalState] = useState<{
    proposal: SopProposalItem;
    mode: 'COMPLETENESS' | 'ARCHIVE_REPORT';
  } | null>(null);
  const [pokProposal, setPokProposal] = useState<SopProposalItem | null>(null);
  const [coordinateProposal, setCoordinateProposal] = useState<SopProposalItem | null>(null);
  const [assignProposal, setAssignProposal] = useState<SopProposalItem | null>(null);
  const [reviewProposal, setReviewProposal] = useState<SopProposalItem | null>(null);
  const [notaDinasProposal, setNotaDinasProposal] = useState<SopProposalItem | null>(null);
  const [disposisiProposal, setDisposisiProposal] = useState<SopProposalItem | null>(null);
  const [dokumenAdminProposal, setDokumenAdminProposal] = useState<SopProposalItem | null>(null);
  const [uploadReportProposal, setUploadReportProposal] = useState<SopProposalItem | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 5000);
  };

  const applyLoadedProposals = useCallback(
    (loaded: SopProposalItem[]) => {
      setProposals(loaded);
      setUrgentBadgeCount(loaded.filter((p) => p.category === 'PENDING').length);

      const notifItems: WorkspaceNotificationItem[] = [];
      for (const p of loaded) {
        const code = p.nomorProposal || p.id.slice(0, 8);
        const meta = getProposalStatusMeta(p.status);
        if (meta.filterBucket === 'REVISI') {
          notifItems.push({
            id: `notif-${p.id}`,
            code,
            title: p.judul,
            message: meta.label,
            tone: 'critical',
          });
        } else if (p.category === 'PENDING') {
          notifItems.push({
            id: `notif-${p.id}`,
            code,
            title: p.judul,
            message: meta.label,
            tone: 'pending',
          });
        } else if (p.status === 'DIARSIPKAN') {
          notifItems.push({
            id: `notif-${p.id}`,
            code,
            title: p.judul,
            message: 'Diarsipkan',
            tone: 'approved',
          });
        }
      }
      setNotifications(notifItems.slice(0, 6));
      setMonitoringRefreshTick((t) => t + 1);
    },
    [setNotifications, setProposals, setUrgentBadgeCount]
  );

  const fetchProposals = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const res = await fetch(apiUrl('/api/proposals'), {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      const data = await res.json();
      if (handleAuthHttpStatus(res.status, data, { clearCache: clearWorkspaceCache, refreshUser })) {
        return;
      }
      if (res.ok && data.success) {
        applyLoadedProposals(data.data || []);
      }
    } catch {
      // Abaikan gangguan sementara
    } finally {
      setIsLoading(false);
    }
  }, [user, applyLoadedProposals, clearWorkspaceCache, refreshUser]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    async function loadInitialProposals() {
      try {
        const prefetched = await consumePrefetchedProposals();
        if (prefetched) {
          if (
            !cancelled &&
            handleAuthHttpStatus(prefetched.status, prefetched.data, {
              clearCache: clearWorkspaceCache,
              refreshUser,
            })
          ) {
            return;
          }
          if (!cancelled && prefetched.status >= 200 && prefetched.status < 300 && prefetched.data?.success) {
            applyLoadedProposals(prefetched.data.data || []);
            return;
          }
        }

        const res = await fetch(apiUrl('/api/proposals'), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        const data = await res.json();
        if (
          !cancelled &&
          handleAuthHttpStatus(res.status, data, { clearCache: clearWorkspaceCache, refreshUser })
        ) {
          return;
        }
        if (!cancelled && res.ok && data.success) {
          applyLoadedProposals(data.data || []);
        }
      } catch {
        // Abaikan gangguan sementara
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadInitialProposals();
    return () => {
      cancelled = true;
    };
  }, [user, applyLoadedProposals, clearWorkspaceCache, refreshUser, consumePrefetchedProposals]);

  const handleActionSuccess = (message?: string) => {
    if (message) showToast(message);
    fetchProposals();
  };

  const handleSubmitDraftProposal = async (proposal: SopProposalItem) => {
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}`), {
        method: 'PATCH',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submit: true }),
      });
      const data = await res.json();
      if (handleAuthHttpStatus(res.status, data, { clearCache: clearWorkspaceCache, refreshUser })) {
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Gagal mengajukan draft ke Kaprodi');
      handleActionSuccess(data.message);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses pengajuan draft');
    }
  };

  const handleOpenDocument = async (
    proposalId: string,
    kind: 'proposal' | 'report' = 'proposal'
  ) => {
    try {
      const qs = kind === 'report' ? '?kind=report' : '';
      const res = await fetch(apiUrl(`/api/proposals/${proposalId}/document${qs}`), {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = await res.json();
      if (handleAuthHttpStatus(res.status, data, { clearCache: clearWorkspaceCache, refreshUser })) {
        return;
      }
      const targetUrl: string | undefined = data.downloadUrl || data.documentUrl;
      if (res.ok && targetUrl && isSafeUrl(targetUrl)) {
        const resolved = targetUrl.startsWith('/') ? withBasePath(targetUrl) : targetUrl;
        window.open(resolved, '_blank', 'noopener,noreferrer');
      } else {
        showToast(data.error || 'Tautan dokumen tidak tersedia atau ditolak kebijakan keamanan.');
      }
    } catch {
      showToast('Gagal mengambil tautan dokumen proposal.');
    }
  };

  const bucketCounts = useMemo(() => {
    let draft = 0;
    let menunggu = 0;
    let revisi = 0;
    let lolos = 0;

    for (const p of proposals) {
      const meta = getProposalStatusMeta(p.status);
      if (meta.filterBucket === 'DRAFT') draft++;
      else if (meta.filterBucket === 'MENUNGGU') menunggu++;
      else if (meta.filterBucket === 'REVISI') revisi++;
      else lolos++;
    }

    return { total: proposals.length, draft, menunggu, revisi, lolos };
  }, [proposals]);

  const filteredProposals = useMemo(() => {
    const q = sanitizeSearchInput(searchQuery).toLowerCase();
    return proposals.filter((p) => {
      const meta = getProposalStatusMeta(p.status);
      if (activeTab !== 'ALL' && meta.filterBucket !== activeTab) return false;

      if (user?.activeRole === 'STAF_DATA_PPM') {
        if (stafTab === 'KELENGKAPAN') {
          if (p.status !== 'MENUNGGU_VERIFIKASI_KELENGKAPAN') return false;
        } else if (stafTab === 'LAPORAN') {
          if (p.status !== 'MENUNGGU_VERIFIKASI_LAPORAN') return false;
        }
      }

      if (user?.activeRole === 'DIREKTUR') {
        if (direkturTab === 'DISPOSISI_PENGESAHAN') {
          if (
            p.status !== 'MENUNGGU_DISPOSISI_DIREKTUR' &&
            p.status !== 'MENUNGGU_PENGESAHAN_DIREKTUR'
          ) {
            return false;
          }
        } else if (direkturTab === 'ARSIP_LAPORAN') {
          if (p.status !== 'DIARSIPKAN') return false;
        }
      }

      if (jenisFilter !== 'ALL' && p.jenisKegiatan !== jenisFilter) return false;

      if (q) {
        const haystack = [
          p.nomorProposal || '',
          p.nomorNotaDinas || '',
          p.nomorDokumenAdministrasi || '',
          p.judul,
          p.prodi,
          p.pemohon?.namaLengkap || '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }

      return true;
    });
  }, [
    proposals,
    activeTab,
    user?.activeRole,
    stafTab,
    direkturTab,
    jenisFilter,
    searchQuery,
  ]);

  if (!user) return null;

  const activeRole = user.activeRole;
  const isReviewer = activeRole === 'REVIEWER';
  const showMonitoringAndAdmin =
    activeRole === 'KAPUS_PPM' || activeRole === 'DIREKTUR';
  const roleSummary = getRoleSummary(activeRole);

  const renderRoleActionButton = (prop: SopProposalItem) => {
    if (activeRole === 'PEMOHON' && prop.pemohon?.id === user.id) {
      if (prop.status === 'DRAFT') {
        return (
          <button
            type="button"
            onClick={() => handleSubmitDraftProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Ajukan ke Kaprodi
          </button>
        );
      }
      if (
        prop.status === 'REVISI_HASIL_REVIU' ||
        prop.status.startsWith('DIKEMBALIKAN_')
      ) {
        return (
          <button
            type="button"
            onClick={() => setRevisionProposal(prop)}
            className={ACTION_BTN_AMBER}
          >
            Unggah Revisi
          </button>
        );
      }
      if (prop.status === 'DALAM_PELAKSANAAN') {
        return (
          <button
            type="button"
            onClick={() => setUploadReportProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Unggah Laporan Akhir
          </button>
        );
      }
    }

    if (activeRole === 'KAPRODI' && prop.status === 'MENUNGGU_VALIDASI_KAPRODI') {
      return (
        <button
          type="button"
          onClick={() => setRipProposal(prop)}
          className={ACTION_BTN_PRIMARY}
        >
          Validasi RIP/RIPKM &amp; TTE
        </button>
      );
    }

    if (activeRole === 'STAF_DATA_PPM') {
      if (prop.status === 'MENUNGGU_VERIFIKASI_KELENGKAPAN') {
        return (
          <button
            type="button"
            onClick={() =>
              setCompletenessModalState({ proposal: prop, mode: 'COMPLETENESS' })
            }
            className={ACTION_BTN_PRIMARY}
          >
            Cek Kelengkapan &amp; Nomor
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_VERIFIKASI_LAPORAN') {
        return (
          <button
            type="button"
            onClick={() =>
              setCompletenessModalState({ proposal: prop, mode: 'ARCHIVE_REPORT' })
            }
            className={ACTION_BTN_PRIMARY}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Terima &amp; Arsipkan</span>
          </button>
        );
      }
    }

    if (activeRole === 'SEKRETARIS_PPM') {
      if (prop.status === 'MENUNGGU_CEK_ANGGARAN_POK') {
        return (
          <button
            type="button"
            onClick={() => setPokProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Periksa Anggaran POK
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_KOORDINASI_HASIL_REVIU') {
        return (
          <button
            type="button"
            onClick={() => setCoordinateProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Koordinasi Hasil Reviu
          </button>
        );
      }
    }

    if (activeRole === 'KAPUS_PPM') {
      if (prop.status === 'MENUNGGU_PENUNJUKAN_REVIEWER') {
        return (
          <button
            type="button"
            onClick={() => setAssignProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Tunjuk 3 Pereviu Internal
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_TTE_NOTA_DINAS' && !prop.tteNotaDinasAt) {
        return (
          <button
            type="button"
            onClick={() => setNotaDinasProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Periksa &amp; TTE Nota Dinas
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_PEMERIKSAAN_DOKUMEN_ADMIN') {
        return (
          <button
            type="button"
            onClick={() => setDokumenAdminProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Periksa Draf {getAdminDocLabel(prop.jenisKegiatan)}
          </button>
        );
      }
    }

    if (activeRole === 'REVIEWER') {
      if (prop.status === 'DALAM_PROSES_REVIU') {
        const ownRev = prop.reviews?.[0];
        return (
          <button
            type="button"
            onClick={() => setReviewProposal(prop)}
            className={ownRev?.isLocked ? ACTION_BTN_DARK : ACTION_BTN_PRIMARY}
          >
            {ownRev?.isLocked ? 'Lihat Form Terkunci' : 'Isi Form Penilaian'}
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_VERIFIKASI_REVISI') {
        return (
          <button
            type="button"
            onClick={() => setReviewProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Periksa Revisi
          </button>
        );
      }
    }

    if (activeRole === 'ADMIN_UMUM_PPM') {
      if (
        prop.status === 'MENUNGGU_DRAF_NOTA_DINAS' ||
        prop.status === 'DIKEMBALIKAN_NOTA_DINAS'
      ) {
        return (
          <button
            type="button"
            onClick={() => setNotaDinasProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Susun Draf Nota Dinas
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_TTE_NOTA_DINAS' && prop.tteNotaDinasAt) {
        return (
          <button
            type="button"
            onClick={() => setNotaDinasProposal(prop)}
            className={ACTION_BTN_AMBER}
          >
            Sampaikan ke Direktur
          </button>
        );
      }
      if (
        prop.status === 'MENUNGGU_DRAF_DOKUMEN_ADMIN' ||
        prop.status === 'DIKEMBALIKAN_DOKUMEN_ADMIN'
      ) {
        return (
          <button
            type="button"
            onClick={() => setDokumenAdminProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Susun Draf {getAdminDocLabel(prop.jenisKegiatan)}
          </button>
        );
      }
    }

    if (activeRole === 'DIREKTUR') {
      if (prop.status === 'MENUNGGU_DISPOSISI_DIREKTUR') {
        return (
          <button
            type="button"
            onClick={() => setDisposisiProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Disposisi Nota Dinas
          </button>
        );
      }
      if (prop.status === 'MENUNGGU_PENGESAHAN_DIREKTUR') {
        return (
          <button
            type="button"
            onClick={() => setDokumenAdminProposal(prop)}
            className={ACTION_BTN_PRIMARY}
          >
            Sahkan {getAdminDocLabel(prop.jenisKegiatan)}
          </button>
        );
      }
    }

    return null;
  };

  const statusTabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'ALL', label: 'Semua', count: bucketCounts.total },
    { key: 'MENUNGGU', label: 'Proses', count: bucketCounts.menunggu },
    { key: 'REVISI', label: 'Revisi', count: bucketCounts.revisi },
    { key: 'LOLOS', label: 'Selesai', count: bucketCounts.lolos },
    ...(activeRole === 'PEMOHON' || bucketCounts.draft > 0
      ? [{ key: 'DRAFT' as FilterTab, label: 'Draft', count: bucketCounts.draft }]
      : []),
  ];

  const isMonitoringView = showMonitoringAndAdmin && activeSection === 'skema';
  const isUserMgmtView = showMonitoringAndAdmin && activeSection === 'profil';

  return (
    <div className="max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-white text-[#161615] px-4 py-3 rounded-xl border-2 border-[#161615] shadow-[4px_4px_0px_#161615] text-xs flex items-start gap-2.5"
        >
          <span className="w-5 h-5 rounded bg-[#DCEEE2] border border-[#161615] inline-flex items-center justify-center shrink-0 mt-0.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#14532D]" />
          </span>
          <span className="leading-relaxed font-semibold flex-1">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Tutup notifikasi"
            className="p-0.5 rounded border border-[#161615] bg-[#F6F3EB] hover:bg-[#FCE4E4] text-[#161615] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header Halaman Ringkas (Tanpa Kartu Berlapis) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#161615] tracking-tight">
            {isMonitoringView
              ? 'Monitoring Kegiatan PPM'
              : isUserMgmtView
              ? 'Manajemen Pengguna & Peran'
              : roleSummary.title}
          </h2>
          <p className="text-xs text-[#4A4945] mt-0.5">
            {isMonitoringView
              ? 'Pantauan progres reviu, disposisi, dan pengarsipan secara menyeluruh.'
              : isUserMgmtView
              ? 'Pengaturan akun dosen, verifikasi, dan penetapan peran.'
              : `${user.prodi || 'Pusat PPM'} — ${roleSummary.description}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showMonitoringAndAdmin && (
            <div className="inline-flex bg-white p-1 rounded-md border border-[#161615] text-xs">
              <button
                type="button"
                onClick={() => setActiveSection('beranda')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  !isMonitoringView && !isUserMgmtView
                    ? 'bg-[#F3B72B] text-[#161615] font-bold border border-[#161615]'
                    : 'text-[#4A4945] hover:text-[#161615]'
                }`}
              >
                Antrean Tugas
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('skema')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  isMonitoringView
                    ? 'bg-[#F3B72B] text-[#161615] font-bold border border-[#161615]'
                    : 'text-[#4A4945] hover:text-[#161615]'
                }`}
              >
                Monitoring
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('profil')}
                className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                  isUserMgmtView
                    ? 'bg-[#F3B72B] text-[#161615] font-bold border border-[#161615]'
                    : 'text-[#4A4945] hover:text-[#161615]'
                }`}
              >
                Pengguna
              </button>
            </div>
          )}

          {activeRole === 'PEMOHON' && !isMonitoringView && !isUserMgmtView && (
            <>
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(true)}
                className="px-3.5 py-2 rounded-md border-2 border-[#161615] bg-white hover:bg-[#F6F3EB] text-[#161615] text-xs font-bold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer whitespace-nowrap"
              >
                <UserCog className="w-4 h-4" />
                <span>Profil Saya</span>
              </button>
              <button
                type="button"
                onClick={() => setIsProposalModalOpen(true)}
                className="px-4 py-2 rounded-md border-2 border-[#161615] bg-[#E04F16] hover:bg-[#C94310] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[3px_3px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Ajukan Proposal Baru</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mode 1: Monitoring Ringkas (Kapus / Direktur) */}
      {isMonitoringView ? (
        <KapusMonitoringPanel refreshTrigger={monitoringRefreshTick} />
      ) : isUserMgmtView ? (
        /* Mode 2: Manajemen Pengguna (Kapus / Direktur) */
        <UserManagementPanel onNotify={showToast} />
      ) : (
        /* Mode 3 (Default): Ruang Kerja Utama Ringkas & Langsung Siap Pakai */
        <>
          {/* 3 Kartu Ringkasan KPI Ramping */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className={`text-left rounded-xl border-2 border-[#161615] px-4 py-3.5 shadow-[3px_3px_0px_#161615] transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                activeTab === 'ALL' ? 'bg-[#F3B72B]/25' : 'bg-white hover:bg-[#FAF7F0]'
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A4945]">
                  {isReviewer ? 'Tugas Reviu' : 'Total Proposal'}
                </p>
                <p className="font-mono text-2xl font-extrabold text-[#161615] mt-0.5">
                  {bucketCounts.total}
                </p>
              </div>
              <span className="w-9 h-9 rounded-md bg-[#F6F3EB] border border-[#161615] inline-flex items-center justify-center text-[#161615] shrink-0">
                <FolderOpen className="w-4 h-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActiveTab(
                  bucketCounts.menunggu === 0 && bucketCounts.revisi > 0 ? 'REVISI' : 'MENUNGGU'
                )
              }
              className={`text-left rounded-xl border-2 border-[#161615] px-4 py-3.5 shadow-[3px_3px_0px_#161615] transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                activeTab === 'MENUNGGU' || activeTab === 'REVISI'
                  ? 'bg-[#FEF3C7]'
                  : 'bg-white hover:bg-[#FAF7F0]'
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A4945]">
                  Proses &amp; Revisi
                </p>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="font-mono text-2xl font-extrabold text-[#161615]">
                    {bucketCounts.menunggu + bucketCounts.revisi}
                  </span>
                  {bucketCounts.revisi > 0 && (
                    <span className="font-mono text-[11px] font-bold text-[#991B1B]">
                      ({bucketCounts.revisi} revisi)
                    </span>
                  )}
                </div>
              </div>
              <span className="w-9 h-9 rounded-md bg-[#FEF3C7] border border-[#161615] inline-flex items-center justify-center text-[#78350F] shrink-0">
                <Clock className="w-4 h-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('LOLOS')}
              className={`text-left rounded-xl border-2 border-[#161615] px-4 py-3.5 shadow-[3px_3px_0px_#161615] transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                activeTab === 'LOLOS' ? 'bg-[#DCEEE2]' : 'bg-white hover:bg-[#FAF7F0]'
              }`}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4A4945]">
                  Berjalan &amp; Arsip
                </p>
                <p className="font-mono text-2xl font-extrabold text-[#14532D] mt-0.5">
                  {bucketCounts.lolos}
                </p>
              </div>
              <span className="w-9 h-9 rounded-md bg-[#DCEEE2] border border-[#161615] inline-flex items-center justify-center text-[#14532D] shrink-0">
                <FileCheck2 className="w-4 h-4" />
              </span>
            </button>
          </section>

          {/* Kontainer Utama Daftar Proposal */}
          <section
            id="usulan-section"
            className="bg-white border-2 border-[#161615] rounded-xl shadow-[4px_4px_0px_#161615] overflow-hidden scroll-mt-20"
          >
            {/* Toolbar Filter & Pencarian */}
            <div className="p-4 sm:p-5 border-b border-[#161615]/20 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter status proposal">
                  {statusTabs.map((tab) => {
                    const isSelected = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setActiveTab(tab.key)}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-[#F3B72B] text-[#161615] border-[#161615]'
                            : 'bg-[#FAF7F0] text-[#4A4945] border-transparent hover:border-[#161615]/30 hover:text-[#161615]'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#161615]/40 text-[#161615]">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isReviewer && (
                    <select
                      aria-label="Filter jenis kegiatan"
                      value={jenisFilter}
                      onChange={(e) =>
                        setJenisFilter(
                          e.target.value as 'ALL' | 'PENELITIAN' | 'PENGABDIAN_MASYARAKAT'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[#161615] bg-white text-[#161615] focus:outline-none"
                    >
                      <option value="ALL">Semua Jenis</option>
                      <option value="PENELITIAN">Penelitian</option>
                      <option value="PENGABDIAN_MASYARAKAT">PkM</option>
                    </select>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#4A4945] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nomor atau judul..."
                      className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#161615] bg-white focus:bg-[#FFFDF7] focus:outline-none w-52 sm:w-60"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={fetchProposals}
                    aria-label="Muat ulang daftar proposal"
                    title="Muat ulang"
                    className="p-1.5 rounded-md border border-[#161615] bg-white hover:bg-[#FAF7F0] text-[#161615] cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {activeRole === 'STAF_DATA_PPM' && (
                <div className="flex flex-wrap gap-1.5 text-xs pt-1 border-t border-[#161615]/10">
                  {[
                    ['KELENGKAPAN', 'Antrean Kelengkapan & Penomoran'],
                    ['LAPORAN', 'Antrean Pengarsipan Laporan'],
                    ['SEMUA', 'Semua Berkas'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStafTab(key as typeof stafTab)}
                      className={`px-3 py-1 rounded-md border font-semibold transition-colors cursor-pointer ${
                        stafTab === key
                          ? 'bg-[#161615] text-white border-[#161615]'
                          : 'bg-white text-[#4A4945] border-[#161615]/30 hover:text-[#161615]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {activeRole === 'DIREKTUR' && (
                <div className="flex flex-wrap gap-1.5 text-xs pt-1 border-t border-[#161615]/10">
                  {[
                    ['DISPOSISI_PENGESAHAN', 'Menunggu Disposisi & Pengesahan'],
                    ['ARSIP_LAPORAN', 'Laporan Terarsip'],
                    ['SEMUA', 'Semua'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDirekturTab(key as typeof direkturTab)}
                      className={`px-3 py-1 rounded-md border font-semibold transition-colors cursor-pointer ${
                        direkturTab === key
                          ? 'bg-[#161615] text-white border-[#161615]'
                          : 'bg-white text-[#4A4945] border-[#161615]/30 hover:text-[#161615]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Tabel Data Bersih */}
            {isLoading ? (
              <div className="py-12 text-center text-xs text-[#4A4945]">
                Memuat daftar proposal...
              </div>
            ) : filteredProposals.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-2 bg-[#FAF7F0]/40">
                <p className="text-sm font-bold text-[#161615]">
                  Belum ada proposal pada tampilan ini
                </p>
                <p className="text-xs text-[#4A4945]">
                  {activeRole === 'PEMOHON' && proposals.length === 0
                    ? 'Klik tombol "Ajukan Proposal Baru" untuk membuat pengajuan pertama Anda.'
                    : 'Coba ubah filter status atau kata kunci pencarian.'}
                </p>
                {(activeTab !== 'ALL' || searchQuery || jenisFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('ALL');
                      setSearchQuery('');
                      setJenisFilter('ALL');
                    }}
                    className="mt-1 px-3 py-1.5 rounded-md border border-[#161615] bg-white hover:bg-[#F3B72B] text-xs font-bold text-[#161615] cursor-pointer"
                  >
                    Tampilkan Semua
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#F6F3EB] border-b border-[#161615]/25 text-[11px] font-bold uppercase tracking-wider text-[#4A4945]">
                    <tr>
                      <th className="py-2.5 px-4 whitespace-nowrap">Nomor &amp; Skema</th>
                      <th className="py-2.5 px-4 min-w-[210px]">Judul &amp; Pengusul</th>
                      {!isReviewer && (
                        <th className="py-2.5 px-3 whitespace-nowrap">Tahap</th>
                      )}
                      <th className="py-2.5 px-3 whitespace-nowrap">Status &amp; SLA</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#161615]/15">
                    {filteredProposals.map((prop) => {
                      const statusMeta = getProposalStatusMeta(prop.status);
                      const phaseIdx = getPhaseStepIndex(prop.fase);
                      const progressPct =
                        prop.status === 'DIARSIPKAN'
                          ? 100
                          : Math.round(((phaseIdx + 1) / SOP_SIX_PHASE_LABELS.length) * 100);
                      const isExpanded = expandedDetailId === prop.id;
                      const slaBadge =
                        (activeRole === 'PEMOHON' &&
                          (formatSlaCountdown(prop.slaRevisiBatasAt, 'Revisi 3 Hari') ||
                            formatSlaCountdown(prop.slaPelaksanaanBatasAt, 'Pelaksanaan 180 Hari') ||
                            formatSlaCountdown(prop.slaLaporanBatasAt, 'Laporan 2 Hari'))) ||
                        (activeRole === 'REVIEWER' &&
                          (prop.status === 'MENUNGGU_VERIFIKASI_REVISI'
                            ? formatSlaCountdown(prop.slaCekRevisiBatasAt, 'Cek Revisi 1 Hari')
                            : formatSlaCountdown(prop.slaReviuBatasAt, 'Reviu 10 Hari'))) ||
                        null;

                      return (
                        <React.Fragment key={prop.id}>
                          <tr className="hover:bg-[#FAF7F0] transition-colors align-middle">
                            {/* Nomor & Skema */}
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <p className="font-mono font-bold text-[#161615]">
                                {prop.nomorProposal || 'Belum Bernomor'}
                              </p>
                              <p className="text-[11px] text-[#4A4945] mt-0.5">
                                {prop.jenisKegiatan === 'PENELITIAN' ? 'Penelitian' : 'PkM'}
                              </p>
                              {!isReviewer && prop.nomorDokumenAdministrasi && (
                                <p className="font-mono text-[10px] font-semibold text-[#14532D] mt-0.5">
                                  {prop.nomorDokumenAdministrasi}
                                </p>
                              )}
                            </td>

                            {/* Judul & Pengusul */}
                            <td className="py-3.5 px-4">
                              <p className="text-xs sm:text-[13px] font-bold text-[#161615] leading-snug line-clamp-2">
                                {prop.judul}
                              </p>
                              <p className="text-[11px] text-[#4A4945] mt-0.5">
                                {isReviewer
                                  ? 'Penelaahan Anonim'
                                  : prop.pemohon?.namaLengkap || '-'}{' '}
                                • {prop.prodi}
                              </p>
                            </td>

                            {/* Tahap (Bar Tunggal Rapi, tanpa 6 kotak bertumpuk) */}
                            {!isReviewer && (
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="w-24 space-y-1">
                                  <div className="flex items-center justify-between font-mono text-[10px] text-[#4A4945]">
                                    <span className="font-bold text-[#161615]">
                                      {prop.status === 'DIARSIPKAN'
                                        ? 'Selesai'
                                        : `Fase ${phaseIdx + 1}/6`}
                                    </span>
                                    <span>{progressPct}%</span>
                                  </div>
                                  <div className="w-full h-1.5 bg-[#F6F3EB] border border-[#161615]/50 rounded-xs overflow-hidden">
                                    <div
                                      className={`h-full ${
                                        prop.status === 'DIARSIPKAN'
                                          ? 'bg-[#14532D]'
                                          : 'bg-[#F3B72B]'
                                      }`}
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                            )}

                            {/* Status & SLA */}
                            <td className="py-3.5 px-3 space-y-1">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`} />
                                <span>{statusMeta.label}</span>
                              </span>
                              {slaBadge && (
                                <p className="font-mono text-[10px] font-semibold text-[#78350F] whitespace-nowrap">
                                  {slaBadge}
                                </p>
                              )}
                            </td>

                            {/* Tombol Aksi */}
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenDocument(prop.id, 'proposal')}
                                  className="px-2.5 py-1.5 rounded-md border border-[#161615] bg-white hover:bg-[#F6F3EB] text-[11px] font-semibold text-[#161615] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>{isReviewer ? 'PDF Anonim' : 'PDF'}</span>
                                </button>

                                {!isReviewer && (
                                  <a
                                    href={apiUrl(`/api/proposals/${prop.id}/summary-sheet`)}
                                    className="px-2.5 py-1.5 rounded-md border border-[#161615] bg-[#FEF3C7] hover:bg-[#FDE68A] text-[11px] font-semibold text-[#78350F] inline-flex items-center gap-1"
                                    title="Unduh Lembar Pengesahan Otomatis (PDF)"
                                  >
                                    <FileDown className="w-3.5 h-3.5" />
                                    <span>Pengesahan</span>
                                  </a>
                                )}

                                {!isReviewer && prop.laporanAkhirUrl && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDocument(prop.id, 'report')}
                                    className="px-2.5 py-1.5 rounded-md border border-[#161615] bg-[#DCEEE2] hover:bg-[#CBE5D4] text-[11px] font-semibold text-[#14532D] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <FileCheck2 className="w-3.5 h-3.5" />
                                    <span>Laporan</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedDetailId(isExpanded ? null : prop.id)
                                  }
                                  className={`px-2.5 py-1.5 rounded-md border border-[#161615] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                    isExpanded
                                      ? 'bg-[#161615] text-white'
                                      : 'bg-white hover:bg-[#F6F3EB] text-[#161615]'
                                  }`}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{isExpanded ? 'Tutup' : 'Detail'}</span>
                                </button>

                                {renderRoleActionButton(prop)}
                              </div>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-[#FAF7F0]">
                              <td
                                colSpan={isReviewer ? 4 : 5}
                                className="p-4 border-t border-[#161615]/15"
                              >
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                                  <div className="p-3.5 rounded-lg bg-white border border-[#161615]/30 space-y-1.5">
                                    <p className="font-bold text-[#161615]">
                                      Ringkasan Tahapan &amp; Catatan
                                    </p>
                                    <p className="text-[#4A4945]">
                                      <strong className="text-[#161615]">Izin Prinsip:</strong>{' '}
                                      {prop.izinPrinsipAtasan ? 'Dikonfirmasi' : 'Belum'}{' '}
                                      {prop.izinPrinsipNomor ? `(${prop.izinPrinsipNomor})` : ''}
                                    </p>
                                    {!isReviewer && prop.snapshotNama && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Snapshot Pengusul:</strong>{' '}
                                        {prop.snapshotNama}
                                        {prop.snapshotNip ? ` (${prop.snapshotNip})` : ''}
                                      </p>
                                    )}
                                    {!isReviewer && prop.lokasiMitra && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Lokasi / Mitra:</strong>{' '}
                                        {prop.lokasiMitra}
                                      </p>
                                    )}
                                    {!isReviewer && prop.ringkasanDasar && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Ringkasan:</strong>{' '}
                                        {prop.ringkasanDasar}
                                      </p>
                                    )}
                                    {!isReviewer && prop.members && prop.members.length > 0 && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Tim:</strong>{' '}
                                        {prop.members
                                          .filter((m) => m.user?.namaLengkap)
                                          .map(
                                            (m) =>
                                              `${m.user?.namaLengkap}${
                                                m.peranTim ? ` (${m.peranTim})` : ''
                                              }`
                                          )
                                          .join(', ')}
                                      </p>
                                    )}
                                    {!isReviewer && prop.nomorNotaDinas && (
                                      <p className="text-[#4A4945] font-mono">
                                        <strong className="font-sans text-[#161615]">
                                          Nota Dinas:
                                        </strong>{' '}
                                        {prop.nomorNotaDinas}
                                      </p>
                                    )}
                                    {!isReviewer && prop.catatanKaprodi && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Kaprodi:</strong>{' '}
                                        {prop.catatanKaprodi}
                                      </p>
                                    )}
                                    {!isReviewer && prop.catatanKelengkapan && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Staf Data PPM:</strong>{' '}
                                        {prop.catatanKelengkapan}
                                      </p>
                                    )}
                                    {!isReviewer && prop.catatanAnggaranPok && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">Sekretaris PPM:</strong>{' '}
                                        {prop.catatanAnggaranPok}
                                      </p>
                                    )}
                                    {!isReviewer && prop.disposisiDirekturCatatan && (
                                      <p className="text-[#4A4945]">
                                        <strong className="text-[#161615]">
                                          Disposisi Direktur:
                                        </strong>{' '}
                                        {prop.disposisiDirekturCatatan}
                                      </p>
                                    )}
                                  </div>

                                  <div className="p-3.5 rounded-lg bg-white border border-[#161615]/30 space-y-2">
                                    <p className="font-bold text-[#161615]">
                                      {isReviewer ? 'Penilaian Saya' : 'Evaluasi Pereviu Internal'}
                                    </p>
                                    {!prop.reviews || prop.reviews.length === 0 ? (
                                      <p className="text-[#4A4945]">
                                        Belum ada data evaluasi pereviu pada tahap ini.
                                      </p>
                                    ) : (
                                      <div className="space-y-1.5">
                                        {prop.reviews.map((r) => (
                                          <div
                                            key={r.reviewerSlot}
                                            className="p-2.5 rounded bg-[#FAF7F0] border border-[#161615]/20 space-y-0.5"
                                          >
                                            <div className="flex items-center justify-between font-mono text-[11px]">
                                              <span className="font-bold text-[#161615]">
                                                Pereviu #{r.reviewerSlot}
                                                {r.reviewer?.namaLengkap
                                                  ? ` (${r.reviewer.namaLengkap})`
                                                  : ''}
                                              </span>
                                              <span className="font-bold text-[#161615]">
                                                {r.isLocked ? `Skor ${r.skorTotal ?? '-'}` : 'Draft'}
                                              </span>
                                            </div>
                                            {r.catatanPenilaian && (
                                              <p className="text-[#4A4945] text-[11px]">
                                                {r.catatanPenilaian}
                                              </p>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Modal-Modal Aksi */}
      <ProfileModal
        key={`profile-${user.id}-${isProfileModalOpen}`}
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        onSuccess={(msg) => {
          if (msg) showToast(msg);
        }}
      />

      <ProposalModal
        isOpen={isProposalModalOpen}
        ownProposals={proposals}
        onOpenProfile={() => {
          setIsProposalModalOpen(false);
          setIsProfileModalOpen(true);
        }}
        onClose={() => setIsProposalModalOpen(false)}
        onSuccess={handleActionSuccess}
      />

      <RevisionModal
        isOpen={Boolean(revisionProposal)}
        proposal={revisionProposal}
        onClose={() => setRevisionProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <ValidateRipModal
        key={`rip-${ripProposal?.id || 'none'}-${Boolean(ripProposal)}`}
        isOpen={Boolean(ripProposal)}
        proposal={ripProposal}
        onClose={() => setRipProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <VerifyCompletenessModal
        isOpen={Boolean(completenessModalState)}
        proposal={completenessModalState?.proposal || null}
        mode={completenessModalState?.mode || 'COMPLETENESS'}
        onClose={() => setCompletenessModalState(null)}
        onSuccess={handleActionSuccess}
      />

      <CheckPokModal
        isOpen={Boolean(pokProposal)}
        proposal={pokProposal}
        onClose={() => setPokProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <CoordinateReviewModal
        isOpen={Boolean(coordinateProposal)}
        proposal={coordinateProposal}
        onClose={() => setCoordinateProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <AssignReviewersModal
        key={`assign-${assignProposal?.id || 'none'}-${Boolean(assignProposal)}`}
        isOpen={Boolean(assignProposal)}
        proposal={assignProposal}
        onClose={() => setAssignProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <ReviewModal
        key={`review-${reviewProposal?.id || 'none'}-${Boolean(reviewProposal)}`}
        isOpen={Boolean(reviewProposal)}
        proposal={reviewProposal}
        onClose={() => setReviewProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <NotaDinasModal
        key={`nd-${notaDinasProposal?.id || 'none'}-${Boolean(notaDinasProposal)}`}
        isOpen={Boolean(notaDinasProposal)}
        proposal={notaDinasProposal}
        activeRole={activeRole}
        onClose={() => setNotaDinasProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <DisposisiDirekturModal
        key={`disp-${disposisiProposal?.id || 'none'}-${Boolean(disposisiProposal)}`}
        isOpen={Boolean(disposisiProposal)}
        proposal={disposisiProposal}
        onClose={() => setDisposisiProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <DokumenAdminModal
        key={`doc-${dokumenAdminProposal?.id || 'none'}-${Boolean(dokumenAdminProposal)}`}
        isOpen={Boolean(dokumenAdminProposal)}
        proposal={dokumenAdminProposal}
        activeRole={activeRole}
        onClose={() => setDokumenAdminProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <UploadReportModal
        isOpen={Boolean(uploadReportProposal)}
        proposal={uploadReportProposal}
        onClose={() => setUploadReportProposal(null)}
        onSuccess={handleActionSuccess}
      />
    </div>
  );
}
