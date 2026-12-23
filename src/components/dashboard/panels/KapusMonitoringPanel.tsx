'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, FileCheck2, RefreshCw } from 'lucide-react';
import { apiUrl } from '@/lib/utils/basePath';
import { handleAuthHttpStatus } from '@/lib/utils/clientAuthGuard';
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
      if (handleAuthHttpStatus(res.status, json)) return;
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
        if (!cancelled && handleAuthHttpStatus(res.status, json)) return;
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
      <section className="bg-white border-2 border-[#161615] rounded-xl p-6 shadow-[4px_4px_0px_#161615] text-xs font-medium text-[#4A4945]">
        Memuat ringkasan monitoring...
      </section>
    );
  }

  if (!summary) return null;

  const statusEntries = Object.entries(summary.byStatus || {});
  // ASVS v5.0.0-1.2.1: Batasi nilai persentase CSS dalam rentang 0-100
  const safeReviewCompletionRate = Math.min(
    100,
    Math.max(0, Math.round(Number(summary.reviewCompletionRate) || 0))
  );

  return (
    <section
      aria-label="Monitoring Real-Time Pelaksanaan"
      className="bg-white border-2 border-[#161615] rounded-xl p-5 sm:p-6 shadow-[4px_4px_0px_#161615] space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#161615]/15 pb-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-md bg-[#F3B72B] border-2 border-[#161615] text-[#161615] inline-flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#161615] tracking-tight">
              Ringkasan Monitoring Kegiatan
            </h2>
            <p className="text-xs text-[#4A4945]">
              Rekapitulasi progres reviu, persuratan dinas, dan pengarsipan laporan
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchMonitoring}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#161615] bg-[#FAF7F0] hover:bg-[#F3B72B] text-xs font-bold text-[#161615] transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-lg border border-[#161615]/30 bg-[#FAF7F0] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#4A4945]">Penyelesaian Reviu</span>
            <ClipboardCheck className="w-4 h-4 text-[#161615]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-extrabold text-[#161615]">
              {safeReviewCompletionRate}%
            </span>
            <span className="font-mono text-[11px] text-[#4A4945]">
              Sedang reviu: {summary.inReviewCount}
            </span>
          </div>
          <div className="w-full h-2 bg-white border border-[#161615] rounded-xs overflow-hidden">
            <div
              className="h-full bg-[#E04F16] transition-all"
              style={{ width: `${safeReviewCompletionRate}%` }}
            />
          </div>
          <p className="text-[11px] text-[#4A4945]">
            Pereviu aktif: <strong className="text-[#161615]">{summary.activeReviewers}</strong> • Tugas belajar:{' '}
            <strong className="text-[#78350F]">{summary.tugasBelajarReviewers}</strong>
          </p>
        </div>

        <div className="rounded-lg border border-[#161615]/30 bg-[#FAF7F0] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#4A4945]">Nota Dinas &amp; Disposisi</span>
            <CheckCircle2 className="w-4 h-4 text-[#161615]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-extrabold text-[#161615]">
              {summary.awaitingNotaDinasCount + summary.awaitingDisposisiCount}
            </span>
            <span className="font-mono text-[11px] text-[#4A4945]">Antrean aktif</span>
          </div>
          <p className="text-[11px] text-[#4A4945]">
            Proses Nota Dinas: <strong className="text-[#161615]">{summary.awaitingNotaDinasCount}</strong> • Menunggu disposisi:{' '}
            <strong className="text-[#78350F]">{summary.awaitingDisposisiCount}</strong>
          </p>
        </div>

        <div className="rounded-lg border border-[#161615]/30 bg-[#FAF7F0] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#4A4945]">Pelaksanaan &amp; Arsip</span>
            <FileCheck2 className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-extrabold text-[#14532D]">
              {summary.archivedCount}
            </span>
            <span className="font-mono text-[11px] text-[#4A4945]">
              Dari {summary.totalProposals} proposal
            </span>
          </div>
          <p className="text-[11px] text-[#4A4945]">
            Dalam pelaksanaan:{' '}
            <strong className="text-[#161615]">{summary.inExecutionCount}</strong>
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${meta.badgeClass}`}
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
