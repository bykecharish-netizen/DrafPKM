import React from 'react';
import Link from 'next/link';
import { ArrowUpRight, UserPlus } from 'lucide-react';
import { withBasePath } from '@/lib/utils/basePath';

const INSTITUTIONAL_PILLARS = [
  {
    index: '01 / KEILMUAN',
    title: 'RIP & RIPKM Poltek SSN',
  },
  {
    index: '02 / TATA KELOLA',
    title: 'SOP 28/PS/09/2026 & Blind Review',
  },
  {
    index: '03 / OTORISASI',
    title: '8 Peran Terisolasi (ASVS L1)',
  },
] as const;

/**
 * Halaman Gerbang Tanpa Peran (Asymmetric Split-Viewport Authentication Gateway)
 */
export default function GatewayLanding() {
  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden font-sans antialiased selection:bg-[#0B1628] selection:text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 -z-10 overflow-hidden flex flex-col lg:flex-row bg-[#F7F9FC]"
      >
        <div
          className="hidden lg:block lg:w-[55%] h-full bg-[#0B1628]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
        <div className="w-full lg:w-[45%] h-full bg-[#F7F9FC] lg:border-l lg:border-[#E2E8F0]" />
      </div>

      <main className="relative z-10 min-h-dvh w-full flex flex-col lg:flex-row">
        <section
          aria-labelledby="gateway-hero-title"
          className="relative w-full lg:w-[55%] lg:min-h-dvh bg-[#0B1628] lg:bg-transparent text-white px-6 py-7 sm:px-10 sm:py-9 lg:p-11 xl:p-16 flex flex-col justify-between shrink-0"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 lg:hidden"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255, 255, 255, 0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />

          <header className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 bg-white/10 border border-white/15 rounded-xl p-1.5 flex items-center justify-center shrink-0">
                <div className="w-full h-full rounded-md bg-white p-0.5 flex items-center justify-center">
                  <img
                    src={withBasePath('/images/logo-poltekssn.png')}
                    alt="Logo Resmi Politeknik Siber dan Sandi Negara"
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-[16px] font-bold text-white leading-tight tracking-[-0.01em]">
                  SIM-PPM
                </p>
                <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#94A3B8] leading-tight mt-0.5 truncate">
                  POLITEKNIK SIBER DAN SANDI NEGARA
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 border border-white/15 bg-white/5 rounded-full px-3 sm:px-3.5 py-1.5 shrink-0">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#C6A15B]" />
              <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.14em] uppercase text-white/90">
                <span className="sm:hidden">SOP 2026</span>
                <span className="hidden sm:inline">SOP 28/PS/09/2026</span>
              </span>
            </div>
          </header>

          <div className="relative z-10 mt-6 lg:mt-0 space-y-3.5 sm:space-y-4 xl:space-y-5">
            <div className="inline-flex items-center gap-2.5">
              <span aria-hidden="true" className="w-5 h-[1.5px] bg-[#C6A15B] shrink-0" />
              <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.14em] uppercase text-[#94A3B8]">
                PUSAT PENELITIAN &amp; PENGABDIAN KEPADA MASYARAKAT
              </span>
            </div>

            <h1
              id="gateway-hero-title"
              className="text-2xl sm:text-3xl lg:text-4xl xl:text-[48px] leading-[1.1] font-semibold tracking-[-0.03em] text-white"
            >
              <span className="block">Sistem Informasi Manajemen</span>
              <span className="block mt-0.5">
                Penelitian &amp;{' '}
                <span className="font-serif italic font-normal text-[#E8D5B0] text-[1.08em] tracking-normal">
                  Pengabdian.
                </span>
              </span>
            </h1>

            <p className="text-[13.5px] sm:text-[15px] text-[#94A3B8] leading-relaxed max-w-lg">
              Portal terpadu pengajuan proposal, validasi RIP/RIPKM, penelaahan oleh tiga pereviu
              internal, hingga pengesahan Surat Perintah dan Keputusan Direktur Politeknik Siber
              dan Sandi Negara.
            </p>
          </div>

          <div className="relative z-10 hidden lg:grid grid-cols-3 gap-6 border-t border-white/10 pt-5 xl:pt-6">
            {INSTITUTIONAL_PILLARS.map((pillar) => (
              <div key={pillar.index} className="space-y-1">
                <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#C6A15B]">
                  {pillar.index}
                </p>
                <p className="text-[13px] font-medium text-white leading-snug">{pillar.title}</p>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="gateway-action-heading"
          className="w-full lg:w-[45%] flex-1 lg:min-h-dvh bg-transparent text-[#0F172A] px-6 py-8 sm:px-10 sm:py-10 lg:p-10 xl:p-16 flex flex-col justify-between border-t border-[#E2E8F0] lg:border-t-0"
        >
          <div aria-hidden="true" className="hidden lg:block h-4" />

          <div className="my-auto w-full max-w-[420px] mx-auto">
            <p className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase text-[#B48A3E]">
              GERBANG AKSES TERPADU
            </p>

            <h2
              id="gateway-action-heading"
              className="text-2xl sm:text-[28px] font-bold text-[#0F172A] tracking-tight leading-tight mt-2"
            >
              Akses Ruang Kerja Dasbor
            </h2>

            <p className="text-sm text-[#64748B] leading-relaxed mt-2 mb-6 xl:mb-8">
              Masuk dengan NIP atau email dinas terdaftar untuk mengakses pekerjaan sesuai peran
              aktif Anda pada Pusat PPM.
            </p>

            <div className="flex flex-col gap-3.5">
              <Link
                href="/login"
                id="gateway-login-btn"
                className="group w-full rounded-2xl bg-[#0B1628] hover:bg-[#152847] px-5 py-4 min-h-[68px] flex items-center justify-between gap-4 transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1628] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F9FC]"
              >
                <div className="min-w-0 text-left">
                  <span className="block text-[15px] font-semibold text-white leading-snug">
                    Masuk ke Portal
                  </span>
                  <span className="block text-[12.5px] text-[#94A3B8] mt-0.5 leading-snug">
                    Gunakan NIP atau email dinas Poltek SSN
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className="w-9 h-9 bg-white/10 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-200 ease-out group-hover:bg-white/15"
                >
                  <ArrowUpRight
                    strokeWidth={1.5}
                    className="w-[18px] h-[18px] text-white transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  />
                </span>
              </Link>

              <Link
                href="/register"
                id="gateway-register-btn"
                className="group w-full rounded-2xl bg-[#FFFFFF] border border-[#CBD5E1] hover:border-[#0B1628] hover:bg-slate-50/70 px-5 py-4 min-h-[68px] flex items-center justify-between gap-4 transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1628] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F7F9FC]"
              >
                <div className="min-w-0 text-left">
                  <span className="block text-[15px] font-semibold text-[#0F172A] leading-snug">
                    Aktivasi Akun Dosen
                  </span>
                  <span className="block text-[12.5px] text-[#64748B] mt-0.5 leading-snug">
                    Verifikasi NIP &amp; email dinas terhadap Master Pegawai
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className="w-9 h-9 bg-slate-100 group-hover:bg-slate-200/70 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-200 ease-out"
                >
                  <UserPlus
                    strokeWidth={1.5}
                    className="w-[18px] h-[18px] text-[#0F172A] transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  />
                </span>
              </Link>
            </div>
          </div>

          <div className="w-full max-w-[420px] mx-auto pt-6 lg:pt-0 text-left">
            <p className="font-mono text-[11px] tracking-[0.14em] uppercase text-[#94A3B8]">
              KHUSUS SIVITAS AKADEMIKA POLTEK SSN • PUSAT PPM
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
