'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  useDashboardWorkspace,
  type WorkspaceNotificationItem,
} from '@/context/DashboardWorkspaceContext';
import { isSafeUrl } from '@/lib/security/sanitization';
import { PKM_SCHEMES, TIMELINE_PHASES } from '@/constants/schemes';
import { sanitizeSearchInput } from '@/lib/utils/formatters';
import ProposalModal from '@/components/dashboard/modals/ProposalModal';
import ValidateCplModal from '@/components/dashboard/modals/ValidateCplModal';
import RevisionModal from '@/components/dashboard/modals/RevisionModal';
import AssignReviewersModal from '@/components/dashboard/modals/AssignReviewersModal';
import ReviewModal from '@/components/dashboard/modals/ReviewModal';
import ApproveFundingModal from '@/components/dashboard/modals/ApproveFundingModal';
import BypassModal from '@/components/dashboard/modals/BypassModal';
import KapusApproveModal from '@/components/dashboard/modals/KapusApproveModal';
import KapusMonitoringPanel from '@/components/dashboard/panels/KapusMonitoringPanel';
import UserManagementPanel from '@/components/dashboard/panels/UserManagementPanel';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  MessageSquareText,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';

type FilterTab = 'ALL' | 'DRAFT' | 'MENUNGGU' | 'REVISI' | 'LOLOS';

interface ProposalItem {
  id: string;
  no_agenda: string | null;
  no_registrasi: string | null;
  judul: string;
  skema: string;
  tahap: string;
  status: string;
  prodi: string;
  kelompok_keilmuan?: string | null;
  file_url: string;
  skor_rata_rata: number | null;
  is_bypass: boolean;
  alasan_bypass: string | null;
  created_at: string;
  category: 'PENDING' | 'IN_PROGRESS' | 'DONE';
  ketua?: {
    id?: string;
    nama_lengkap: string;
    nip_npm?: string;
    email?: string;
    gelar?: string | null;
  } | null;
  members?: Array<{
    id: string;
    user_id?: string;
    peran_tim: string;
    user?: {
      nama_lengkap: string;
      gelar?: string | null;
      nip_npm?: string;
    };
  }>;
  reviews?: Array<{
    id?: string;
    reviewer_slot: number;
    skor: number | null;
    catatan: string | null;
    is_locked: boolean;
    reviewer?: {
      nama_lengkap: string;
      gelar?: string | null;
    } | null;
  }>;
}

interface RoleHeaderConfig {
  heading: string;
  subtitle: string;
  ctaLabel: string;
  deadlineLabel: string;
  deadlineTime: string;
  deadlineNote: string;
}

const WORKFLOW_STEPS = [
  'Draf',
  'Validasi Prodi',
  'Review Internal',
  'Penetapan',
] as const;

function getRoleHeaderConfig(role: string): RoleHeaderConfig {
  switch (role) {
    case 'PENGUSUL':
      return {
        heading: 'Ruang Kerja Pengusul PKM',
        subtitle:
          'Kelola pengajuan proposal inovasi, pantau tahapan evaluasi, dan tindak lanjuti revisi substansi.',
        ctaLabel: '+ Ajukan Proposal Baru',
        deadlineLabel: 'Tenggat Unggah Proposal Internal:',
        deadlineTime: '5 hari lagi (30 Nov 2026, 23:59 WIB)',
        deadlineNote:
          'Pastikan Dosen Pembimbing telah dicantumkan pada susunan tim dan berkas sesuai format PKM 2026.',
      };
    case 'KAPRODI':
      return {
        heading: 'Ruang Kerja Validasi Kaprodi',
        subtitle:
          'Verifikasi kesesuaian Capaian Pembelajaran Lulusan (CPL) dan kelayakan akademik usulan program studi.',
        ctaLabel: 'Fokus Antrean Validasi',
        deadlineLabel: 'Batas Validasi Akademik Prodi:',
        deadlineTime: '7 hari lagi (02 Des 2026, 17:00 WIB)',
        deadlineNote: 'Seluruh usulan tervalidasi otomatis diteruskan ke antrean registrasi Pusat PPM.',
      };
    case 'KA_PPM':
      return {
        heading: 'Koordinasi Seleksi & Monitoring Kapus PPM',
        subtitle:
          'Pantau progres reviu, kepatuhan laporan, rekap Monev lintas prodi, plotting penelaah, dan persetujuan PPM.',
        ctaLabel: 'Kelola Antrean Plotting',
        deadlineLabel: 'Target Penyelesaian Plotting Reviewer:',
        deadlineTime: '03 Des 2026, 16:00 WIB',
        deadlineNote: 'Sistem menegakkan filter 3 syarat penelaah (AKTIF, Keilmuan Cocok, Anti-COI) secara otomatis.',
      };
    case 'STAF_PPM':
      return {
        heading: 'Antrean Operasional Staf PPM',
        subtitle:
          'Kelola antrean masuk proposal awal, berkas revisi, dan laporan melalui satu gerbang operasional Pusat PPM.',
        ctaLabel: 'Fokus Antrean Masuk',
        deadlineLabel: 'Target Verifikasi Administratif & Penomoran:',
        deadlineTime: '02 Des 2026, 17:00 WIB',
        deadlineNote: 'Seluruh proposal awal, revisi, dan laporan terpusat pada antrean operasional satu pintu.',
      };
    case 'SEKRETARIS_PPM':
      return {
        heading: 'Verifikasi Akun & Tata Kelola Peran PPM',
        subtitle:
          'Verifikasi pendaftaran akun baru, perbarui kelompok keilmuan & status dosen, serta atur penetapan/pencabutan peran.',
        ctaLabel: 'Tinjau Antrean Verifikasi',
        deadlineLabel: 'Kendali Akses & Integritas Sesi:',
        deadlineTime: 'Sinkronisasi Sesi Instan Aktif',
        deadlineNote: 'Pencabutan peran atau pergantian Kaprodi otomatis memutus sesi aktif pengguna terkait.',
      };
    case 'REVIEWER':
      return {
        heading: 'Ruang Kerja Penelaah Substansi',
        subtitle:
          'Evaluasi substansi usulan PKM secara objektif (blind review tahap proposal) dan kunci skor akhir.',
        ctaLabel: 'Mulai Penilaian Aktif',
        deadlineLabel: 'Masa Desk Evaluation Internal:',
        deadlineTime: '03 — 18 Des 2026 (23:59 WIB)',
        deadlineNote: 'Kunci hasil penilaian menggunakan konfirmasi kata sandi setelah catatan lengkap.',
      };
    case 'DIREKTUR':
      return {
        heading: 'Penetapan Pendanaan & Kebijakan',
        subtitle:
          'Tinjau rekapitulasi skor dewan reviewer dan sahkan keputusan pendanaan usulan PKM Poltek SSN.',
        ctaLabel: '+ Penugasan Strategis',
        deadlineLabel: 'Sidang Penetapan Pendanaan PKM:',
        deadlineTime: '22 Des 2026, 10:00 WIB',
        deadlineNote: 'Setiap pengesahan pendanaan dan penugasan langsung tercatat permanen pada audit log.',
      };
    case 'ADMIN':
    default:
      return {
        heading: 'Tata Kelola & Administrasi SIM-PKM',
        subtitle:
          'Pantau distribusi kuota skema, kelancaran alur seleksi lintas unit, dan kendali operasional sistem.',
        ctaLabel: 'Tinjau Antrean Sistem',
        deadlineLabel: 'Status Siklus Seleksi Internal 2026:',
        deadlineTime: 'Tahap Penerimaan & Verifikasi Aktif',
        deadlineNote: 'Seluruh kontrol otorisasi berbasis peran (RBAC) dan pencatatan audit beroperasi penuh.',
      };
  }
}

