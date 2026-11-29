'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { BarChart3, CheckCircle2, ClipboardCheck, FileCheck2, RefreshCw } from 'lucide-react';

interface MonitoringData {
  summary: {
    totalProposals: number;
    tahapProposalCount: number;
    tahapLaporanCount: number;
    waitingProdiCount: number;
    waitingRegPpmCount: number;
    inReviewCount: number;
    revisionCount: number;
    waitingApprovalCount: number;
    approvedCount: number;
  };
  reviewProgress: {
    totalReviewSlots: number;
    lockedReviews: number;
    pendingReviews: number;
    completionRate: number;
  };
  reportCompliance: {
    submittedLaporan: number;
    targetLaporan: number;
    complianceRate: number;
  };
  monevRecap: {
    gradedCount: number;
    averageScore: number | null;
    passCount: number;
    revisionCount: number;
    byProdi: Array<{
      prodi: string;
      total: number;
      approved: number;
      laporan: number;
      avgScore: number | null;
    }>;
  };
  userSummary: {
    totalUsers: number;
    pendingVerification: number;
    activeReviewers: number;
    tugasBelajarReviewers: number;
  };
}

interface KapusMonitoringPanelProps {
  refreshTrigger: number;
}

export default function KapusMonitoringPanel({ refreshTrigger }: KapusMonitoringPanelProps) {
  const [data, setData] = useState<MonitoringData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMonitoring = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/proposals/monitoring', {
        headers: { 'Cache-Control': 'no-cache' },
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setData(json.data);
      }
    } catch (err) {
      console.error('Gagal memuat ringkasan monitoring Kapus PPM:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/proposals/monitoring', {
      headers: { 'Cache-Control': 'no-cache' },
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (active && ok && json.success) {
          setData(json.data);
        }
      })
      .catch((err) => {
        console.error('Gagal memuat ringkasan monitoring Kapus PPM:', err);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  if (isLoading && !data) {
    return (
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-[0_1px_2px_rgba(11,31,75,0.04)] text-xs text-slate-500">
        Memuat ringkasan monitoring lintas peran...
      </section>
    );
  }

  if (!data) return null;

  return (
    <section
      aria-label="Monitoring Real-Time Lintas Peran Kepala Pusat PPM"
      className="bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(11,31,75,0.04)] space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D5FD6] inline-flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0B1F4B] tracking-[-0.02em]">
              Monitoring Real-Time Lintas Peran &amp; Rekap Monev
            </h2>
            <p className="text-[11px] text-slate-500">
              Ringkasan progres reviu, kepatuhan laporan, dan distribusi usulan seluruh program studi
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

      {/* 3 Ringkasan Utama Lintas Peran */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Progres Reviu */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Status Progres Reviu</span>
            <ClipboardCheck className="w-4 h-4 text-[#1D5FD6]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-[#0B1F4B]">
              {data.reviewProgress.completionRate}%
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              {data.reviewProgress.lockedReviews}/{data.reviewProgress.totalReviewSlots} slot terkunci
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D5FD6] rounded-full transition-all"
              style={{ width: `${data.reviewProgress.completionRate}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Pereviu aktif: <strong className="text-[#0B1F4B]">{data.userSummary.activeReviewers}</strong> • Tugas Belajar:{' '}
            <strong className="text-[#B45309]">{data.userSummary.tugasBelajarReviewers}</strong>
          </p>
        </div>

        {/* Kepatuhan Laporan */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Kepatuhan Laporan</span>
            <FileCheck2 className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-[#0F766E]">
              {data.reportCompliance.complianceRate}%
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              {data.reportCompliance.submittedLaporan}/{data.reportCompliance.targetLaporan} laporan masuk
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F766E] rounded-full transition-all"
              style={{ width: `${data.reportCompliance.complianceRate}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Proposal awal: <strong className="text-[#0B1F4B]">{data.summary.tahapProposalCount}</strong> • Menunggu Validasi Prodi:{' '}
            <strong className="text-[#0B1F4B]">{data.summary.waitingProdiCount}</strong>
          </p>
        </div>

        {/* Rekap Monev */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7FB]/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Rekapitulasi Monev</span>
            <CheckCircle2 className="w-4 h-4 text-[#C8962E]" />
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-[#0B1F4B]">
              {data.monevRecap.averageScore !== null ? data.monevRecap.averageScore : '—'}
            </span>
            <span className="font-mono text-[11px] text-slate-600">
              Rata-rata skor ({data.monevRecap.gradedCount} berkas)
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#0F766E] border border-[#A7F3D0]">
              Lolos ≥60: {data.monevRecap.passCount}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]">
              Revisi &lt;60: {data.monevRecap.revisionCount}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Menunggu Penetapan: <strong className="text-[#0B1F4B]">{data.summary.waitingApprovalCount}</strong> • Pending Verifikasi Akun:{' '}
            <strong className="text-[#B45309]">{data.userSummary.pendingVerification}</strong>
          </p>
        </div>
      </div>

      {/* Tabel Rekap Lintas Program Studi */}
      {data.monevRecap.byProdi.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F4F7FB] text-[11px] uppercase tracking-wider text-slate-500 border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Program Studi</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Usulan</th>
                <th className="py-2.5 px-3 font-semibold text-right">Disetujui</th>
                <th className="py-2.5 px-3 font-semibold text-right">Laporan Masuk</th>
                <th className="py-2.5 px-4 font-semibold text-right">Rata-rata Skor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {data.monevRecap.byProdi.map((row) => (
                <tr key={row.prodi} className="hover:bg-[#F4F7FB]/50">
                  <td className="py-2.5 px-4 font-semibold text-[#0B1F4B]">{row.prodi}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{row.total}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#0F766E] font-semibold">
                    {row.approved}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{row.laporan}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#0B1F4B]">
                    {row.avgScore !== null ? `${row.avgScore}/100` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
