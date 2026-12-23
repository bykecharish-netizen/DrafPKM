'use client';

import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, ShieldAlert, X } from 'lucide-react';

export const MAX_CLIENT_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * ASVS v5.0.0-5.2.1 & v5.0.0-5.2.2: Pra-validasi ukuran, ekstensi, MIME, dan magic bytes %PDF-
 * di sisi klien sebagai pertahanan berlapis (validasi otoritatif tetap ditegakkan di server).
 */
export async function validateClientPdfFile(file: File | null): Promise<string | null> {
  if (!file) {
    return 'Berkas format .PDF wajib diunggah.';
  }
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return 'Format berkas wajib berupa dokumen .PDF yang sah.';
  }
  if (file.type && file.type.toLowerCase() !== 'application/pdf') {
    return 'Tipe media berkas tidak valid. Pastikan berkas bertipe application/pdf.';
  }
  if (file.size <= 0) {
    return 'Berkas PDF kosong atau tidak valid.';
  }
  if (file.size > MAX_CLIENT_PDF_BYTES) {
    return 'Ukuran berkas melebihi batas maksimal 10 MB.';
  }
  try {
    const headerBytes = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    const isPdfMagic =
      headerBytes.length >= 5 &&
      headerBytes[0] === 0x25 && // %
      headerBytes[1] === 0x50 && // P
      headerBytes[2] === 0x44 && // D
      headerBytes[3] === 0x46 && // F
      headerBytes[4] === 0x2d; // -
    if (!isPdfMagic) {
      return 'Konten berkas bukan PDF yang sah (header wajib diawali %PDF-).';
    }
  } catch {
    return 'Gagal membaca isi berkas PDF. Silakan pilih ulang berkas.';
  }
  return null;
}

export const NB_INPUT_CLASS =
  'w-full px-3 py-2 text-xs text-[#161615] bg-white border-2 border-[#161615] rounded-md placeholder:text-[#4A4945]/60 focus:outline-none focus:bg-[#FFFDF7] focus:shadow-[2px_2px_0px_#161615] transition-all disabled:opacity-60';

export const NB_LABEL_CLASS =
  'block font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615] mb-1.5';

export const NB_BTN_SECONDARY =
  'px-3.5 py-2 rounded-md border-2 border-[#161615] bg-white hover:bg-[#F6F3EB] text-xs font-bold text-[#161615] shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none';

export const NB_BTN_PRIMARY =
  'px-4 py-2 rounded-md border-2 border-[#161615] bg-[#E04F16] hover:bg-[#C94310] text-xs font-bold text-white shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none';

export const NB_BTN_DARK =
  'px-4 py-2 rounded-md border-2 border-[#161615] bg-[#161615] hover:bg-[#2C2C2A] text-xs font-bold text-white shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none';

export const NB_BTN_DANGER =
  'px-4 py-2 rounded-md border-2 border-[#161615] bg-[#FCE4E4] hover:bg-[#F8D0D0] text-xs font-bold text-[#991B1B] shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none';

interface NeoBrutalModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  id?: string;
  ariaLabelledBy?: string;
  children: React.ReactNode;
}

/**
 * Kontainer modal seragam bergaya Neo-Brutalist (Tactile Institutional Command Desk).
 * Mendukung penutupan via tombol Esc dan klik backdrop.
 */
export function NeoBrutalModal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  id,
  ariaLabelledBy,
  children,
}: NeoBrutalModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      className="fixed inset-0 z-50 bg-[#161615]/50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white border-2 border-[#161615] rounded-xl shadow-[6px_6px_0px_#161615] w-full ${maxWidthClass} my-8 overflow-hidden`}
      >
        <div className="px-5 sm:px-6 py-4 bg-[#FAF7F0] border-b-2 border-[#161615] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <span className="w-9 h-9 rounded-md bg-[#F3B72B] border-2 border-[#161615] text-[#161615] inline-flex items-center justify-center shrink-0 mt-0.5">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              <h3
                id={ariaLabelledBy}
                className="text-base font-extrabold text-[#161615] tracking-tight leading-snug"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11px] font-medium text-[#4A4945] mt-0.5 leading-snug">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela"
            className="w-8 h-8 rounded-md border-2 border-[#161615] bg-white hover:bg-[#FCE4E4] text-[#161615] inline-flex items-center justify-center shrink-0 shadow-[2px_2px_0px_#161615] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">{children}</div>
      </div>
    </div>
  );
}

interface NeoBrutalAlertProps {
  tone: 'error' | 'warning' | 'success' | 'info';
  children: React.ReactNode;
  className?: string;
}

const ALERT_TONES = {
  error: {
    wrap: 'bg-[#FCE4E4] text-[#991B1B] border-[#161615]',
    Icon: AlertCircle,
  },
  warning: {
    wrap: 'bg-[#FEF3C7] text-[#78350F] border-[#161615]',
    Icon: ShieldAlert,
  },
  success: {
    wrap: 'bg-[#DCEEE2] text-[#14532D] border-[#161615]',
    Icon: CheckCircle2,
  },
  info: {
    wrap: 'bg-[#E0F2FE] text-[#0C4A6E] border-[#161615]',
    Icon: Info,
  },
} as const;

export function NeoBrutalAlert({ tone, children, className = '' }: NeoBrutalAlertProps) {
  const { wrap, Icon } = ALERT_TONES[tone];
  return (
    <div
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={`p-3 border-2 rounded-md text-xs font-medium flex items-start gap-2.5 ${wrap} ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
    </div>
  );
}
