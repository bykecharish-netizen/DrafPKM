'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import LoginForm from '@/components/auth/LoginForm';
import RegisterForm from '@/components/auth/RegisterForm';
import { withBasePath } from '@/lib/utils/basePath';

type AuthTab = 'login' | 'register';

export default function GatewayLanding() {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [tabNonce, setTabNonce] = useState(0);
  const [prefillNip, setPrefillNip] = useState('');

  const switchTab = (nextTab: AuthTab, nipValue = '') => {
    setPrefillNip(nipValue);
    setActiveTab(nextTab);
    setTabNonce((prev) => prev + 1);
  };

  return (
    <div className="min-h-screen w-full ledger-dot-bg text-[#161615] font-sans antialiased selection:bg-[#F3B72B] selection:text-[#161615]">
      <main className="max-w-5xl mx-auto px-6 py-10 flex items-center min-h-screen">
        <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
          {/* Kolom Kiri: Identitas Institusi & Konteks Sistem */}
          <section aria-labelledby="gateway-hero-title" className="space-y-6">
            <header className="animate-gateway-reveal flex items-center gap-3.5">
              <div className="w-12 h-12 bg-white border-2 border-[#161615] rounded-lg p-1 shadow-[3px_3px_0px_#161615] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_#161615] transition-all duration-200 flex items-center justify-center shrink-0">
                <Image
                  src={withBasePath('/images/logo-poltekssn.png')}
                  alt="Logo Resmi Politeknik Siber dan Sandi Negara"
                  width={44}
                  height={44}
                  preload
                  className="w-11 h-11 object-contain"
                />
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-extrabold text-[#161615] tracking-tight leading-tight">
                  POLITEKNIK SIBER DAN SANDI NEGARA
                </p>
                <p className="text-xs sm:text-[13px] font-medium text-[#4A4945] leading-snug mt-0.5">
                  Pusat Penelitian dan Pengabdian Masyarakat (PPM)
                </p>
              </div>
            </header>

            <div className="animate-gateway-delay-1 space-y-3">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-white border-2 border-[#161615] rounded-md shadow-[2px_2px_0px_#161615]">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E04F16] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E04F16]" />
                </span>
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#161615]">
                  PORTAL AKADEMIK AKTIF
                </span>
              </div>

              <h1
                id="gateway-hero-title"
                className="text-3xl sm:text-4xl font-extrabold text-[#161615] tracking-tight leading-[1.1]"
              >
                SIM-PKM POLTEK SSN
              </h1>

              <p className="text-base sm:text-lg font-bold text-[#161615]/90 leading-snug">
                Sistem Informasi Manajemen Penelitian &amp; Pengabdian Masyarakat
              </p>

              <p className="text-sm text-[#4A4945] leading-relaxed max-w-md">
                Portal terpadu pengajuan proposal, penelaahan, penetapan, dan pelaporan kegiatan
                penelitian serta pengabdian kepada masyarakat di Politeknik Siber dan Sandi Negara.
              </p>
            </div>

            <footer className="animate-gateway-delay-2 border-t border-[#161615]/20 pt-4 space-y-1 text-xs text-[#4A4945]">
              <p className="font-semibold text-[#161615]">
                &copy; {new Date().getFullYear()} Pusat PPM Politeknik Siber dan Sandi Negara
              </p>
              <p>
                Kendala akses atau aktivasi akun? Hubungi Admin PPM:{' '}
                <span className="font-mono font-semibold text-[#161615]">
                  admin.umum.ppm@poltekssn.ac.id
                </span>
              </p>
            </footer>
          </section>

          {/* Kolom Kanan: Kartu Autentikasi Neo-Brutalist */}
          <section aria-label="Panel Masuk dan Aktivasi Akun" className="w-full animate-gateway-delay-1">
            <div className="bg-white border-2 border-[#161615] rounded-xl p-6 sm:p-8 shadow-[6px_6px_0px_#161615] space-y-6">
              {/* Segmented Tab Switcher dengan Sliding Pill */}
              <div
                role="tablist"
                aria-label="Pilih mode autentikasi"
                className="relative grid grid-cols-2 p-1.5 bg-[#F6F3EB] border-2 border-[#161615] rounded-lg"
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc(50%-6px)] bg-[#F3B72B] border-2 border-[#161615] rounded-md shadow-[2px_2px_0px_#161615] transition-transform duration-200 ease-out ${
                    activeTab === 'register' ? 'translate-x-full' : 'translate-x-0'
                  }`}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`relative z-10 py-2.5 px-3 text-xs sm:text-[13px] tracking-tight rounded-md transition-colors duration-200 cursor-pointer ${
                    activeTab === 'login'
                      ? 'text-[#161615] font-extrabold'
                      : 'text-[#4A4945] font-bold hover:text-[#161615]'
                  }`}
                >
                  MASUK AKUN
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'register'}
                  onClick={() => switchTab('register')}
                  className={`relative z-10 py-2.5 px-3 text-xs sm:text-[13px] tracking-tight rounded-md transition-colors duration-200 cursor-pointer ${
                    activeTab === 'register'
                      ? 'text-[#161615] font-extrabold'
                      : 'text-[#4A4945] font-bold hover:text-[#161615]'
                  }`}
                >
                  AKTIVASI AKUN
                </button>
              </div>

              <div key={`${activeTab}-${tabNonce}`} className="animate-tab-panel">
                {activeTab === 'login' ? (
                  <LoginForm
                    embedded
                    initialIdentifier={prefillNip}
                    onSwitchToRegister={() => switchTab('register')}
                  />
                ) : (
                  <RegisterForm
                    embedded
                    onSwitchToLogin={(registeredNip) => switchTab('login', registeredNip || '')}
                  />
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
