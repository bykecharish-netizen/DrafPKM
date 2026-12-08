'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, FileCheck2, RefreshCw } from 'lucide-react';
import { apiUrl } from '@/lib/utils/basePath';
import { getProposalStatusMeta } from '@/types/proposal';

interface MonitoringSummary {
  totalProposals: number;
  archivedCount: number;
  inReviewCount: number;
  awaitingNotaDinasCount: number;
  awaitingDisposisiCount: number;
  inExecutionCount: number;
  reviewCompletionRate: number;
  activeReviewers: number;
  tugasBelajarReviewers: number;
  byStatus: Record<string, number>;
}

interface KapusMonitoringPanelProps {
  refreshTrigger: number;
}

export default function KapusMonitoringPanel({ refreshTrigger }: KapusMonitoringPanelProps) {
  const [summary, setSummary] = useState<MonitoringSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMonitoring = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(apiUrl('/api/proposals/monitoring'), {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      const json = await res.json();
      if (res.ok && json.success && json.summary) {
        setSummary(json.summary);
      }
    } catch {
      // Abaikan gangguan sementara
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadSummary() {
      try {
        const res = await fetch(apiUrl('/api/proposals/monitoring'), {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        const json = await res.json();
        if (!cancelled && res.ok && json.success && json.summary) {
          setSummary(json.summary);
        }
      } catch {
        // Abaikan gangguan sementara
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [refreshTrigger]);

  if (isLoading && !summary) {
    return (
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-[0_1px_2px_rgba(11,31,75,0.04)] text-xs text-slate-500">
        Memuat ringkasan monitoring SOP 28/PS/09/2026...
      </section>
    );
  }

  if (!summary) return null;

  const statusEntries = Object.entries(summary.byStatus || {});

  return (
    <section
      aria-label="Monitoring Real-Time Pelaksanaan SOP 28/PS/09/2026"
      className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] inline-flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0B1F4B] tracking-[-0.02em]">
              Monitoring Lintas Fase SOP 28/PS/09/2026
            </h2>
            <p className="text-[11px] text-slate-500">
              Ringkasan progres reviu 3 pereviu, administrasi Nota Dinas/Sprin/Kepdir, dan pengarsipan
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchMonitoring}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F4F7FB] hover:bg-white text-xs font-semibold text-[#0B1F4B] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#1D5FD6] ${isLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Progres Reviu Internal</span>
            <ClipboardCheck className="w-4 h-4 text-[#1D5FD6]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-[#0B1F4B]">
              {summary.reviewCompletionRate}%
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              Sedang Reviu: {summary.inReviewCount}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D5FD6] rounded-full transition-all"
              style={{ width: `${summary.reviewCompletionRate}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Pereviu aktif: <strong className="text-[#0B1F4B]">{summary.activeReviewers}</strong> • Tugas Belajar:{' '}
            <strong className="text-[#B45309]">{summary.tugasBelajarReviewers}</strong>
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Nota Dinas &amp; Disposisi</span>
            <CheckCircle2 className="w-4 h-4 text-[#C8962E]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-[#0B1F4B]">
              {summary.awaitingNotaDinasCount + summary.awaitingDisposisiCount}
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              Antrean Fase 4
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Proses Nota Dinas: <strong className="text-[#0B1F4B]">{summary.awaitingNotaDinasCount}</strong> • Menunggu Disposisi:{' '}
            <strong className="text-[#B45309]">{summary.awaitingDisposisiCount}</strong>
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Pelaksanaan &amp; Arsip PPM</span>
            <FileCheck2 className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-[#0F766E]">
              {summary.archivedCount}
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              Diarsipkan dari {summary.totalProposals} proposal
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Dalam Pelaksanaan (180 Hari):{' '}
            <strong className="text-[#0B1F4B]">{summary.inExecutionCount}</strong>
          </p>
        </div>
      </div>

      {statusEntries.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {statusEntries.map(([statusKey, count]) => {
            const meta = getProposalStatusMeta(statusKey);
            return (
              <span
                key={statusKey}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${meta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotColor}`} />
                <span>{meta.label}:</span>
                <strong className="font-mono">{count}</strong>
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}
