'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import {
  DashboardWorkspaceProvider,
  useDashboardWorkspace,
  type DashboardSectionId,
} from '@/context/DashboardWorkspaceContext';
import RoleSwitcher from '@/components/layout/RoleSwitcher';
import GuidanceModal from '@/components/dashboard/modals/GuidanceModal';
import ChangePasswordModal from '@/components/dashboard/modals/ChangePasswordModal';
import { formatRoleLabel } from '@/lib/utils/formatters';
import { withBasePath } from '@/lib/utils/basePath';
import {
  BarChart3,
  Bell,
  BookOpen,
  Download,
  FileStack,
  KeyRound,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  X,
} from 'lucide-react';

function getWorkspaceTitle(role: string): string {
  switch (role) {
    case 'PEMOHON':
      return 'Ruang Kerja Pemohon';
    case 'KAPRODI':
      return 'Validasi Kaprodi';
    case 'STAF_DATA_PPM':
      return 'Verifikasi & Arsip PPM';
    case 'SEKRETARIS_PPM':
      return 'Sekretaris PPM';
    case 'KAPUS_PPM':
      return 'Kepala Pusat PPM';
    case 'ADMIN_UMUM_PPM':
      return 'Administrasi Umum PPM';
    case 'REVIEWER':
      return 'Penilaian Pereviu Internal';
    case 'DIREKTUR':
      return 'Panel Direktur';
    default:
      return 'SIM-PKM PPM';
  }
}

function getProposalNavLabel(role: string): string {
  switch (role) {
    case 'PEMOHON':
      return 'Proposal Saya';
    case 'KAPRODI':
      return 'Validasi Prodi';
    case 'STAF_DATA_PPM':
      return 'Antrean Berkas & Arsip';
    case 'SEKRETARIS_PPM':
      return 'POK & Hasil Reviu';
    case 'KAPUS_PPM':
      return 'Daftar Proposal';
    case 'ADMIN_UMUM_PPM':
      return 'Persuratan & Sprin';
    case 'REVIEWER':
      return 'Tugas Penilaian';
    case 'DIREKTUR':
      return 'Disposisi & Pengesahan';
    default:
      return 'Daftar Proposal';
  }
}

