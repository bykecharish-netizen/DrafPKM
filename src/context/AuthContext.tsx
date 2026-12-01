'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export interface UserProfile {
  id: string;
  nip_npm: string;
  email: string;
  nama_lengkap: string;
  gelar: string | null;
  jabatan?: string | null;
  prodi: string | null;
  kelompok_keilmuan: string | null;
  kelas: string | null;
  no_hp: string | null;
  is_active: boolean;
  verification_status?: string;
  availability_status?: string;
  roles: string[];
  active_role: string;
}

interface AuthContextType {
  user: UserProfile | null;
  isLoading: boolean;
  switchRole: (newRole: string) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  switchRole: async () => false,
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUser = async () => {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
      });

      if (!res.ok) {
        setUser(null);
        router.replace('/');
        return;
      }

      const data = await res.json();
      setUser(data.user);
    } catch {
      setUser(null);
      router.replace('/');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUser();
  }, []);

  const switchRole = async (targetRole: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/switch-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRole }),
      });

      if (res.ok) {
        const data = await res.json();
        setUser((prev) => (prev ? { ...prev, active_role: data.active_role } : null));
        router.refresh();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      // Tetap lanjutkan pembersihan state dan pengalihan penuh ke beranda
    } finally {
      setUser(null);
      if (typeof window !== 'undefined') {
        window.location.replace('/');
      } else {
        router.replace('/');
        router.refresh();
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        switchRole,
        logout,
        refreshUser: fetchUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
