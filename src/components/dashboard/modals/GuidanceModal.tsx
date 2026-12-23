'use client';

import React from 'react';
import { BookOpen, Download, FileText } from 'lucide-react';
import { OFFICIAL_GUIDES } from '@/constants/schemes';
import { withBasePath } from '@/lib/utils/basePath';
import {
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NeoBrutalModal,
} from '@/components/dashboard/ui/NeoBrutalModal';

interface GuidanceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function GuidanceModal({ isOpen, onClose }: GuidanceModalProps) {
  return (
    <NeoBrutalModal
      id="guidance-modal"
      ariaLabelledBy="guidance-modal-title"
      isOpen={isOpen}
      onClose={onClose}
      title="Pedoman & Template SOP 28/PS/09/2026"
      subtitle="Dokumen resmi pengajuan dan penilaian Penelitian & PkM Poltek SSN"
      icon={<BookOpen className="w-4 h-4" />}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-3">
        {OFFICIAL_GUIDES.map((guide) => (
          <div
            key={guide.id}
            className="p-4 rounded-lg border-2 border-[#161615] bg-[#FAF7F0] hover:bg-white transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-md bg-white border-2 border-[#161615] text-[#161615] flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="inline-block font-mono text-[10px] font-bold uppercase tracking-wider text-[#161615] bg-[#F3B72B] border border-[#161615] px-2 py-0.5 rounded mb-1">
                  {guide.code}
                </span>
                <h4 className="text-xs font-extrabold text-[#161615] leading-snug">
                  {guide.title}
                </h4>
                <p className="text-[11px] text-[#4A4945] font-mono mt-0.5">{guide.meta}</p>
              </div>
            </div>

            <a
              href={withBasePath(guide.href)}
              download={guide.filename}
              className={`${NB_BTN_PRIMARY} inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </a>
          </div>
        ))}
      </div>

      <div className="pt-3 border-t-2 border-[#161615] flex items-center justify-between gap-3">
        <span className="font-mono text-[11px] font-semibold text-[#4A4945]">
          Pusat PPM • Poltek SSN 2026
        </span>
        <button type="button" onClick={onClose} className={NB_BTN_SECONDARY}>
          Tutup
        </button>
      </div>
    </NeoBrutalModal>
  );
}
