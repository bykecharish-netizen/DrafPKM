'use client';

import React from 'react';
import { BookOpen, Download, FileText, X } from 'lucide-react';
import { OFFICIAL_GUIDES } from '@/constants/schemes';

interface GuidanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function GuidanceModal({ isOpen, onClose }: GuidanceModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guidance-modal-title"
      id="guidance-modal"
      className="fixed inset-0 z-50 bg-[#0B1F4B]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl max-w-xl w-full border border-[#E2E8F0] shadow-[0_20px_48px_-12px_rgba(11,31,75,0.24)] overflow-hidden">
        {/* Sovereign Gold Top Accent Line */}
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#1D5FD6]" />

        <div className="p-6">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h3
                  id="guidance-modal-title"
                  className="text-base font-bold text-[#0B1F4B] tracking-[-0.02em]"
                >
                  Pedoman &amp; Template Resmi PKM 2026
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dokumen standar pengajuan dan penilaian internal Unit PPM Poltek SSN
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup jendela pedoman"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F4B] hover:bg-[#F4F7FB] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {OFFICIAL_GUIDES.map((guide) => (
              <div
                key={guide.id}
                className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/60 hover:border-[#1D5FD6]/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] text-[#0B1F4B] flex items-center justify-center shrink-0 mt-0.5">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1D5FD6] bg-[#EFF6FF] px-2 py-0.5 rounded mb-1">
                      {guide.code}
                    </span>
                    <h4 className="text-xs font-bold text-[#0B1F4B] leading-snug">
                      {guide.title}
                    </h4>
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5">{guide.meta}</p>
                  </div>
                </div>

                <a
                  href={guide.href}
                  download={guide.filename}
                  className="px-3.5 py-2 bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6] focus-visible:ring-offset-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PDF</span>
                </a>
              </div>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] text-slate-400">
              Siklus PKM 2026 • Poltek SSN
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-slate-700 hover:bg-[#F4F7FB] hover:text-[#0B1F4B] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D5FD6]"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
