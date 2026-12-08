'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  useDashboardWorkspace,
  type WorkspaceNotificationItem,
} from '@/context/DashboardWorkspaceContext';
import { isSafeUrl } from '@/lib/security/sanitization';
import { KEGIATAN_SCHEMES, TIMELINE_PHASES } from '@/constants/schemes';
import { sanitizeSearchInput } from '@/lib/utils/formatters';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';
import {
  SOP_SIX_PHASE_LABELS,
  formatSlaCountdown,
  getAdminDocLabel,
  getJenisKegiatanLabel,
  getPhaseStepIndex,
  getProposalStatusMeta,
  type SopProposalItem,
} from '@/types/proposal';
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
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';

type FilterTab = 'ALL' | 'MENUNGGU' | 'REVISI' | 'LOLOS' | 'DRAFT';

interface RoleHeaderConfig {
  heading: string;
  subtitle: string;
  ctaLabel: string;
  deadlineLabel: string;
  deadlineTime: string;
  deadlineNote: string;
}

function getRoleHeaderConfig(role: string): RoleHeaderConfig {
  switch (role) {
    case 'PEMOHON':
      return {
        heading: 'Ruang Kerja Pemohon Penelitian & PkM',
        subtitle:
          'Ajukan proposal dengan izin prinsip atasan, pantau progres 6 fase SOP, tindak lanjuti revisi, dan serahkan laporan akhir.',
        ctaLabel: '+ Ajukan Proposal',
        deadlineLabel: 'SLA Utama Pemohon (SOP 28/PS/09/2026):',
        deadlineTime: 'Revisi 3 Hari • Pelaksanaan 180 Hari • Laporan 2 Hari',
        deadlineNote:
          'Penelitian menghasilkan Surat Perintah; Pengabdian Masyarakat menghasilkan Keputusan Direktur (Kepdir).',
      };
    case 'KAPRODI':
      return {
        heading: 'Validasi Kesesuaian Tema RIP / RIPKM Kaprodi',
        subtitle:
          'Periksa keselarasan tema proposal dosen di program studi Anda terhadap RIP dan RIPKM sebelum masuk ke Pusat PPM.',
        ctaLabel: 'Fokus Antrean Validasi',
        deadlineLabel: 'Cakupan Wewenang:',
        deadlineTime: 'Khusus Proposal Program Studi Sendiri',
        deadlineNote:
          'Proposal yang disetujui & di-TTE otomatis diteruskan ke Staf Data PPM untuk pemeriksaan kelengkapan berkas.',
      };
    case 'STAF_DATA_PPM':
      return {
        heading: 'Verifikasi Kelengkapan, Penomoran, & Pengarsipan PPM',
        subtitle:
          'Kelola dua antrean terpisah: verifikasi kelengkapan berkas proposal (SLA 30 menit) dan pengarsipan laporan akhir (SLA 15 menit).',
        ctaLabel: 'Buka Antrean Kelengkapan',
        deadlineLabel: 'Standar Layanan Staf Data PPM:',
        deadlineTime: 'Cek Kelengkapan 30 Menit • Pengarsipan Laporan 15 Menit',
        deadlineNote:
          'Seluruh proposal lengkap diterbitkan nomor proposalnya dan diteruskan ke Sekretaris PPM untuk pengecekan POK.',
      };
    case 'SEKRETARIS_PPM':
      return {
        heading: 'Pemeriksaan POK PPM & Koordinasi Hasil Reviu',
        subtitle:
          'Periksa ketersediaan anggaran terhadap POK PPM serta koordinasikan hasil penilaian dari 3 Pereviu Internal.',
        ctaLabel: 'Tinjau Antrean POK',
        deadlineLabel: 'Kendali Mutu & Anggaran:',
        deadlineTime: 'Validasi POK -> 3 Pereviu -> Nota Dinas Pengantar',
        deadlineNote:
          'Proposal tanpa ketersediaan POK diinformasikan langsung ke Pemohon; hasil reviu dikoordinasikan ke revisi atau Nota Dinas.',
      };
    case 'KAPUS_PPM':
      return {
        heading: 'Persetujuan, Penunjukan 3 Pereviu, & TTE Kepala Pusat PPM',
        subtitle:
          'Setujui proposal ke tahap reviu, tunjuk tepat 3 Pereviu Internal bebas CoI, periksa & TTE Nota Dinas Pengantar, dan pantau kinerja PPM.',
        ctaLabel: 'Tinjau Antrean Persetujuan',
        deadlineLabel: 'Target Penilaian & Otorisasi:',
        deadlineTime: 'Wajib Tepat 3 Pereviu Aktif (Anti-CoI) • Reviu 10 Hari',
        deadlineNote:
          'Sistem menonaktifkan otomatis kandidat pereviu yang berkonflik kepentingan atau berstatus Tugas Belajar/Nonaktif.',
      };
    case 'ADMIN_UMUM_PPM':
      return {
        heading: 'Administrasi Nota Dinas & Draf Sprin / Kepdir',
        subtitle:
          'Susun draf Nota Dinas Pengantar (SLA 180 menit), sampaikan ke Direktur setelah di-TTE Kapus, dan susun draf Surat Perintah atau Kepdir.',
        ctaLabel: 'Tinjau Antrean Surat',
        deadlineLabel: 'Standar Layanan Persuratan:',
        deadlineTime: 'Draf Nota Dinas Pengantar 180 Menit',
        deadlineNote:
          'Jenis dokumen otomatis mengikuti kegiatan: Surat Perintah (Penelitian) dan Keputusan Direktur (PkM).',
      };
    case 'REVIEWER':
      return {
        heading: 'Ruang Kerja Penilaian Pereviu Internal',
        subtitle:
          'Ruang kerja terisolasi (Blind Review) khusus proposal yang ditugaskan kepada Anda untuk penilaian atau verifikasi revisi.',
        ctaLabel: 'Lihat Tugas Penilaian',
        deadlineLabel: 'Batas Waktu Penelaahan SOP:',
        deadlineTime: 'Form Penilaian 10 Hari • Cek Revisi 1 Hari',
        deadlineNote:
          'Identitas pemohon serta nilai dari dua pereviu internal lainnya dirahasiakan selama proses reviu.',
      };
    case 'DIREKTUR':
      return {
        heading: 'Disposisi Pimpinan & Pengesahan Sprin / Kepdir Direktur',
        subtitle:
          'Berikan disposisi atas proposal ber-Nota Dinas TTE Kapus PPM (SLA 1 hari), sahkan Surat Perintah/Kepdir, dan pantau laporan akhir terarsip.',
        ctaLabel: 'Tinjau Antrean Disposisi',
        deadlineLabel: 'Standar Layanan Pimpinan:',
        deadlineTime: 'Disposisi Proposal 1 Hari • Pengesahan Sprin/Kepdir',
        deadlineNote:
          'Hanya proposal dengan Nota Dinas bertanda tangan elektronik Kapus PPM atau laporan akhir terarsip yang ditampilkan.',
      };
    default:
      return {
        heading: 'Ruang Kerja SIM-PPM Poltek SSN',
        subtitle: 'Pengelolaan Penelitian dan Pengabdian kepada Masyarakat SOP 28/PS/09/2026.',
        ctaLabel: 'Muat Antrean',
        deadlineLabel: 'Status Sistem:',
        deadlineTime: 'SOP 28/PS/09/2026 Aktif',
        deadlineNote: '',
      };
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  return <DashboardContent key={`${user.id}:${user.activeRole}`} />;
}

function DashboardContent() {
  const { user } = useAuth();
  const {
    proposals,
    setProposals,
    setUrgentBadgeCount,
    setNotifications,
    openGuidanceModal,
    setActiveSection,
  } = useDashboardWorkspace();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [stafTab, setStafTab] = useState<'KELENGKAPAN' | 'LAPORAN' | 'SEMUA'>('KELENGKAPAN');
  const [direkturTab, setDirekturTab] = useState<'DISPOSISI_PENGESAHAN' | 'ARSIP_LAPORAN' | 'SEMUA'>('DISPOSISI_PENGESAHAN');
  const [jenisFilter, setJenisFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusStripDismissed, setStatusStripDismissed] = useState(false);
  const [expandedDetailId, setExpandedDetailId] = useState<string | null>(null);
  const [monitoringRefreshTick, setMonitoringRefreshTick] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // State modal SOP 28/PS/09/2026
  const [isProposalModalOpen, setIsProposalModalOpen] = useState(false);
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
      if (res.ok && data.success) {
        applyLoadedProposals(data.data || []);
      }
    } catch {
      // Abaikan gangguan sementara
    } finally {
      setIsLoading(false);
    }
  }, [user, applyLoadedProposals]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    async function loadInitialProposals() {
      try {
        const res = await fetch(apiUrl('/api/proposals'), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        const data = await res.json();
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
  }, [user, applyLoadedProposals]);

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

      if (jenisFilter && p.jenisKegiatan !== jenisFilter) return false;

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
  const headerConfig = getRoleHeaderConfig(activeRole);

  const handlePrimaryCta = () => {
    if (activeRole === 'PEMOHON') {
      setIsProposalModalOpen(true);
      return;
    }
    if (activeRole === 'STAF_DATA_PPM') {
      setStafTab('KELENGKAPAN');
    }
    setActiveSection('usulan');
    document.getElementById('usulan-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const renderRoleActionButton = (prop: SopProposalItem) => {
    if (activeRole === 'PEMOHON' && prop.pemohon?.id === user.id) {
      if (prop.status === 'DRAFT') {
        return (
          <button
            type="button"
            onClick={() => handleSubmitDraftProposal(prop)}
            className="px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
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
          className="px-3 py-1.5 rounded-lg bg-[#1D5FD6] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#1D5FD6] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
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
            className="px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#1D5FD6] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#1D5FD6] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold cursor-pointer"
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
            className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-semibold cursor-pointer"
          >
            Sahkan {getAdminDocLabel(prop.jenisKegiatan)}
          </button>
        );
      }
    }

    return null;
  };

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#0B1F4B] text-white px-4 py-3 rounded-xl shadow-xl border border-[#C8962E]/40 text-xs flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-[#C8962E] shrink-0 mt-0.5" />
          <span className="leading-relaxed flex-1">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Header Ruang Kerja Berdasarkan activeRole */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold text-[#1D5FD6] uppercase tracking-wider">
            <span>{user.prodi || 'Pusat PPM'}</span>
            <span>•</span>
            <span>PERAN AKTIF: {activeRole}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F4B] tracking-[-0.02em]">
            {headerConfig.heading}
          </h1>
          <p className="text-xs sm:text-[13px] text-slate-600 max-w-2xl">
            {headerConfig.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={handlePrimaryCta}
          className="px-4 py-2.5 rounded-xl bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 self-start sm:self-auto shadow-sm"
        >
          {activeRole === 'PEMOHON' && <Plus className="w-4 h-4" />}
          <span>{headerConfig.ctaLabel}</span>
        </button>
      </section>

      {/* 2. Info SLA & Ketentuan Peran */}
      {!statusStripDismissed && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-xs shadow-[0_1px_2px_rgba(11,31,75,0.04)]">
          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-[#C8962E] shrink-0 mt-0.5" />
            <div>
              <p className="text-[#0B1F4B] font-semibold">
                {headerConfig.deadlineLabel}{' '}
                <span className="font-mono text-[#1D5FD6]">{headerConfig.deadlineTime}</span>
              </p>
              {headerConfig.deadlineNote && (
                <p className="text-[11px] text-slate-500 mt-0.5">{headerConfig.deadlineNote}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusStripDismissed(true)}
            aria-label="Tutup informasi SLA"
            className="text-slate-400 hover:text-[#0B1F4B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3. Kartu Ringkasan KPI */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: isReviewer ? 'Tugas Reviu Saya' : 'Total Proposal',
            value: bucketCounts.total,
            tab: 'ALL' as FilterTab,
            Icon: FolderOpen,
            accent: 'text-[#0B1F4B]',
          },
          {
            label: 'Menunggu Proses',
            value: bucketCounts.menunggu,
            tab: 'MENUNGGU' as FilterTab,
            Icon: Clock,
            accent: 'text-[#B45309]',
          },
          {
            label: 'Revisi / Dikembalikan',
            value: bucketCounts.revisi,
            tab: 'REVISI' as FilterTab,
            Icon: AlertTriangle,
            accent: 'text-[#BE123C]',
          },
          {
            label: 'Pelaksanaan & Arsip',
            value: bucketCounts.lolos,
            tab: 'LOLOS' as FilterTab,
            Icon: FileCheck2,
            accent: 'text-[#0F766E]',
          },
        ].map(({ label, value, tab, Icon, accent }) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`text-left bg-white rounded-xl border p-4 transition-all cursor-pointer ${
              activeTab === tab
                ? 'border-[#1D5FD6] ring-2 ring-[#1D5FD6]/15'
                : 'border-[#E2E8F0] hover:border-[#0B1F4B]/30'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span className="font-medium">{label}</span>
              <Icon className={`w-4 h-4 ${accent}`} />
            </div>
            <p className={`font-mono text-2xl font-bold ${accent}`}>{value}</p>
          </button>
        ))}
      </section>

      {/* 4. Panel Monitoring & Manajemen Peran (Dilarang untuk REVIEWER) */}
      {showMonitoringAndAdmin && (
        <div className="space-y-6">
          <KapusMonitoringPanel refreshTrigger={monitoringRefreshTick} />
          <UserManagementPanel onNotify={showToast} />
        </div>
      )}

      {/* 5. Antrean Pekerjaan Utama Berbasis Peran */}
      <section
        id="usulan-section"
        className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-5 scroll-mt-20"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#0B1F4B]">
              {activeRole === 'STAF_DATA_PPM'
                ? 'Antrean Kerja Staf Data PPM'
                : activeRole === 'DIREKTUR'
                ? 'Antrean Disposisi, Pengesahan, & Laporan Akhir'
                : activeRole === 'REVIEWER'
                ? 'Daftar Proposal Penelaahan Tertugas'
                : 'Daftar Proposal & Status SOP 28/PS/09/2026'}
            </h2>

            {/* Sub-tab khusus STAF_DATA_PPM (2 Tab Kerja Terpisah + Semua) */}
            {activeRole === 'STAF_DATA_PPM' && (
              <div className="inline-flex flex-wrap gap-1.5 pt-1 text-xs">
                {[
                  ['KELENGKAPAN', '1. Kelengkapan & Penomoran (30 Menit)'],
                  ['LAPORAN', '2. Terima & Arsip Laporan Akhir (15 Menit)'],
                  ['SEMUA', 'Semua Antrean Pasca-Kaprodi'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStafTab(key as typeof stafTab)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      stafTab === key
                        ? 'bg-[#0B1F4B] text-white border-[#0B1F4B]'
                        : 'bg-[#F4F7FB] text-slate-700 border-[#E2E8F0]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Sub-tab khusus DIREKTUR */}
            {activeRole === 'DIREKTUR' && (
              <div className="inline-flex flex-wrap gap-1.5 pt-1 text-xs">
                {[
                  ['DISPOSISI_PENGESAHAN', 'Antrean Disposisi & Pengesahan'],
                  ['ARSIP_LAPORAN', 'Laporan Akhir Terarsip & Nota Dinas'],
                  ['SEMUA', 'Semua dalam Wewenang Direktur'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDirekturTab(key as typeof direkturTab)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      direkturTab === key
                        ? 'bg-[#0B1F4B] text-white border-[#0B1F4B]'
                        : 'bg-[#F4F7FB] text-slate-700 border-[#E2E8F0]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor atau judul..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E2E8F0] bg-[#F4F7FB] focus:bg-white outline-none w-52"
              />
            </div>

            {jenisFilter && (
              <button
                type="button"
                onClick={() => setJenisFilter(null)}
                className="px-2.5 py-1.5 rounded-lg bg-[#EFF6FF] text-[#1D5FD6] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>{getJenisKegiatanLabel(jenisFilter)} ×</span>
              </button>
            )}
          </div>
        </div>

        {/* Daftar Proposal */}
        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Memuat antrean pekerjaan sesuai peran {activeRole}...
          </div>
        ) : filteredProposals.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <p className="text-sm font-semibold text-[#0B1F4B]">
              Tidak ada proposal pada antrean ini
            </p>
            <p className="text-xs text-slate-500">
              Coba ubah filter tab atau tunggu pengajuan masuk sesuai alur SOP 28/PS/09/2026.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredProposals.map((prop) => {
              const statusMeta = getProposalStatusMeta(prop.status);
              const phaseIdx = getPhaseStepIndex(prop.fase);
              const isExpanded = expandedDetailId === prop.id;
              const slaBadge =
                (activeRole === 'PEMOHON' &&
                  (formatSlaCountdown(prop.slaRevisiBatasAt, 'SLA Revisi 3 Hari') ||
                    formatSlaCountdown(prop.slaPelaksanaanBatasAt, 'Pelaksanaan 180 Hari') ||
                    formatSlaCountdown(prop.slaLaporanBatasAt, 'SLA Laporan 2 Hari'))) ||
                (activeRole === 'REVIEWER' &&
                  (prop.status === 'MENUNGGU_VERIFIKASI_REVISI'
                    ? formatSlaCountdown(prop.slaCekRevisiBatasAt, 'SLA Cek Revisi 1 Hari')
                    : formatSlaCountdown(prop.slaReviuBatasAt, 'SLA Reviu 10 Hari'))) ||
                null;

              return (
                <article
                  key={prop.id}
                  className="rounded-xl border border-[#E2E8F0] hover:border-[#1D5FD6]/40 bg-[#F4F7FB]/35 p-4 sm:p-5 space-y-3.5 transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-bold text-[#1D5FD6] bg-[#EFF6FF] border border-[#DBEAFE] px-2 py-0.5 rounded">
                          {prop.nomorProposal || 'Belum Bernomor'}
                        </span>
                        <span className="font-semibold text-[#0B1F4B] bg-white border border-[#E2E8F0] px-2 py-0.5 rounded">
                          {getJenisKegiatanLabel(prop.jenisKegiatan)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border font-semibold ${statusMeta.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`} />
                          <span>{statusMeta.label}</span>
                        </span>
                        {slaBadge && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309] font-mono font-semibold">
                            <Clock className="w-3 h-3" />
                            <span>{slaBadge}</span>
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-bold text-[#0B1F4B] leading-snug">
                        {prop.judul}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                        <span>
                          Pemohon:{' '}
                          <strong className="text-[#0B1F4B]">
                            {isReviewer ? '[PENELAAHAN ANONIM]' : prop.pemohon?.namaLengkap || '-'}
                          </strong>
                        </span>
                        <span>Prodi: {prop.prodi}</span>
                        {!isReviewer && prop.nomorNotaDinas && (
                          <span className="font-mono">Nota Dinas: {prop.nomorNotaDinas}</span>
                        )}
                        {!isReviewer && prop.nomorDokumenAdministrasi && (
                          <span className="font-mono text-[#0F766E] font-semibold">
                            {getAdminDocLabel(prop.jenisKegiatan)}: {prop.nomorDokumenAdministrasi}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenDocument(prop.id, 'proposal')}
                        className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-xs font-semibold text-[#0B1F4B] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#1D5FD6]" />
                        <span>{isReviewer ? 'PDF Anonim' : 'PDF Proposal'}</span>
                      </button>

                      {!isReviewer && prop.laporanAkhirUrl && (
                        <button
                          type="button"
                          onClick={() => handleOpenDocument(prop.id, 'report')}
                          className="px-3 py-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-xs font-semibold text-[#0F766E] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>PDF Laporan</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDetailId(isExpanded ? null : prop.id)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-xs font-semibold text-slate-600 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isExpanded ? 'Tutup Detail' : 'Detail'}</span>
                      </button>

                      {renderRoleActionButton(prop)}
                    </div>
                  </div>

                  {/* Tracker Progres 6 Fase SOP (khusus Pemohon & Peran Manajemen non-Reviewer) */}
                  {!isReviewer && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 pt-1">
                      {SOP_SIX_PHASE_LABELS.map((label, idx) => {
                        const completed = idx < phaseIdx || prop.status === 'DIARSIPKAN';
                        const current = idx === phaseIdx && prop.status !== 'DIARSIPKAN';
                        return (
                          <div
                            key={label}
                            className={`px-2 py-1 rounded text-[10px] font-medium truncate border ${
                              completed
                                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#0F766E]'
                                : current
                                ? 'bg-[#EFF6FF] border-[#1D5FD6] text-[#0B1F4B] font-bold'
                                : 'bg-white border-[#E2E8F0] text-slate-400'
                            }`}
                            title={label}
                          >
                            {label}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Panel Detail & Catatan Revisi / Hasil Reviu */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-white border border-[#E2E8F0] space-y-1.5">
                        <p className="font-bold text-[#0B1F4B]">
                          Catatan Tahapan &amp; Administrasi SOP
                        </p>
                        <p className="text-slate-600">
                          <strong>Izin Prinsip:</strong>{' '}
                          {prop.izinPrinsipAtasan ? 'Dikonfirmasi' : 'Belum'}{' '}
                          {prop.izinPrinsipNomor ? `(${prop.izinPrinsipNomor})` : ''}
                        </p>
                        {!isReviewer && prop.catatanKaprodi && (
                          <p className="text-slate-600">
                            <strong>Kaprodi (RIP/RIPKM):</strong> {prop.catatanKaprodi}
                          </p>
                        )}
                        {!isReviewer && prop.catatanKelengkapan && (
                          <p className="text-slate-600">
                            <strong>Staf Data PPM:</strong> {prop.catatanKelengkapan}
                          </p>
                        )}
                        {!isReviewer && prop.catatanAnggaranPok && (
                          <p className="text-slate-600">
                            <strong>Sekretaris PPM (POK):</strong> {prop.catatanAnggaranPok}
                          </p>
                        )}
                        {!isReviewer && prop.disposisiDirekturCatatan && (
                          <p className="text-slate-600">
                            <strong>Disposisi Direktur:</strong> {prop.disposisiDirekturCatatan}
                          </p>
                        )}
                      </div>

                      <div className="p-3 rounded-lg bg-white border border-[#E2E8F0] space-y-1.5">
                        <p className="font-bold text-[#0B1F4B]">
                          {isReviewer ? 'Penilaian Saya' : 'Status 3 Pereviu Internal'}
                        </p>
                        {(!prop.reviews || prop.reviews.length === 0) ? (
                          <p className="text-slate-500">
                            Belum ada data evaluasi pereviu yang terbuka pada tahap ini.
                          </p>
                        ) : (
                          prop.reviews.map((r) => (
                            <div
                              key={r.reviewerSlot}
                              className="p-2 rounded bg-[#F4F7FB] border border-[#E2E8F0] space-y-0.5"
                            >
                              <div className="flex items-center justify-between font-mono text-[11px]">
                                <span className="font-semibold text-[#0B1F4B]">
                                  Pereviu #{r.reviewerSlot}
                                  {r.reviewer?.namaLengkap ? ` (${r.reviewer.namaLengkap})` : ''}
                                </span>
                                <span>
                                  {r.isLocked ? `Skor ${r.skorTotal ?? '-'}` : 'Draft'}
                                </span>
                              </div>
                              {r.catatanPenilaian && (
                                <p className="text-slate-600 text-[11px]">{r.catatanPenilaian}</p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. Referensi Jenis Kegiatan & Alur 6 Fase SOP (Disembunyikan di workspace terisolasi REVIEWER jika tidak perlu, atau tetap bersih) */}
      {!isReviewer && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div
            id="skema-widget"
            className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4 scroll-mt-20"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B1F4B]">
                Jenis Kegiatan SOP 28/PS/09/2026
              </h2>
              <button
                type="button"
                onClick={openGuidanceModal}
                className="text-xs font-semibold text-[#1D5FD6] hover:underline cursor-pointer"
              >
                Buka Pedoman PDF
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {KEGIATAN_SCHEMES.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() =>
                    setJenisFilter((prev) => (prev === item.code ? null : item.code))
                  }
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    jenisFilter === item.code
                      ? 'border-[#1D5FD6] bg-[#EFF6FF]/60'
                      : 'border-[#E2E8F0] bg-[#F4F7FB]/50 hover:border-[#0B1F4B]/30'
                  }`}
                >
                  <p className="font-mono text-[10px] font-bold text-[#1D5FD6] uppercase">
                    {item.adminDocLabel}
                  </p>
                  <h3 className="text-xs font-bold text-[#0B1F4B] mt-1">{item.title}</h3>
                  <p className="text-[11px] text-slate-600 mt-1">{item.focus}</p>
                </button>
              ))}
            </div>
          </div>

          <div
            id="linimasa-widget"
            className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3 scroll-mt-20"
          >
            <h2 className="text-sm font-bold text-[#0B1F4B]">
              6 Fase &amp; SLA SOP 28/PS/09/2026
            </h2>
            <div className="space-y-2.5">
              {TIMELINE_PHASES.map((phase) => (
                <div
                  key={phase.step}
                  className="p-3 rounded-lg border border-[#E2E8F0] bg-[#F4F7FB]/50 text-xs flex items-start gap-3"
                >
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#0B1F4B] text-white shrink-0">
                    {phase.step}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0B1F4B]">{phase.title}</span>
                      <span className="font-mono text-[10px] font-semibold text-[#B45309] bg-[#FFFBEB] px-1.5 py-0.5 rounded">
                        {phase.sla}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{phase.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Modal-Modal Aksi SOP 28/PS/09/2026 */}
      <ProposalModal
        isOpen={isProposalModalOpen}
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
        key={`${assignProposal?.id || 'none'}-${Boolean(assignProposal)}`}
        isOpen={Boolean(assignProposal)}
        proposal={assignProposal}
        onClose={() => setAssignProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <ReviewModal
        key={`${reviewProposal?.id || 'none'}-${Boolean(reviewProposal)}`}
        isOpen={Boolean(reviewProposal)}
        proposal={reviewProposal}
        onClose={() => setReviewProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <NotaDinasModal
        isOpen={Boolean(notaDinasProposal)}
        proposal={notaDinasProposal}
        activeRole={activeRole}
        onClose={() => setNotaDinasProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <DisposisiDirekturModal
        isOpen={Boolean(disposisiProposal)}
        proposal={disposisiProposal}
        onClose={() => setDisposisiProposal(null)}
        onSuccess={handleActionSuccess}
      />

      <DokumenAdminModal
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
