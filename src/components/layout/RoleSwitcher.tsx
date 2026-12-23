'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, Shield } from 'lucide-react';
import { formatRoleLabel, getRoleScopeLabel } from '@/lib/utils/formatters';

interface RoleSwitcherProps {
  roles: string[];
  activeRole: string;
  isSwitching: boolean;
  onRoleChange: (targetRole: string) => void;
}

export default function RoleSwitcher({
  roles,
  activeRole,
  isSwitching,
  onRoleChange,
}: RoleSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const uniqueRoles = Array.from(new Set(Array.isArray(roles) ? roles : []));
  const hasMultipleRoles = uniqueRoles.length > 1;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (!hasMultipleRoles) {
    return (
      <div
        className="inline-flex items-center gap-2 rounded-md bg-[#FAF7F0] border border-[#161615] px-2.5 py-1.5 text-xs whitespace-nowrap"
        title={`Peran Aktif: ${formatRoleLabel(activeRole)}`}
      >
        <span className="w-2 h-2 rounded-xs bg-[#E04F16] shrink-0" />
        <span className="font-bold text-[#161615]">{formatRoleLabel(activeRole)}</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={isSwitching}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Pilih Peran Aktif"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 rounded-md bg-[#F3B72B] hover:bg-[#E7AA1E] border-2 border-[#161615] px-3 py-1.5 text-xs shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
      >
        <span className="w-2 h-2 rounded-xs bg-[#161615] shrink-0" />
        <span className="font-bold text-[#161615]">
          {isSwitching ? 'Mengalihkan...' : formatRoleLabel(activeRole)}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#161615] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Daftar peran yang tersedia"
          className="absolute right-0 mt-2 w-72 rounded-xl bg-white border-2 border-[#161615] shadow-[4px_4px_0px_#161615] overflow-hidden z-40"
        >
          <div className="px-3.5 py-2.5 bg-[#FAF7F0] border-b border-[#161615]/20 flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-[#161615] shrink-0" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]">
              Beralih Peran
            </span>
          </div>
          <div className="py-1 divide-y divide-[#161615]/10">
            {uniqueRoles.map((r) => {
              const isSelected = r === activeRole;
              return (
                <button
                  key={r}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={isSwitching}
                  onClick={() => {
                    setOpen(false);
                    if (!isSelected) {
                      onRoleChange(r);
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? 'bg-[#F3B72B]/25 text-[#161615]'
                      : 'text-[#161615] hover:bg-[#FAF7F0]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-tight">{formatRoleLabel(r)}</p>
                    <p className="text-[11px] text-[#4A4945] mt-0.5 truncate">
                      {getRoleScopeLabel(r)}
                    </p>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-[#161615] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
