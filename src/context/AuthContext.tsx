'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiUrl, withBasePath } from '@/lib/utils/basePath';

export interface UserProfile {
  id: string;
  nip: string;
  email: string;
  namaLengkap: string;
  gelar: string | null;
  jabatan?: string | null;
  prodi: string | null;
  kelompokKeilmuan: string | null;
  noHp: string | null;
  isActive: boolean;
  verificationStatus?: string;
  availabilityStatus?: string;
  roles: string[];
  activeRole: string;
  mustChangePassword?: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  isLoading: boolean;
  switchRole: (targetRole: string) => Promise<boolean>;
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

  const redirectToGateway = useCallback((expired = false) => {
    const target = expired ? '/login?error=session_expired' : '/';
    if (typeof window !== 'undefined') {
      window.location.replace(withBasePath(target));
    } else {
      router.replace(target);
    }
  }, [router]);

  const fetchUser = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/auth/me'), {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });

      if (!res.ok) {
        setUser(null);
        redirectToGateway(res.status === 401);
        return;
      }

      const data = await res.json();
      setUser(data.user ?? null);
    } catch {
      setUser(null);
      redirectToGateway(false);
    } finally {
      setIsLoading(false);
    }
  }, [redirectToGateway]);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialUser() {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });

        if (cancelled) return;
        if (!res.ok) {
          setUser(null);
          redirectToGateway(res.status === 401);
          return;
        }

        const data = await res.json();
        if (!cancelled) {
          setUser(data.user ?? null);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          redirectToGateway(false);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void loadInitialUser();
    return () => {
      cancelled = true;
    };
  }, [redirectToGateway]);

  const switchRole = async (targetRole: string): Promise<boolean> => {
    try {
      const res = await fetch(apiUrl('/api/auth/switch-role'), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRole }),
      });

      if (res.status === 401) {
        setUser(null);
        redirectToGateway(true);
        return false;
      }

      if (!res.ok) {
        return false;
      }

      // Paksa pembersihan state frontend dan muat ulang penuh agar tidak ada
      // data dari peran sebelumnya yang tertinggal di memori browser.
      setUser(null);
      if (typeof window !== 'undefined') {
        window.location.replace(withBasePath('/dashboard'));
      } else {
        router.replace('/dashboard');
        router.refresh();
      }
      return true;
    } catch {
      return false;
    }
  };

  const logout = async () => {
    try {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      // Tetap lanjutkan pembersihan state dan pengalihan penuh ke gerbang
    } finally {
      setUser(null);
      redirectToGateway();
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
