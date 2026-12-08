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
        className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] border border-[#C8962E]/45 px-3 py-1.5 text-xs shadow-[0_1px_2px_rgba(11,31,75,0.04)] whitespace-nowrap"
        title={`Peran Aktif: ${formatRoleLabel(activeRole)}`}
      >
        <span className="w-2 h-2 rounded-full bg-[#C8962E] ring-2 ring-[#C8962E]/20 shrink-0" />
        <span className="text-slate-500 hidden sm:inline">Peran Aktif:</span>
        <span className="font-semibold text-[#0B1F4B]">{formatRoleLabel(activeRole)}</span>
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
        className="inline-flex items-center gap-2 rounded-lg bg-[#FFFFFF] hover:bg-[#F4F7FB] border border-[#C8962E]/55 px-3 py-1.5 text-xs transition-all cursor-pointer shadow-[0_1px_2px_rgba(11,31,75,0.05)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] disabled:opacity-60 whitespace-nowrap"
      >
        <span className="w-2 h-2 rounded-full bg-[#C8962E] ring-2 ring-[#C8962E]/25 shrink-0" />
        <span className="text-slate-500 hidden sm:inline">Peran Aktif:</span>
        <span className="font-semibold text-[#0B1F4B]">
          {isSwitching ? 'Mengalihkan...' : formatRoleLabel(activeRole)}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#0B1F4B]/70 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Daftar peran yang tersedia"
          className="absolute right-0 mt-2 w-64 rounded-xl bg-white border border-[#E2E8F0] shadow-[0_12px_32px_-8px_rgba(11,31,75,0.16)] py-1.5 z-40"
        >
          <div className="px-3.5 py-2 border-b border-[#E2E8F0] flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-[#C8962E] shrink-0" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Beralih Konteks Peran
            </span>
          </div>
          <div className="py-1">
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
                      ? 'bg-[#F4F7FB] text-[#0B1F4B]'
                      : 'text-slate-700 hover:bg-[#F4F7FB]/70 hover:text-[#0B1F4B]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight flex items-center gap-1.5">
                      <span>{formatRoleLabel(r)}</span>
                      {isSelected && (
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#C8962E]" />
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {getRoleScopeLabel(r)}
                    </p>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-[#1D5FD6] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