function getUserInitials(fullName: string): string {
  const cleaned = fullName
    .replace(/(^|\s)(Dr\.|Ir\.|Prof\.|Marsekal|Pertama|TNI)(?=\s|$)/gi, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, isLoading, switchRole, logout, refreshUser } = useAuth();
  const {
    activeSection,
    setActiveSection,
    urgentBadgeCount,
    notifications,
    clearWorkspaceCache,
    isGuidanceOpen,
    openGuidanceModal,
    closeGuidanceModal,
  } = useDashboardWorkspace();

  const [isSwitching, setIsSwitching] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifSeenCount, setNotifSeenCount] = useState(0);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [notifOpen]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-[#F6F3EB] flex flex-col items-center justify-center text-[#161615] text-xs">
        <div className="w-7 h-7 border-2 border-[#161615] border-t-[#E04F16] rounded-md animate-spin mb-3 bg-white" />
        <p className="font-medium text-[#4A4945]">Memuat ruang kerja...</p>
      </div>
    );
  }

  const handleRoleChange = async (targetRole: string) => {
    if (targetRole === user.activeRole || isSwitching) return;
    setIsSwitching(true);
    setNotifSeenCount(0);
    setActiveSection('beranda');
    clearWorkspaceCache();
    await switchRole(targetRole);
    setIsSwitching(false);
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      clearWorkspaceCache();
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleSelectView = (section: DashboardSectionId) => {
    setMobileMenuOpen(false);
    setActiveSection(section);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const workspaceTitle = getWorkspaceTitle(user.activeRole);
  const proposalNavLabel = getProposalNavLabel(user.activeRole);
  const initials = getUserInitials(user.namaLengkap);
  const displayName = `${user.namaLengkap}${user.gelar ? ', ' + user.gelar : ''}`;
  const isLeadership = user.activeRole === 'KAPUS_PPM' || user.activeRole === 'DIREKTUR';
  const isProposalsActive = activeSection === 'beranda' || activeSection === 'usulan';
  const hasUnreadNotifications =
    notifications.length > 0 && notifications.length !== notifSeenCount;

  const navItems: Array<{
    id: DashboardSectionId;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    active: boolean;
    badge?: number;
  }> = [
    {
      id: 'beranda',
      label: proposalNavLabel,
      Icon: FileStack,
      active: isProposalsActive,
      badge: urgentBadgeCount > 0 ? urgentBadgeCount : undefined,
    },
    ...(isLeadership
      ? [
          {
            id: 'skema' as DashboardSectionId,
            label: 'Monitoring Ringkas',
            Icon: BarChart3,
            active: activeSection === 'skema',
          },
          {
            id: 'profil' as DashboardSectionId,
            label: 'Manajemen Pengguna',
            Icon: Users,
            active: activeSection === 'profil',
          },
        ]
      : []),
  ];

  const renderSidebarInner = (isCollapsedView: boolean) => (
    <div className="flex flex-col justify-between h-full bg-white">
      <div className={`p-4 ${isCollapsedView ? 'px-3' : 'px-4'} space-y-5`}>
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#161615]/15">
          <Link
            href="/dashboard"
            onClick={() => handleSelectView('beranda')}
            className="flex items-center gap-2.5 min-w-0 focus-visible:outline-none"
          >
            <div className="w-9 h-9 rounded-lg bg-white border-2 border-[#161615] p-1 flex items-center justify-center shrink-0">
              <Image
                src={withBasePath('/images/logo-poltekssn.png')}
                alt="Logo Poltek SSN"
                width={36}
                height={36}
                preload
                className="w-full h-full object-contain"
              />
            </div>
            {!isCollapsedView && (
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#161615] leading-none tracking-tight">
                  SIM-PKM
                </p>
                <p className="text-[11px] font-medium text-[#4A4945] mt-1 leading-none truncate">
                  Pusat PPM Poltek SSN
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={isCollapsedView ? 'Perluas menu samping' : 'Ciutkan menu samping'}
            className="hidden lg:inline-flex p-1.5 rounded-md text-[#4A4945] hover:text-[#161615] hover:bg-[#F6F3EB] transition-colors cursor-pointer"
          >
            {isCollapsedView ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Navigasi Utama */}
        <nav aria-label="Menu Utama Dasbor" className="space-y-1">
          {navItems.map(({ id, label, Icon, active, badge }) => (
            <button
              key={id}
              type="button"
              title={isCollapsedView ? label : undefined}
              onClick={() => handleSelectView(id)}
              className={`w-full flex items-center justify-between gap-2.5 rounded-md text-left text-[13px] transition-all cursor-pointer ${
                isCollapsedView ? 'px-2.5 py-2.5 justify-center' : 'px-3 py-2.5'
              } ${
                active
                  ? 'bg-[#F3B72B] text-[#161615] font-bold border-2 border-[#161615] shadow-[2px_2px_0px_#161615]'
                  : 'text-[#4A4945] hover:bg-[#F6F3EB] hover:text-[#161615] font-medium border-2 border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0 text-[#161615]" />
                {!isCollapsedView && <span className="truncate">{label}</span>}
              </span>

              {!isCollapsedView && badge !== undefined && badge > 0 && (
                <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-white border border-[#161615] text-[#161615] shrink-0">
                  {badge}
                </span>
              )}
            </button>
          ))}

          <button
            type="button"
            title={isCollapsedView ? 'Pedoman & Template' : undefined}
            onClick={() => {
              setMobileMenuOpen(false);
              openGuidanceModal();
            }}
            className={`w-full flex items-center gap-2.5 rounded-md text-left text-[13px] font-medium text-[#4A4945] hover:bg-[#F6F3EB] hover:text-[#161615] border-2 border-transparent transition-all cursor-pointer ${
              isCollapsedView ? 'px-2.5 py-2.5 justify-center' : 'px-3 py-2.5'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0 text-[#161615]" />
            {!isCollapsedView && <span className="truncate">Pedoman &amp; Template</span>}
          </button>
        </nav>
      </div>

      {/* Footer Sidebar Minimalis */}
      <div className={`p-4 border-t border-[#161615]/15 ${isCollapsedView ? 'px-2.5' : 'px-4'}`}>
        <a
          href={withBasePath('/docs/panduan-pkm-2026.pdf')}
          download="Pedoman-PPM-Poltek-SSN-2026.pdf"
          title="Unduh Panduan PKM 2026"
          className={`w-full flex items-center gap-2 rounded-md border border-[#161615]/30 bg-[#FAF7F0] hover:bg-[#F3B72B] hover:border-[#161615] text-xs font-semibold text-[#161615] transition-colors ${
            isCollapsedView ? 'p-2 justify-center' : 'px-3 py-2'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          {!isCollapsedView && <span className="truncate">Panduan PKM (PDF)</span>}
        </a>
      </div>
    </div>
  );

  return (
    <div className="w-full min-h-screen flex bg-[#F6F3EB] text-[#161615] font-sans antialiased selection:bg-[#F3B72B] selection:text-[#161615]">
      <aside
        className={`hidden lg:flex shrink-0 bg-white border-r-2 border-[#161615] flex-col sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        {renderSidebarInner(sidebarCollapsed)}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#161615]/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[85vw] bg-white border-r-2 border-[#161615] flex flex-col h-full shadow-[6px_0px_0px_#161615]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu navigasi"
              className="absolute top-3.5 right-3 p-1.5 rounded-md border border-[#161615] bg-white hover:bg-[#FCE4E4] text-[#161615] cursor-pointer z-10"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarInner(false)}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Topbar Ramping */}
        <header className="h-16 bg-white border-b-2 border-[#161615] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 rounded-md border-2 border-[#161615] bg-white hover:bg-[#F6F3EB] text-[#161615] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <h1 className="text-sm sm:text-base font-extrabold text-[#161615] tracking-tight truncate">
              {workspaceTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0" id="nav-auth-container">
            <RoleSwitcher
              roles={user.roles || []}
              activeRole={user.activeRole}
              isSwitching={isSwitching}
              onRoleChange={handleRoleChange}
            />

            {/* Notifikasi */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifikasi pembaruan usulan"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setNotifSeenCount(notifications.length);
                }}
                className="relative w-9 h-9 rounded-md border border-[#161615] bg-white hover:bg-[#FAF7F0] text-[#161615] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {hasUnreadNotifications && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#E04F16]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-white border-2 border-[#161615] shadow-[4px_4px_0px_#161615] overflow-hidden z-40">
                  <div className="px-4 py-2.5 bg-[#FAF7F0] border-b border-[#161615]/20 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#161615]">Pembaruan Tugas</span>
                    <span className="font-mono text-[11px] font-semibold text-[#4A4945]">
                      {notifications.length} item
                    </span>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#4A4945]">
                      Tidak ada tugas mendesak saat ini.
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#161615]/10">
                      {notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            handleSelectView('beranda');
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-[#FAF7F0] transition-colors cursor-pointer block"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-mono text-[10px] font-semibold text-[#4A4945]">
                              {item.code}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border border-[#161615] ${
                                item.tone === 'critical'
                                  ? 'bg-[#FCE4E4] text-[#991B1B]'
                                  : item.tone === 'pending'
                                  ? 'bg-[#FEF3C7] text-[#78350F]'
                                  : 'bg-[#DCEEE2] text-[#14532D]'
                              }`}
                            >
                              {item.message}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#161615] line-clamp-1">
                            {item.title}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profil Mini */}
            <div
              className="hidden sm:inline-flex items-center gap-2 rounded-md bg-[#FAF7F0] border border-[#161615] px-2 py-1"
              title={`${displayName} • NIP ${user.nip} • ${user.prodi || 'Pusat PPM'} (${formatRoleLabel(user.activeRole)})`}
            >
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded bg-[#161615] text-[#F6F3EB] font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0"
              >
                {initials}
              </span>
              <span className="text-xs font-bold text-[#161615] max-w-[140px] truncate pr-1">
                {user.namaLengkap}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsChangePasswordOpen(true)}
              aria-label="Ganti kata sandi akun"
              title="Ganti Kata Sandi"
              className="h-9 px-2.5 rounded-md border border-[#161615] bg-white hover:bg-[#F3B72B] text-[#161615] inline-flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sandi</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-label="Keluar dari akun"
              title="Keluar"
              className="h-9 px-2.5 sm:px-3 rounded-md border border-[#161615] bg-white hover:bg-[#FCE4E4] text-[#161615] inline-flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        <main id="workspace-top" className="flex-1 flex flex-col scroll-mt-16">
          {children}
        </main>
      </div>

      <GuidanceModal isOpen={isGuidanceOpen} onClose={closeGuidanceModal} />
      <ChangePasswordModal
        isOpen={isChangePasswordOpen || Boolean(user.mustChangePassword)}
        forced={Boolean(user.mustChangePassword)}
        onClose={() => setIsChangePasswordOpen(false)}
        onSuccess={() => {
          setIsChangePasswordOpen(false);
          void refreshUser();
        }}
      />
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <DashboardWorkspaceProvider>
        <PortalShell>{children}</PortalShell>
      </DashboardWorkspaceProvider>
    </AuthProvider>
  );
}
