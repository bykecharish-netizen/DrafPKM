'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';

export type DashboardSectionId = 'beranda' | 'usulan' | 'jadwal' | 'skema';

export interface WorkspaceNotificationItem {
  id: string;
  code: string;
  title: string;
  message: string;
  tone: 'critical' | 'pending' | 'approved';
}

interface DashboardWorkspaceContextValue {
  activeSection: DashboardSectionId;
  setActiveSection: (section: DashboardSectionId) => void;
  navigateToSection: (section: DashboardSectionId, elementId: string) => void;
  urgentBadgeCount: number;
  setUrgentBadgeCount: (count: number) => void;
  notifications: WorkspaceNotificationItem[];
  setNotifications: (items: WorkspaceNotificationItem[]) => void;
  openGuidanceModal: () => void;
  isGuidanceOpen: boolean;
  closeGuidanceModal: () => void;
}

const DashboardWorkspaceContext = createContext<DashboardWorkspaceContextValue>({
  activeSection: 'beranda',
  setActiveSection: () => {},
  navigateToSection: () => {},
  urgentBadgeCount: 0,
  setUrgentBadgeCount: () => {},
  notifications: [],
  setNotifications: () => {},
  openGuidanceModal: () => {},
  isGuidanceOpen: false,
  closeGuidanceModal: () => {},
});

export function DashboardWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [activeSection, setActiveSection] = useState<DashboardSectionId>('beranda');
  const [urgentBadgeCount, setUrgentBadgeCount] = useState<number>(0);
  const [notifications, setNotifications] = useState<WorkspaceNotificationItem[]>([]);
  const [isGuidanceOpen, setIsGuidanceOpen] = useState(false);

  const openGuidanceModal = useCallback(() => {
    setIsGuidanceOpen(true);
  }, []);

  const closeGuidanceModal = useCallback(() => {
    setIsGuidanceOpen(false);
  }, []);

  const navigateToSection = useCallback((section: DashboardSectionId, elementId: string) => {
    setActiveSection(section);
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  return (
    <DashboardWorkspaceContext.Provider
      value={{
        activeSection,
        setActiveSection,
        navigateToSection,
        urgentBadgeCount,
        setUrgentBadgeCount,
        notifications,
        setNotifications,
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
