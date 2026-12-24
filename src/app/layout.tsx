import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SIM-PPM Poltek SSN — Sistem Informasi Manajemen Penelitian & Pengabdian',
  description:
    'Sistem Informasi Manajemen Penelitian dan Pengabdian kepada Masyarakat Politeknik Siber dan Sandi Negara',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`h-full antialiased ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-full font-sans antialiased text-slate-800 selection:bg-[#F3B72B] selection:text-[#161615] bg-[#F6F3EB] relative">
        {children}
      </body>
    </html>
  );
}