interface ProposalStageMeta {
  /** 1-indexed active step (1..4) */
  stepIndex: 1 | 2 | 3 | 4;
  isCompleted: boolean;
  isCritical: boolean;
  statusLabel: string;
  pillClasses: string;
  dotColor: string;
  filterBucket: Exclude<FilterTab, 'ALL'>;
}

function getProposalStageMeta(prop: ProposalItem): ProposalStageMeta {
  switch (prop.status) {
    case 'DRAFT':
      return {
        stepIndex: 1,
        isCompleted: false,
        isCritical: false,
        statusLabel: 'Draf Usulan',
        pillClasses: 'bg-slate-100 text-slate-700 border-slate-200',
        dotColor: 'bg-slate-500',
        filterBucket: 'DRAFT',
      };
    case 'MENUNGGU_VALIDASI_PRODI':
      return {
        stepIndex: 2,
        isCompleted: false,
        isCritical: false,
        statusLabel: 'Menunggu Validasi CPL',
        pillClasses: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        dotColor: 'bg-[#B45309]',
        filterBucket: 'MENUNGGU',
      };
    case 'MENUNGGU_REGISTRASI_PPM':
    case 'TERVERIFIKASI_ADMIN':
      return {
        stepIndex: 2,
        isCompleted: false,
        isCritical: false,
        statusLabel: 'Verifikasi Pusat PPM',
        pillClasses: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        dotColor: 'bg-[#B45309]',
        filterBucket: 'MENUNGGU',
      };
    case 'PENILAIAN_REVIEWER':
    case 'PROSES_REVIEW':
      return {
        stepIndex: 3,
        isCompleted: false,
        isCritical: false,
        statusLabel: 'Review Internal',
        pillClasses: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        dotColor: 'bg-[#B45309]',
        filterBucket: 'MENUNGGU',
      };
    case 'MENUNGGU_PENETAPAN':
      return {
        stepIndex: 4,
        isCompleted: false,
        isCritical: false,
        statusLabel: 'Menunggu Penetapan',
        pillClasses: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        dotColor: 'bg-[#B45309]',
        filterBucket: 'MENUNGGU',
      };
    case 'REVISI':
      return {
        stepIndex: 3,
        isCompleted: false,
        isCritical: true,
        statusLabel:
          prop.skor_rata_rata !== null && prop.skor_rata_rata < 60
            ? `Perlu Revisi (${prop.skor_rata_rata})`
            : 'Perlu Revisi',
        pillClasses: 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]',
        dotColor: 'bg-[#BE123C]',
        filterBucket: 'REVISI',
      };
    case 'DITOLAK':
      return {
        stepIndex: 4,
        isCompleted: false,
        isCritical: true,
        statusLabel: 'Tidak Lolos',
        pillClasses: 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]',
        dotColor: 'bg-[#BE123C]',
        filterBucket: 'REVISI',
      };
    case 'DISETUJUI':
    case 'SELESAI':
    case 'LOLOS':
      return {
        stepIndex: 4,
        isCompleted: true,
        isCritical: false,
        statusLabel: 'Lolos / Disetujui',
        pillClasses: 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]',
        dotColor: 'bg-[#0F766E]',
        filterBucket: 'LOLOS',
      };
    default:
      return {
        stepIndex: 2,
        isCompleted: false,
        isCritical: false,
        statusLabel: prop.status,
        pillClasses: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        dotColor: 'bg-[#B45309]',
        filterBucket: 'MENUNGGU',
      };
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  const {
    setUrgentBadgeCount,
    setNotifications,
    openGuidanceModal,
    setActiveSection,
  } = useDashboardWorkspace();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [stafQueueFilter, setStafQueueFilter] = useState<'ALL' | 'PROPOSAL' | 'REVISI' | 'LAPORAN'>('ALL');
  const [schemeFilter, setSchemeFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusStripDismissed, setStatusStripDismissed] = useState(false);
  const [expandedNotesId, setExpandedNotesId] = useState<string | null>(null);

  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [monitoringRefreshTick, setMonitoringRefreshTick] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modal states (all existing workflows preserved)
  const [isProposalModalOpen, setIsProposalModalOpen] = useState(false);
  const [selectedCplProposal, setSelectedCplProposal] = useState<ProposalItem | null>(null);
  const [selectedRevisionProposal, setSelectedRevisionProposal] = useState<ProposalItem | null>(null);
  const [selectedAssignProposal, setSelectedAssignProposal] = useState<ProposalItem | null>(null);
  const [selectedReviewProposal, setSelectedReviewProposal] = useState<ProposalItem | null>(null);
  const [selectedApproveProposal, setSelectedApproveProposal] = useState<ProposalItem | null>(null);
  const [selectedKapusApproveProposal, setSelectedKapusApproveProposal] = useState<ProposalItem | null>(null);
  const [selectedBypassProposal, setSelectedBypassProposal] = useState<ProposalItem | null>(null);
  const [isCreateBypassOpen, setIsCreateBypassOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  const fetchProposals = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/proposals', {
        headers: { 'Cache-Control': 'no-cache' },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setProposals(data.data || []);
        setMonitoringRefreshTick((t) => t + 1);
      }
    } catch (err) {
      console.error('Gagal mengambil daftar proposal:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    if (!user) return;
    fetch('/api/proposals', {
      headers: { 'Cache-Control': 'no-cache' },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (active && ok && data.success) {
          setProposals(data.data || []);
        }
      })
      .catch((err) => {
        console.error('Gagal mengambil daftar proposal:', err);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    const onUpdated = () => {
      fetchProposals();
    };
    window.addEventListener('sim-pkm:proposals-updated', onUpdated);
    return () => {
      window.removeEventListener('sim-pkm:proposals-updated', onUpdated);
    };
  }, [fetchProposals]);

  // Derived bucket counts for interactive KPIs & filter tabs
  const bucketCounts = useMemo(() => {
    let draft = 0;
    let menunggu = 0;
    let revisi = 0;
    let lolos = 0;

    for (const p of proposals) {
      const meta = getProposalStageMeta(p);
      if (meta.filterBucket === 'DRAFT') draft++;
      else if (meta.filterBucket === 'MENUNGGU') menunggu++;
      else if (meta.filterBucket === 'REVISI') revisi++;
      else if (meta.filterBucket === 'LOLOS') lolos++;
    }

    return {
      total: proposals.length,
      draft,
      menunggu,
      revisi,
      lolos,
    };
  }, [proposals]);

  // Sync sidebar badge & topbar notification bell with live proposals
  useEffect(() => {
    if (!user) return;

    const badgeTotal =
      user.active_role === 'PENGUSUL'
        ? bucketCounts.revisi
        : proposals.filter((p) => p.category === 'PENDING').length;

    setUrgentBadgeCount(badgeTotal);

    const notifItems: WorkspaceNotificationItem[] = [];
    for (const p of proposals) {
      const code = p.no_registrasi || p.no_agenda || p.id;
      if (p.status === 'REVISI') {
        notifItems.push({
          id: `notif-${p.id}`,
          code,
          title: p.judul,
          message: 'Perlu Revisi',
          tone: 'critical',
        });
      } else if (p.category === 'PENDING') {
        notifItems.push({
          id: `notif-${p.id}`,
          code,
          title: p.judul,
          message: 'Menunggu Tindakan',
          tone: 'pending',
        });
      } else if (p.status === 'DISETUJUI' || p.status === 'LOLOS') {
        notifItems.push({
          id: `notif-${p.id}`,
          code,
          title: p.judul,
          message: 'Lolos Seleksi',
          tone: 'approved',
        });
      }
    }
    setNotifications(notifItems.slice(0, 6));
  }, [user, proposals, bucketCounts.revisi, setUrgentBadgeCount, setNotifications]);

  // 4 Interactive KPI Summary Cards (act as quick filters!)
  const kpiCards = useMemo(() => {
    if (!user) return [];

    const isPengusul = user.active_role === 'PENGUSUL';
    return [
      {
        id: 'kpi-total',
        targetTab: 'ALL' as FilterTab,
        label: isPengusul ? 'Usulan Saya' : 'Total Usulan',
        value: bucketCounts.total,
        helper: isPengusul ? 'Terdaftar pada siklus 2026' : `Cakupan ${user.prodi || 'lintas prodi'}`,
        tone: 'navy' as const,
        Icon: FolderOpen,
      },
      {
        id: 'kpi-pending',
        targetTab: 'MENUNGGU' as FilterTab,
        label: 'Menunggu Verifikasi',
        value: bucketCounts.menunggu,
        helper: 'Tahap validasi & review aktif',
        tone: 'amber' as const,
        Icon: Clock,
      },
      {
        id: 'kpi-revision',
        targetTab: 'REVISI' as FilterTab,
        label: 'Perlu Revisi',
        value: bucketCounts.revisi,
        helper:
          bucketCounts.revisi > 0
            ? 'Segera unggah perbaikan berkas'
            : 'Tidak ada revisi tertunda',
        tone: 'crimson' as const,
        Icon: AlertTriangle,
      },
      {
        id: 'kpi-approved',
        targetTab: 'LOLOS' as FilterTab,
        label: 'Lolos Seleksi',
        value: bucketCounts.lolos,
        helper: 'Disetujui & ditetapkan',
        tone: 'teal' as const,
        Icon: FileCheck2,
      },
    ];
  }, [user, bucketCounts]);

  const filteredProposals = useMemo(() => {
    const q = sanitizeSearchInput(searchQuery).toLowerCase();
    return proposals.filter((p) => {
      const meta = getProposalStageMeta(p);
      if (activeTab !== 'ALL' && meta.filterBucket !== activeTab) return false;
      if (user?.active_role === 'STAF_PPM' && stafQueueFilter !== 'ALL') {
        if (stafQueueFilter === 'LAPORAN' && p.tahap !== 'LAPORAN') return false;
        if (stafQueueFilter === 'REVISI' && p.status !== 'REVISI') return false;
        if (
          stafQueueFilter === 'PROPOSAL' &&
          !(p.tahap === 'PROPOSAL' && p.status !== 'REVISI')
        ) {
          return false;
        }
      }
      if (schemeFilter && !p.skema.toUpperCase().includes(schemeFilter.toUpperCase())) {
        return false;
      }

      if (q) {
        const haystack = [
          p.no_registrasi || '',
          p.no_agenda || '',
          p.judul,
          p.skema,
          p.prodi,
          p.ketua?.nama_lengkap || '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }
      return true;
    });
  }, [proposals, activeTab, stafQueueFilter, user?.active_role, schemeFilter, searchQuery]);

  // Nearest 3 PKM milestones for Right Column Widget 2
  const nearestMilestones = useMemo(() => {
    const upcomingOrActive = TIMELINE_PHASES.filter((p) => p.status !== 'Selesai');
    return upcomingOrActive.length >= 3
      ? upcomingOrActive.slice(0, 3)
      : TIMELINE_PHASES.slice(-3);
  }, []);

  if (!user) return null;

  const headerConfig = getRoleHeaderConfig(user.active_role);

  const handlePrimaryCta = () => {
    if (user.active_role === 'PENGUSUL') {
      setIsProposalModalOpen(true);
      return;
    }
    if (user.active_role === 'DIREKTUR') {
      setIsCreateBypassOpen(true);
      return;
    }
    if (user.active_role === 'SEKRETARIS_PPM') {
      const target = document.getElementById('manajemen-akun-section');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    setActiveTab('MENUNGGU');
    setActiveSection('usulan');
    const target = document.getElementById('usulan-section');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleKpiClick = (tab: FilterTab) => {
    setActiveTab((prev) => (prev === tab && tab !== 'ALL' ? 'ALL' : tab));
    setActiveSection('usulan');
  };

  const handleRegisterProposal = async (prop: ProposalItem) => {
    try {
      const res = await fetch(`/api/proposals/${prop.id}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        credentials: 'same-origin',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menerbitkan nomor registrasi');
      }
      showToast(`Nomor Registrasi ${data.no_registrasi} berhasil diterbitkan.`);
      fetchProposals();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menerbitkan nomor registrasi';
      showToast(message);
    }
  };

  const handleOpenSafeFile = (fileUrl: string) => {
    if (fileUrl && isSafeUrl(fileUrl)) {
      window.open(fileUrl, '_blank', 'noopener,noreferrer');
    } else {
      showToast('Tautan berkas usulan belum tersedia atau tidak valid.');
    }
  };

  const filterTabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'ALL', label: 'Semua', count: bucketCounts.total },
    { id: 'DRAFT', label: 'Draf', count: bucketCounts.draft },
    { id: 'MENUNGGU', label: 'Menunggu', count: bucketCounts.menunggu },
    { id: 'REVISI', label: 'Perlu Revisi', count: bucketCounts.revisi },
    { id: 'LOLOS', label: 'Lolos', count: bucketCounts.lolos },
  ];

  return (
    <div
      id="dashboard-content-panel"
      className="p-5 sm:p-6 lg:p-8 space-y-6 max-w-[1360px] w-full mx-auto"
    >
      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-[#0B1F4B] text-white text-xs font-medium py-3 px-4 rounded-xl shadow-[0_12px_28px_-6px_rgba(11,31,75,0.35)] border border-[#1D5FD6]/40 inline-flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* =====================================================================
          ROW 1: COMPACT WORKSPACE HEADER + DISMISSIBLE CONTEXTUAL STATUS STRIP
         ===================================================================== */}
      <section aria-label="Kepala Ruang Kerja" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F4B] tracking-[-0.02em] leading-tight">
              {headerConfig.heading}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-600 mt-1 leading-relaxed">
              {headerConfig.subtitle}
            </p>
          </div>

          {/* Single Primary CTA Button */}
          <div className="shrink-0">
            <button
              id="btn-create-proposal"
              type="button"
              onClick={handlePrimaryCta}
              className="bg-[#0B1F4B] hover:bg-[#132E6B] active:scale-[0.99] text-white px-4 py-2.5 rounded-lg text-xs sm:text-[13px] font-semibold whitespace-nowrap inline-flex items-center gap-2 shadow-[0_2px_8px_rgba(11,31,75,0.18)] hover:shadow-[0_6px_20px_-4px_rgba(29,95,214,0.38)] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] focus-visible:ring-offset-2"
            >
              <span>{headerConfig.ctaLabel}</span>
            </button>
          </div>
        </div>

        {/* Slim, Dismissible Contextual Status Strip with subtle 3-4% circuit watermark */}
        {!statusStripDismissed && (
          <div
            role="region"
            aria-label="Informasi tenggat siklus aktif"
            className="ssn-circuit-watermark relative rounded-xl bg-[#EFF6FF] border border-[#DBEAFE] border-l-4 border-l-[#1D5FD6] px-4 py-3 flex items-start sm:items-center justify-between gap-3"
          >
            <div className="flex items-start sm:items-center gap-2.5 text-xs leading-relaxed text-[#0B1F4B] min-w-0">
              <Clock className="w-4 h-4 text-[#1D5FD6] shrink-0 mt-0.5 sm:mt-0" />
              <p className="min-w-0">
                <span className="font-semibold">{headerConfig.deadlineLabel}</span>{' '}
                <span className="font-mono font-semibold text-[#1D5FD6]">
                  {headerConfig.deadlineTime}
                </span>{' '}
                <span className="text-slate-600">— {headerConfig.deadlineNote}</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setStatusStripDismissed(true)}
              aria-label="Sembunyikan bilah pengingat tenggat"
              className="p-1 rounded-md text-slate-400 hover:text-[#0B1F4B] hover:bg-white/70 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* =====================================================================
          ROW 2: 4 INTERACTIVE KPI SUMMARY CARDS (QUICK FILTERS)
         ===================================================================== */}
      <section aria-label="Ringkasan Kinerja & Filter Cepat">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {kpiCards.map(({ id, targetTab, label, value, helper, tone, Icon }) => {
            const isActiveFilter = activeTab === targetTab && targetTab !== 'ALL';
            const isUrgentRevision = tone === 'crimson' && value > 0;

            let topBarColor = 'bg-[#0B1F4B]';
            let iconBoxClasses = 'bg-[#F4F7FB] text-[#0B1F4B] border-[#E2E8F0]';
            let valueColor = 'text-[#0B1F4B]';

            if (tone === 'amber') {
              topBarColor = 'bg-[#B45309]';
              iconBoxClasses = 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
            } else if (tone === 'crimson') {
              topBarColor = value > 0 ? 'bg-[#BE123C]' : 'bg-slate-300';
              iconBoxClasses =
                value > 0
                  ? 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]'
                  : 'bg-[#F4F7FB] text-slate-500 border-[#E2E8F0]';
              valueColor = value > 0 ? 'text-[#BE123C]' : 'text-[#0B1F4B]';
            } else if (tone === 'teal') {
              topBarColor = 'bg-[#0F766E]';
              iconBoxClasses = 'bg-[#ECFDF5] text-[#0F766E] border-[#A7F3D0]';
              valueColor = value > 0 ? 'text-[#0F766E]' : 'text-[#0B1F4B]';
            }

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleKpiClick(targetTab)}
                aria-pressed={isActiveFilter}
                className={`group relative overflow-hidden text-left rounded-xl p-5 border transition-all cursor-pointer flex flex-col justify-between shadow-[0_1px_2px_rgba(11,31,75,0.04)] hover:shadow-[0_6px_16px_-6px_rgba(11,31,75,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
                  isUrgentRevision
                    ? 'bg-[#FFF1F2]/65 border-[#FECDD3] hover:border-[#BE123C]/50'
                    : 'bg-white border-[#E2E8F0] hover:border-[#1D5FD6]/50'
                } ${isActiveFilter ? 'ring-2 ring-[#1D5FD6] border-[#1D5FD6]' : ''}`}
              >
                {/* Semantic Top Accent Hairline */}
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${topBarColor}`} />

                <div className="flex items-start justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-600">{label}</span>
                  <span
                    className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center shrink-0 ${iconBoxClasses}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                </div>

                <div className="mt-3">
                  <p className={`font-mono text-[28px] font-bold leading-none tracking-tight ${valueColor}`}>
                    {value}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] truncate ${
                        isUrgentRevision ? 'text-[#BE123C] font-medium' : 'text-slate-500'
                      }`}
                    >
                      {helper}
                    </span>
                    <span className="text-[10px] font-semibold text-[#1D5FD6] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      Filter →
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          ROLE-SPECIFIC MODULES: KAPUS MONITORING (P05) & SEKRETARIS PPM (P08)
         ===================================================================== */}
      {user.active_role === 'KA_PPM' && (
        <KapusMonitoringPanel refreshTrigger={monitoringRefreshTick} />
      )}

      {(user.active_role === 'SEKRETARIS_PPM' || user.active_role === 'ADMIN') && (
        <UserManagementPanel onNotify={showToast} />
      )}

      {/* =====================================================================
          ROW 3: ASYMMETRIC 2-COLUMN MAIN CONTENT (8 COLS LEFT / 4 COLS RIGHT)
         ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (8 COLS): PRIMARY WORK AREA — PROGRES & DAFTAR USULAN AKTIF */}
        <section
          id="usulan-section"
          aria-labelledby="usulan-heading"
          className="lg:col-span-8 scroll-mt-24 bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-5"
        >
          {/* Section Header + Search Input */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                id="usulan-heading"
                className="text-base font-bold text-[#0B1F4B] tracking-[-0.02em]"
              >
                Progres &amp; Daftar Usulan Aktif
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Menampilkan berkas sesuai kewenangan peran aktif dan tahapan seleksi
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode, judul, atau ketua..."
                aria-label="Cari usulan proposal"
                className="w-full pl-8 pr-8 py-2 text-xs bg-[#F4F7FB] focus:bg-white border border-[#E2E8F0] focus:border-[#1D5FD6] rounded-lg text-[#0B1F4B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D5FD6]/15 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Bersihkan kata kunci pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1F4B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Filter Tabs Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
            <div
              role="tablist"
              aria-label="Filter tahapan usulan"
              className="inline-flex items-center gap-1 bg-[#F4F7FB] p-1 rounded-lg border border-[#E2E8F0] overflow-x-auto max-w-full"
            >
              {filterTabs.map((tab) => {
                const selected = activeTab === tab.id;
                const isRevTab = tab.id === 'REVISI' && tab.count > 0;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`whitespace-nowrap px-3 py-1.5 rounded-md text-xs transition-all cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
                      selected
                        ? 'bg-[#0B1F4B] text-white font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F4B] font-medium'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                        selected
                          ? 'bg-white/15 text-white'
                          : isRevTab
                          ? 'bg-[#FFF1F2] text-[#BE123C] font-bold'
                          : 'bg-white text-slate-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {schemeFilter && (
              <button
                type="button"
                onClick={() => setSchemeFilter(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] text-xs font-mono font-semibold cursor-pointer hover:bg-[#DBEAFE]/60 transition-colors"
              >
                <span>Skema: {schemeFilter}</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Filter Antrean Operasional Satu Pintu Khusus STAF_PPM (P03) */}
          {user.active_role === 'STAF_PPM' && (
            <div className="flex flex-wrap items-center gap-2 bg-[#F4F7FB]/80 border border-[#E2E8F0] rounded-lg px-3 py-2 text-xs">
              <span className="font-semibold text-[#0B1F4B] mr-1">Antrean Satu Pintu:</span>
              {(
                [
                  ['ALL', 'Semua Berkas'],
                  ['PROPOSAL', 'Proposal Awal'],
                  ['REVISI', 'Berkas Revisi'],
                  ['LAPORAN', 'Laporan Kemajuan/Akhir'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStafQueueFilter(key)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    stafQueueFilter === key
                      ? 'bg-[#1D5FD6] text-white font-semibold'
                      : 'bg-white border border-[#E2E8F0] text-slate-600 hover:text-[#0B1F4B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Active Proposal Cards List / Empty State */}
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 text-xs">
              <div className="w-6 h-6 border-2 border-[#1D5FD6] border-t-transparent rounded-full animate-spin" />
              <span>Memuat daftar usulan aktif...</span>
            </div>
          ) : filteredProposals.length === 0 ? (
            /* Well-Designed Intentional Empty State */
            <div className="py-12 px-6 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F4F7FB]/55 flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-xl bg-white border border-[#E2E8F0] shadow-[0_2px_8px_rgba(11,31,75,0.05)] flex items-center justify-center mb-4">
                <svg
                  aria-hidden="true"
                  className="w-7 h-7 text-[#0B1F4B]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
                  />
                </svg>
              </div>

              <h3 className="text-sm font-bold text-[#0B1F4B]">
                {proposals.length === 0
                  ? 'Belum Ada Usulan PKM Terdaftar'
                  : 'Tidak Ada Usulan pada Filter Ini'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mt-1 leading-relaxed">
                {proposals.length === 0
                  ? 'Mulai susun proposal inovasi tim Anda sesuai skema PKM 2026 Poltek SSN untuk memasuki tahapan validasi.'
                  : 'Coba ubah tab status atau bersihkan kata kunci pencarian untuk melihat seluruh daftar berkas.'}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {proposals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('ALL');
                      setSchemeFilter(null);
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-xs font-semibold text-[#0B1F4B] transition-colors cursor-pointer"
                  >
                    Tampilkan Semua Usulan
                  </button>
                )}

                {user.active_role === 'PENGUSUL' && (
                  <button
                    type="button"
                    onClick={() => setIsProposalModalOpen(true)}
                    className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#132E6B] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Buat Usulan Pertama</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredProposals.map((prop) => {
                const stage = getProposalStageMeta(prop);
                const codeLabel = prop.no_registrasi || prop.no_agenda || prop.id;
                const reviewerNotes =
                  prop.reviews?.filter((r) => r.catatan && r.catatan.trim().length > 0) || [];
                const isNotesExpanded = expandedNotesId === prop.id;

                return (
                  <article
                    key={prop.id}
                    className={`rounded-xl border p-4 sm:p-5 transition-all space-y-4 ${
                      stage.isCritical
                        ? 'border-[#FECDD3] bg-[#FFF1F2]/20 hover:border-[#BE123C]/40'
                        : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
                    }`}
                  >
                    {/* Top Row: Monospace ID + Shield Scheme Badge + Semantic Status Pill */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#0B1F4B]">
                          {codeLabel}
                        </span>

                        {/* Shield-inspired Scheme Tag */}
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-[#F4F7FB] text-[#0B1F4B] border border-[#E2E8F0]">
                          <span className="w-1.5 h-1.5 rotate-45 bg-[#1D5FD6]" />
                          {prop.skema}
                        </span>

                        {prop.tahap === 'LAPORAN' && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0] text-[10px] font-mono font-semibold">
                            LAPORAN
                          </span>
                        )}

                        {prop.is_bypass && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FFFBEB] text-[#B45309] border border-[#C8962E]/40 text-[10px] font-mono font-semibold">
                            Penugasan Strategis
                          </span>
                        )}
                      </div>

                      {/* Semantic Status Pill */}
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap ${stage.pillClasses}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${stage.dotColor}`} />
                        {stage.statusLabel}
                      </span>
                    </div>

                    {/* Proposal Title & Team / Advisor Metadata */}
                    <div>
                      <h3 className="text-sm sm:text-[15px] font-bold text-[#0B1F4B] leading-snug tracking-[-0.01em]">
                        {prop.judul}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="font-medium text-slate-600">{prop.prodi}</span>
                        {prop.kelompok_keilmuan && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              •
                            </span>
                            <span>
                              Keilmuan:{' '}
                              <strong className="font-medium text-[#0B1F4B]">
                                {prop.kelompok_keilmuan}
                              </strong>
                            </span>
                          </>
                        )}
                        {prop.ketua?.nama_lengkap && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              •
                            </span>
                            <span>
                              Ketua Tim:{' '}
                              <strong className="font-medium text-[#0B1F4B]">
                                {prop.ketua.nama_lengkap}
                              </strong>
                            </span>
                          </>
                        )}
                        {prop.members && prop.members.some((m) => m.peran_tim === 'Dosen Pembimbing' && m.user?.nama_lengkap) && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              •
                            </span>
                            <span>
                              Pembimbing:{' '}
                              <strong className="font-medium text-[#0B1F4B]">
                                {prop.members
                                  .filter((m) => m.peran_tim === 'Dosen Pembimbing')
                                  .map((m) => m.user?.nama_lengkap)
                                  .filter(Boolean)
                                  .join(', ')}
                              </strong>
                            </span>
                          </>
                        )}
                        {prop.members && prop.members.some((m) => m.peran_tim !== 'Dosen Pembimbing' && m.user?.nama_lengkap) && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              •
                            </span>
                            <span>
                              Anggota:{' '}
                              {prop.members
                                .filter((m) => m.peran_tim !== 'Dosen Pembimbing')
                                .map((m) => m.user?.nama_lengkap)
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          </>
                        )}
                        {prop.skor_rata_rata !== null && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              •
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#0B1F4B]">
                              Skor: {prop.skor_rata_rata}/100
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Inline Horizontal 4-Step Workflow Tracker */}
                    <div
                      aria-label="Tahapan alur usulan"
                      className="pt-3 pb-1 border-t border-[#E2E8F0]/80"
                    >
                      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {WORKFLOW_STEPS.map((stepName, idx) => {
                          const stepNumber = (idx + 1) as 1 | 2 | 3 | 4;
                          const isPast =
                            stage.isCompleted || stepNumber < stage.stepIndex;
                          const isCurrent =
                            !stage.isCompleted && stepNumber === stage.stepIndex;

                          return (
                            <li
                              key={stepName}
                              className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 border text-[11px] ${
                                isCurrent
                                  ? stage.isCritical
                                    ? 'bg-[#FFF1F2] border-[#FECDD3] text-[#BE123C] font-semibold'
                                    : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D5FD6] font-semibold'
                                  : isPast
                                  ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F766E] font-medium'
                                  : 'bg-[#F8FAFC]/60 border-transparent text-slate-400'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full font-mono text-[10px] font-bold inline-flex items-center justify-center shrink-0 ${
                                  isCurrent
                                    ? stage.isCritical
                                      ? 'bg-[#BE123C] text-white'
                                      : 'bg-[#1D5FD6] text-white'
                                    : isPast
                                    ? 'bg-[#0F766E] text-white'
                                    : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                {isPast ? <Check className="w-2.5 h-2.5" /> : stepNumber}
                              </span>
                              <span className="truncate">{stepName}</span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>

                    {/* Expandable Reviewer Notes Drawer */}
                    {isNotesExpanded && reviewerNotes.length > 0 && (
                      <div className="rounded-lg bg-[#F4F7FB] border border-[#E2E8F0] p-3.5 space-y-2 text-xs">
                        <p className="font-semibold text-[#0B1F4B] text-[11px] uppercase tracking-wider">
                          Catatan Evaluasi Penelaah
                        </p>
                        {reviewerNotes.map((rev, i) => (
                          <div
                            key={rev.id || i}
                            className="bg-white rounded-md p-2.5 border border-[#E2E8F0] text-slate-700 leading-relaxed"
                          >
                            <span className="font-mono text-[10px] font-semibold text-[#1D5FD6] block mb-0.5">
                              Reviewer {rev.reviewer_slot}
                              {rev.skor !== null ? ` • Skor: ${rev.skor}` : ''}
                            </span>
                            <p>{rev.catatan}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Direct Contextual Action Footer */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {reviewerNotes.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedNotesId((prev) => (prev === prop.id ? null : prop.id))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-xs font-medium text-slate-700 hover:text-[#0B1F4B] transition-colors cursor-pointer"
                          >
                            <MessageSquareText className="w-3.5 h-3.5 text-[#1D5FD6]" />
                            <span>
                              {isNotesExpanded ? 'Tutup Catatan' : 'Lihat Catatan'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenSafeFile(prop.file_url)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-xs font-medium text-slate-700 hover:text-[#0B1F4B] transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          <span>Lihat Berkas</span>
                        </button>
                      </div>

                      {/* Role-Specific Primary Contextual Actions */}
                      <div className="flex items-center gap-2 ml-auto">
                        {user.active_role === 'PENGUSUL' && prop.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => setSelectedRevisionProposal(prop)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Lanjutkan Draf</span>
                          </button>
                        )}

                        {user.active_role === 'PENGUSUL' && prop.status === 'REVISI' && (
                          <button
                            type="button"
                            onClick={() => setSelectedRevisionProposal(prop)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#BE123C] hover:bg-[#9F1239] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Unggah Revisi</span>
                          </button>
                        )}

                        {user.active_role === 'KAPRODI' &&
                          prop.status === 'MENUNGGU_VALIDASI_PRODI' && (
                            <button
                              type="button"
                              onClick={() => setSelectedCplProposal(prop)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>Validasi CPL</span>
                            </button>
                          )}

                        {user.active_role === 'STAF_PPM' && !prop.no_registrasi && (
                          <button
                            type="button"
                            onClick={() => handleRegisterProposal(prop)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Terbitkan No. Reg</span>
                          </button>
                        )}

                        {user.active_role === 'SEKRETARIS_PPM' && (
                          <button
                            type="button"
                            onClick={() => setSelectedAssignProposal(prop)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Assign Reviewer</span>
                          </button>
                        )}

                        {user.active_role === 'KA_PPM' && (
                          <>
                            {!prop.no_registrasi && (
                              <button
                                type="button"
                                onClick={() => handleRegisterProposal(prop)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-[#0B1F4B] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5 text-[#1D5FD6]" />
                                <span>Terbitkan No. Reg</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedAssignProposal(prop)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-[#0B1F4B] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5 text-[#1D5FD6]" />
                              <span>Assign Reviewer</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedKapusApproveProposal(prop)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Persetujuan Kapus</span>
                            </button>
                          </>
                        )}

                        {user.active_role === 'REVIEWER' && (
                          <button
                            type="button"
                            onClick={() => setSelectedReviewProposal(prop)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Input Review &amp; Skor</span>
                          </button>
                        )}

                        {user.active_role === 'DIREKTUR' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedApproveProposal(prop)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve Funding</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedBypassProposal(prop)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <span>Bypass</span>
                            </button>
                          </>
                        )}

                        {user.active_role === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => setSelectedBypassProposal(prop)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0B1F4B] hover:bg-[#132E6B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Kelola Status</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (4 COLS): SECONDARY REFERENCE PANEL */}
        <aside aria-label="Panel Referensi Skema dan Linimasa" className="lg:col-span-4 space-y-6">
          {/* WIDGET 1: RINGKASAN SKEMA & KUOTA PKM 2026 */}
          <section
            id="skema-widget"
            aria-labelledby="skema-widget-heading"
            className="scroll-mt-24 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2
                  id="skema-widget-heading"
                  className="text-sm font-bold text-[#0B1F4B] tracking-[-0.02em]"
                >
                  Ringkasan Skema &amp; Kuota PKM 2026
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Keterisian kuota seleksi internal Poltek SSN
                </p>
              </div>

              <button
                type="button"
                onClick={openGuidanceModal}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D5FD6] hover:text-[#0B1F4B] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] rounded"
              >
                <span>Lihat Detail</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3 pt-1">
              {PKM_SCHEMES.map((scheme) => {
                const pct = Math.round((scheme.registeredTeams / scheme.maxTeams) * 100);
                const isNearFull = pct > 80;
                const isSelected = schemeFilter === scheme.code;

                return (
                  <button
                    key={scheme.code}
                    type="button"
                    onClick={() =>
                      setSchemeFilter((prev) => (prev === scheme.code ? null : scheme.code))
                    }
                    className={`w-full text-left p-3 rounded-lg border transition-all cursor-pointer block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
                      isSelected
                        ? 'bg-[#EFF6FF]/60 border-[#1D5FD6]'
                        : 'bg-[#F4F7FB]/55 border-[#E2E8F0] hover:border-[#CBD5E1] hover:bg-[#F4F7FB]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-white text-[#0B1F4B] border border-[#E2E8F0] shrink-0">
                          {scheme.code}
                        </span>
                        <span className="text-xs font-bold text-[#0B1F4B] truncate">
                          {scheme.title}
                        </span>
                      </div>

                      <span
                        className={`font-mono text-[11px] font-semibold shrink-0 ${
                          isNearFull ? 'text-[#B45309]' : 'text-slate-600'
                        }`}
                      >
                        {scheme.registeredTeams}/{scheme.maxTeams} Tim
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isNearFull ? 'bg-[#C8962E]' : 'bg-[#1D5FD6]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="truncate">{scheme.focus}</span>
                      <span className="font-mono text-[10px] font-medium shrink-0">{pct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* WIDGET 2: LINIMASA TERDEKAT (3 MILESTONES WITH GOLD ACTIVE DOT) */}
          <section
            id="linimasa-widget"
            aria-labelledby="linimasa-widget-heading"
            className="scroll-mt-24 bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2
                  id="linimasa-widget-heading"
                  className="text-sm font-bold text-[#0B1F4B] tracking-[-0.02em]"
                >
                  Linimasa Terdekat
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Agenda utama pelaksanaan PKM 2026
                </p>
              </div>
              <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] border border-[#C8962E]/40">
                2026
              </span>
            </div>

            <ol className="relative ml-2.5 border-l border-[#E2E8F0] space-y-5 pt-1">
              {nearestMilestones.map((phase) => {
                const isActive = phase.status === 'Berlangsung';
                const isDone = phase.status === 'Selesai';

                return (
                  <li key={phase.step} className="pl-5 relative">
                    {/* Timeline Node Dot (Gold highlight on active phase) */}
                    <span
                      aria-hidden="true"
                      className={`absolute -left-[6px] top-1 w-3 h-3 rounded-full border-2 border-white ${
                        isActive
                          ? 'bg-[#C8962E] ring-4 ring-[#C8962E]/20'
                          : isDone
                          ? 'bg-[#0F766E]'
                          : 'bg-slate-300'
                      }`}
                    />

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#1D5FD6]">
                        {phase.period}
                      </span>
                      {isActive && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] border border-[#C8962E]/40">
                          Aktif
                        </span>
                      )}
                    </div>

                    <h3 className="text-xs font-bold text-[#0B1F4B] mt-1 leading-snug">
                      {phase.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                      {phase.description}
                    </p>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>

      {/* =====================================================================
          ROLE WORKFLOW MODALS (ALL EXISTING FUNCTIONALITY & SECURITY PRESERVED)
         ===================================================================== */}
      <ProposalModal
        isOpen={isProposalModalOpen}
        onClose={() => setIsProposalModalOpen(false)}
        onSuccess={() => {
          showToast('Usulan proposal baru berhasil diajukan.');
          fetchProposals();
        }}
      />

      <ValidateCplModal
        isOpen={selectedCplProposal !== null}
        proposal={selectedCplProposal}
        onClose={() => setSelectedCplProposal(null)}
        onSuccess={() => {
          showToast('Validasi CPL berhasil disahkan dan diteruskan ke Pusat PPM.');
          fetchProposals();
        }}
      />

      <RevisionModal
        isOpen={selectedRevisionProposal !== null}
        proposal={selectedRevisionProposal}
        onClose={() => setSelectedRevisionProposal(null)}
        onSuccess={() => {
          showToast('Berkas revisi berhasil diunggah.');
          fetchProposals();
        }}
      />

      <AssignReviewersModal
        isOpen={selectedAssignProposal !== null}
        proposal={selectedAssignProposal}
        onClose={() => setSelectedAssignProposal(null)}
        onSuccess={() => {
          showToast('Dewan penelaah berhasil ditugaskan.');
          fetchProposals();
        }}
      />

      <ReviewModal
        isOpen={selectedReviewProposal !== null}
        proposal={selectedReviewProposal}
        onClose={() => setSelectedReviewProposal(null)}
        onSuccess={() => {
          showToast('Penilaian substansi berhasil disimpan.');
          fetchProposals();
        }}
      />

      <ApproveFundingModal
        isOpen={selectedApproveProposal !== null}
        proposal={selectedApproveProposal}
        onClose={() => setSelectedApproveProposal(null)}
        onSuccess={() => {
          showToast('Penetapan pendanaan berhasil disahkan.');
          fetchProposals();
        }}
      />

      <KapusApproveModal
        isOpen={selectedKapusApproveProposal !== null}
        proposal={selectedKapusApproveProposal}
        onClose={() => setSelectedKapusApproveProposal(null)}
        onSuccess={(msg) => {
          showToast(msg);
          fetchProposals();
        }}
      />

      <BypassModal
        isOpen={selectedBypassProposal !== null}
        proposal={selectedBypassProposal}
        onClose={() => setSelectedBypassProposal(null)}
        onSuccess={() => {
          showToast('Status / penugasan usulan berhasil diperbarui.');
          fetchProposals();
        }}
      />

      <BypassModal
        isOpen={isCreateBypassOpen}
        proposal={null}
        onClose={() => setIsCreateBypassOpen(false)}
        onSuccess={() => {
          showToast('Penugasan strategis baru berhasil diterbitkan.');
          fetchProposals();
        }}
      />
    </div>
  );
}
