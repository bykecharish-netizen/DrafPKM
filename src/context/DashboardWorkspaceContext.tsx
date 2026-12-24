'use client';

import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import type { SopProposalItem } from '@/types/proposal';
import { useAuth } from '@/context/AuthContext';
import { apiUrl } from '@/lib/utils/basePath';

export type DashboardSectionId = 'beranda' | 'usulan' | 'skema' | 'jadwal' | 'profil' | 'panduan';

export interface WorkspaceNotificationItem {
  id: string;
  code: string;
  title: string;
  message: string;
  tone: 'critical' | 'pending' | 'approved';
}

interface ScopedWorkspaceState {
  ownerKey: string;
  proposals: SopProposalItem[];
  urgentBadgeCount: number;
  notifications: WorkspaceNotificationItem[];
}

interface DashboardWorkspaceContextType {
  activeSection: DashboardSectionId;
  setActiveSection: (sec: DashboardSectionId) => void;
  navigateToSection: (sec: DashboardSectionId, targetScrollId?: string) => void;
  proposals: SopProposalItem[];
  setProposals: (items: SopProposalItem[]) => void;
  urgentBadgeCount: number;
  setUrgentBadgeCount: (count: number) => void;
  notifications: WorkspaceNotificationItem[];
  setNotifications: (items: WorkspaceNotificationItem[]) => void;
  clearWorkspaceCache: () => void;
  consumePrefetchedProposals: () => Promise<{ status: number; data: { success?: boolean; data?: SopProposalItem[]; code?: string; error?: string } | null } | null>;
  openGuidanceModal: () => void;
  isGuidanceOpen: boolean;
  closeGuidanceModal: () => void;
}

const DashboardWorkspaceContext = createContext<DashboardWorkspaceContextType>({
  activeSection: 'beranda',
  setActiveSection: () => {},
  navigateToSection: () => {},
  proposals: [],
  setProposals: () => {},
  urgentBadgeCount: 0,
  setUrgentBadgeCount: () => {},
  notifications: [],
  setNotifications: () => {},
  clearWorkspaceCache: () => {},
  consumePrefetchedProposals: async () => null,
  openGuidanceModal: () => {},
  isGuidanceOpen: false,
  closeGuidanceModal: () => {},
});

export function DashboardWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const identityKey = user ? `${user.id}:${user.activeRole}` : '';

  const [activeSection, setActiveSection] = useState<DashboardSectionId>('beranda');
  const [scopedState, setScopedState] = useState<ScopedWorkspaceState>({
    ownerKey: '',
    proposals: [],
    urgentBadgeCount: 0,
    notifications: [],
  });
  const [isGuidanceOpen, setIsGuidanceOpen] = useState(false);

  // Prefetch paralel GET /api/proposals bersamaan dengan GET /api/auth/me di AuthProvider
  // (tanpa waterfall sekuensial, tetap terisolasi ketat oleh identityKey saat dikonsumsi).
  const prefetchedProposalsRef = useRef<
    Promise<{
      status: number;
      data: { success?: boolean; data?: SopProposalItem[]; code?: string; error?: string } | null;
    } | null> | null
  >(null);

  useEffect(() => {
    if (prefetchedProposalsRef.current) return;
    prefetchedProposalsRef.current = fetch(apiUrl('/api/proposals'), {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    })
      .then(async (res) => {
        let data: { success?: boolean; data?: SopProposalItem[]; code?: string; error?: string } | null = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        return { status: res.status, data };
      })
      .catch(() => null);
  }, []);

  const consumePrefetchedProposals = useCallback(async () => {
    const pending = prefetchedProposalsRef.current;
    prefetchedProposalsRef.current = null;
    if (!pending) return null;
    return pending;
  }, []);

  // Isolasi state lintas peran secara sinkron saat render: begitu user/activeRole berubah,
  // cache proposal & notifikasi peran sebelumnya langsung diabaikan sebelum fetch peran baru selesai.
  const proposals = useMemo(
    () => (scopedState.ownerKey === identityKey ? scopedState.proposals : []),
    [scopedState, identityKey]
  );
  const urgentBadgeCount = useMemo(
    () => (scopedState.ownerKey === identityKey ? scopedState.urgentBadgeCount : 0),
    [scopedState, identityKey]
  );
  const notifications = useMemo(
    () => (scopedState.ownerKey === identityKey ? scopedState.notifications : []),
    [scopedState, identityKey]
  );

  const setProposals = useCallback(
    (items: SopProposalItem[]) => {
      setScopedState((prev) => ({
        ownerKey: identityKey,
        proposals: items,
        urgentBadgeCount: prev.ownerKey === identityKey ? prev.urgentBadgeCount : 0,
        notifications: prev.ownerKey === identityKey ? prev.notifications : [],
      }));
    },
    [identityKey]
  );

  const setUrgentBadgeCount = useCallback(
    (count: number) => {
      setScopedState((prev) => ({
        ownerKey: identityKey,
        proposals: prev.ownerKey === identityKey ? prev.proposals : [],
        urgentBadgeCount: count,
        notifications: prev.ownerKey === identityKey ? prev.notifications : [],
      }));
    },
    [identityKey]
  );

  const setNotifications = useCallback(
    (items: WorkspaceNotificationItem[]) => {
      setScopedState((prev) => ({
        ownerKey: identityKey,
        proposals: prev.ownerKey === identityKey ? prev.proposals : [],
        urgentBadgeCount: prev.ownerKey === identityKey ? prev.urgentBadgeCount : 0,
        notifications: items,
      }));
    },
    [identityKey]
  );

  const clearWorkspaceCache = useCallback(() => {
    prefetchedProposalsRef.current = null;
    setScopedState({
      ownerKey: '',
      proposals: [],
      urgentBadgeCount: 0,
      notifications: [],
    });
  }, []);

  const openGuidanceModal = useCallback(() => {
    setIsGuidanceOpen(true);
  }, []);

  const closeGuidanceModal = useCallback(() => {
    setIsGuidanceOpen(false);
  }, []);

  const navigateToSection = useCallback((sec: DashboardSectionId, targetScrollId?: string) => {
    setActiveSection(sec);
    if (targetScrollId && typeof window !== 'undefined') {
      setTimeout(() => {
        const el = document.getElementById(targetScrollId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
    }
  }, []);

  return (
    <DashboardWorkspaceContext.Provider
      value={{
        activeSection,
        setActiveSection,
        navigateToSection,
        proposals,
        setProposals,
        urgentBadgeCount,
        setUrgentBadgeCount,
        notifications,
        setNotifications,
        clearWorkspaceCache,
        consumePrefetchedProposals,
        openGuidanceModal,
        isGuidanceOpen,
        closeGuidanceModal,
      }}
    >
      {children}
    </DashboardWorkspaceContext.Provider>
  );
}

export function useDashboardWorkspace() {
  return useContext(DashboardWorkspaceContext);
}
