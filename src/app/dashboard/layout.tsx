'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import {
  DashboardWorkspaceProvider,
  useDashboardWorkspace,
  type DashboardSectionId,
} from '@/context/DashboardWorkspaceContext';
import RoleSwitcher from '@/components/layout/RoleSwitcher';
import GuidanceModal from '@/components/dashboard/modals/GuidanceModal';
import {
  Bell,
  BookOpen,
  Calendar,
  ChevronRight,
  Download,
  FileStack,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';

function getWorkspaceBreadcrumbTitle(role: string): string {
  switch (role) {
    case 'PENGUSUL':
      return 'Ruang Kerja Pengusul';
    case 'KAPRODI':
      return 'Ruang Kerja Kaprodi';
    case 'KA_PPM':
      return 'Ruang Kerja Kepala PPM';
    case 'STAF_PPM':
      return 'Ruang Kerja Staf PPM';
    case 'SEKRETARIS_PPM':
      return 'Ruang Kerja Sekretaris PPM';
    case 'REVIEWER':
      return 'Ruang Kerja Reviewer';
    case 'DIREKTUR':
      return 'Ruang Kerja Direktur';
    case 'ADMIN':
    default:
      return 'Ruang Kerja Admin';
  }
}

function getProposalNavLabel(role: string): string {
  switch (role) {
    case 'PENGUSUL':
      return 'Usulan Saya';
    case 'KAPRODI':
      return 'Validasi Usulan';
    case 'STAF_PPM':
      return 'Antrean Berkas';
    case 'REVIEWER':
      return 'Tugas Penilaian';
    default:
      return 'Daftar Usulan';
  }
}

function getUserInitials(fullName: string): string {
  const cleaned = fullName
    .replace(/(^|\s)(Dr\.|Ir\.|Prof\.|Marsekal|Pertama|TNI)(?=\s|$)/gi, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, isLoading, switchRole, logout } = useAuth();
  const {
    activeSection,
    navigateToSection,
    urgentBadgeCount,
    notifications,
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
      <div className="min-h-screen bg-[#F4F7FB] flex flex-col items-center justify-center text-[#0B1F4B] text-xs">
        <div className="w-7 h-7 border-2 border-[#0B1F4B] border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-slate-600 font-medium">Memuat ruang kerja SIM-PKM...</p>
      </div>
    );
  }

  const handleRoleChange = async (targetRole: string) => {
    if (targetRole === user.active_role || isSwitching) return;
    setIsSwitching(true);
    setNotifSeenCount(0);
    await switchRole(targetRole);
    setIsSwitching(false);
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleNavClick = (section: DashboardSectionId, targetId: string) => {
    setMobileMenuOpen(false);
    navigateToSection(section, targetId);
  };

  const breadcrumbWorkspace = getWorkspaceBreadcrumbTitle(user.active_role);
  const proposalNavLabel = getProposalNavLabel(user.active_role);
  const initials = getUserInitials(user.nama_lengkap);
  const displayName = `${user.nama_lengkap}${user.gelar ? ', ' + user.gelar : ''}`;
  const hasUnreadNotifications = notifications.length > 0 && notifications.length !== notifSeenCount;

  const primaryNavItems: Array<{
    id: DashboardSectionId;
    label: string;
    targetId: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'beranda',
      label: 'Beranda Dasbor',
      targetId: 'workspace-top',
      Icon: LayoutDashboard,
    },
    {
      id: 'usulan',
      label: proposalNavLabel,
      targetId: 'usulan-section',
      Icon: FileStack,
      badge: urgentBadgeCount > 0 ? urgentBadgeCount : undefined,
    },
    {
      id: 'jadwal',
      label: 'Jadwal & Linimasa',
      targetId: 'linimasa-widget',
      Icon: Calendar,
    },
  ];

  const renderSidebarInner = (isCollapsedView: boolean) => (
    <div className="flex flex-col justify-between h-full">
      {/* Top Sovereign Prestige Accent Line */}
      <div>
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#1D5FD6]" />

        <div className={`p-5 ${isCollapsedView ? 'px-3' : 'px-5'} space-y-6`}>
          {/* Top Brand Lockup */}
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/dashboard"
              className="flex items-center gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] rounded-lg"
            >
              <div className="w-9 h-9 rounded-lg bg-white border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0 shadow-[0_1px_2px_rgba(11,31,75,0.05)]">
                <img
                  src="/images/logo-poltekssn.png"
                  alt="Logo Politeknik Siber dan Sandi Negara"
                  className="w-full h-full object-contain"
                />
              </div>
              {!isCollapsedView && (
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-[#0B1F4B] leading-none tracking-[-0.02em]">
                    SIM-PKM
                  </p>
                  <p className="text-[10px] font-semibold tracking-[0.18em] text-slate-500 uppercase mt-1 leading-none">
                    POLTEK SSN
                  </p>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={isCollapsedView ? 'Perluas bilah sisi' : 'Ciutkan bilah sisi'}
              title={isCollapsedView ? 'Perluas menu' : 'Ciutkan menu'}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F4B] hover:bg-[#F4F7FB] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
            >
              {isCollapsedView ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Grouped Navigation: UTAMA */}
          <div className="space-y-1.5">
            {!isCollapsedView && (
              <p className="px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Utama
              </p>
            )}
            <nav aria-label="Menu Utama Dasbor" className="space-y-1">
              {primaryNavItems.map(({ id, label, targetId, Icon, badge }) => {
                const isActive = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    title={isCollapsedView ? label : undefined}
                    onClick={() => handleNavClick(id, targetId)}
                    className={`w-full flex items-center justify-between gap-2.5 rounded-lg text-left text-[13px] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
                      isCollapsedView ? 'px-2.5 py-2.5 justify-center' : 'px-3 py-2.5'
                    } ${
                      isActive
                        ? 'bg-[#0B1F4B] text-white font-semibold shadow-[0_2px_6px_rgba(11,31,75,0.16)]'
                        : 'text-slate-600 hover:bg-[#F4F7FB] hover:text-[#0B1F4B] font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#C8962E]' : 'text-slate-400'
                        }`}
                      />
                      {!isCollapsedView && <span className="truncate">{label}</span>}
                    </span>

                    {!isCollapsedView && badge !== undefined && badge > 0 && (
                      <span
                        className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                          isActive
                            ? 'bg-[#BE123C] text-white'
                            : 'bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Grouped Navigation: REFERENSI */}
          <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0]/80">
            {!isCollapsedView && (
              <p className="px-3 pt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Referensi
              </p>
            )}
            <nav aria-label="Menu Referensi PKM" className="space-y-1">
              <button
                type="button"
                title={isCollapsedView ? 'Skema & Kuota PKM' : undefined}
                onClick={() => handleNavClick('skema', 'skema-widget')}
                className={`w-full flex items-center gap-2.5 rounded-lg text-left text-[13px] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
                  isCollapsedView ? 'px-2.5 py-2.5 justify-center' : 'px-3 py-2.5'
                } ${
                  activeSection === 'skema'
                    ? 'bg-[#0B1F4B] text-white font-semibold shadow-[0_2px_6px_rgba(11,31,75,0.16)]'
                    : 'text-slate-600 hover:bg-[#F4F7FB] hover:text-[#0B1F4B] font-medium'
                }`}
              >
                <Layers
                  className={`w-4 h-4 shrink-0 ${
                    activeSection === 'skema' ? 'text-[#C8962E]' : 'text-slate-400'
                  }`}
                />
                {!isCollapsedView && <span className="truncate">Skema &amp; Kuota PKM</span>}
              </button>

              <button
                type="button"
                title={isCollapsedView ? 'Pedoman & Template' : undefined}
                onClick={() => {
                  setMobileMenuOpen(false);
                  openGuidanceModal();
                }}
                className={`w-full flex items-center gap-2.5 rounded-lg text-left text-[13px] font-medium text-slate-600 hover:bg-[#F4F7FB] hover:text-[#0B1F4B] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
                  isCollapsedView ? 'px-2.5 py-2.5 justify-center' : 'px-3 py-2.5'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0 text-slate-400" />
                {!isCollapsedView && <span className="truncate">Pedoman &amp; Template</span>}
              </button>
            </nav>
          </div>
        </div>
      </div>

      {/* Bottom Sidebar Utility */}
      <div className={`p-4 border-t border-[#E2E8F0] space-y-3 ${isCollapsedView ? 'px-2.5' : 'px-5'}`}>
        {!isCollapsedView && (
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F4F7FB] border border-[#E2E8F0]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#0F766E] shrink-0" />
              <span className="text-[11px] font-semibold text-[#0B1F4B] truncate">
                Siklus PKM 2026
              </span>
            </div>
            <span className="font-mono text-[10px] font-semibold text-[#0F766E] bg-[#ECFDF5] px-1.5 py-0.5 rounded">
              Aktif
            </span>
          </div>
        )}

        <a
          href="/docs/panduan-pkm-2026.pdf"
          download="Buku-Pedoman-PKM-Poltek-SSN-2026.pdf"
          title="Unduh Buku Pedoman PKM 2026"
          className={`w-full border border-[#E2E8F0] bg-white text-[#0B1F4B] hover:border-[#1D5FD6]/50 hover:bg-[#F4F7FB] rounded-lg py-2 px-3 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] ${
            isCollapsedView ? 'px-0' : ''
          }`}
        >
          <Download className="w-3.5 h-3.5 text-[#1D5FD6] shrink-0" />
          {!isCollapsedView && <span className="truncate">Unduh Buku Pedoman</span>}
        </a>
      </div>
    </div>
  );

  return (
    <div className="w-full min-h-screen flex bg-[#F4F7FB] text-[#0B1F4B] font-sans antialiased">
      {/* Left Navigation Sidebar (256px fixed on desktop, collapsible) */}
      <aside
        className={`hidden lg:flex shrink-0 bg-white border-r border-[#E2E8F0] flex-col sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarInner(sidebarCollapsed)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0B1F4B]/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[82vw] bg-white border-r border-[#E2E8F0] flex flex-col h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu navigasi"
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F4B] hover:bg-[#F4F7FB] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarInner(false)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky 64px Top Utility Bar */}
        <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          {/* Left: Mobile Trigger + Contextual Page Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-[#F4F7FB] hover:text-[#0B1F4B] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-[13px] min-w-0">
              <span className="text-slate-500 font-medium hidden sm:inline whitespace-nowrap">
                Portal PKM
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 hidden sm:inline shrink-0" />
              <span className="font-semibold text-[#0B1F4B] tracking-[-0.01em] truncate">
                {breadcrumbWorkspace}
              </span>
            </nav>
          </div>

          {/* Right: Role Switcher Pill + Notification Bell + User Profile Chip + Logout Icon */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0" id="nav-auth-container">
            <RoleSwitcher
              roles={user.roles || []}
              activeRole={user.active_role}
              isSwitching={isSwitching}
              onRoleChange={handleRoleChange}
            />

            {/* Notification Bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifikasi pembaruan usulan"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setNotifSeenCount(notifications.length);
                }}
                className="relative w-9 h-9 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F4F7FB] text-slate-600 hover:text-[#0B1F4B] inline-flex items-center justify-center transition-colors cursor-pointer shadow-[0_1px_2px_rgba(11,31,75,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
              >
                <Bell className="w-4 h-4" />
                {hasUnreadNotifications && (
                  <span
                    aria-label="Terdapat pembaruan belum dibaca"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#BE123C] ring-2 ring-white"
                  />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-white border border-[#E2E8F0] shadow-[0_12px_32px_-8px_rgba(11,31,75,0.16)] overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0B1F4B]">
                      Pembaruan &amp; Tugas Aktif
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      {notifications.length} item
                    </span>
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      Tidak ada antrean revisi atau verifikasi mendesak saat ini.
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0]">
                      {notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigateToSection('usulan', 'usulan-section');
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-[#F4F7FB] transition-colors cursor-pointer block"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-mono text-[10px] font-semibold text-slate-500">
                              {item.code}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                                item.tone === 'critical'
                                  ? 'bg-[#FFF1F2] text-[#BE123C]'
                                  : item.tone === 'pending'
                                  ? 'bg-[#FFFBEB] text-[#B45309]'
                                  : 'bg-[#ECFDF5] text-[#0F766E]'
                              }`}
                            >
                              {item.message}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#0B1F4B] line-clamp-1">
                            {item.title}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* User Profile Chip + Clean Logout Icon Button */}
            <div className="inline-flex items-center gap-2 pl-1 sm:pl-2 border-l border-[#E2E8F0]">
              <div
                className="inline-flex items-center gap-2.5 rounded-lg bg-white border border-[#E2E8F0] px-2.5 py-1 shadow-[0_1px_2px_rgba(11,31,75,0.04)]"
                title={`${displayName} (${user.nip_npm})`}
              >
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-md bg-[#0B1F4B] text-white ring-1 ring-[#C8962E]/50 font-sans text-[11px] font-bold inline-flex items-center justify-center shrink-0"
                >
                  {initials}
                </span>
                <div className="hidden md:flex flex-col min-w-0 leading-tight">
                  <span className="text-xs font-semibold text-[#0B1F4B] max-w-[148px] truncate">
                    {user.nama_lengkap}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">{user.nip_npm}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-label="Keluar dari akun"
                title="Keluar"
                className="w-9 h-9 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#FFF1F2] hover:border-[#FECDD3] text-slate-600 hover:text-[#BE123C] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shadow-[0_1px_2px_rgba(11,31,75,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main id="workspace-top" className="flex-1 flex flex-col scroll-mt-20">
          {children}
        </main>

        {/* Clean Institutional Footer */}
        <footer className="border-t border-[#E2E8F0] bg-white/75 px-6 lg:px-8 py-4 mt-8">
          <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>Unit Penelitian dan Pengabdian kepada Masyarakat • Poltek SSN</span>
            <span className="font-mono text-[11px] text-slate-400">
              SIM-PKM • Tahun Akademik 2026
            </span>
          </div>
        </footer>
      </div>

      {/* Shared Guidance Modal */}
      <GuidanceModal isOpen={isGuidanceOpen} onClose={closeGuidanceModal} />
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
