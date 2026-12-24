import type {
  GuideDocument,
  KegiatanSchemeItem,
  TimelinePhase,
} from '@/types/portal';

export const PRODI_OPTIONS = [
  'Rekayasa Kriptografi',
  'Rekayasa Keamanan Siber',
  'Rekayasa Perangkat Keras Kriptografi',
  'Pusat PPM',
] as const;

export const KELOMPOK_KEILMUAN_OPTIONS = [
  'Kriptografi Terapan',
  'Keamanan Jaringan & Sistem',
  'Hardware Security & Embedded Systems',
  'Forensik Digital & Analisis Malware',
  'Manajemen Pertahanan Siber',
  'Tata Kelola & Penjaminan Mutu',
] as const;

export const KEGIATAN_SCHEMES: KegiatanSchemeItem[] = [
  {
    code: 'PENELITIAN',
    title: 'Penelitian Sivitas Akademika',
    adminDocLabel: 'Surat Perintah (Sprin)',
    focus: 'Riset Dasar, Terapan, & Keamanan Siber sesuai RIP Poltek SSN',
  },
  {
    code: 'PENGABDIAN_MASYARAKAT',
    title: 'Pengabdian kepada Masyarakat (PkM)',
    adminDocLabel: 'Keputusan Direktur (Kepdir)',
    focus: 'Penerapan Iptek, Literasi Sandi, & Pendampingan Mitra sesuai RIPKM',
  },
];

export const TIMELINE_PHASES: TimelinePhase[] = [
  {
    step: '01',
    title: 'Pengajuan, Validasi RIP/RIPKM, & Kelengkapan',
    sla: 'Cek berkas 30 menit',
    description:
      'Pemohon melampirkan izin prinsip atasan, Kaprodi memvalidasi tema RIP/RIPKM, dan Staf Data PPM memeriksa kelengkapan & nomor proposal.',
    actors: 'Pemohon • Kaprodi • Staf Data PPM',
  },
  {
    step: '02',
    title: 'Pemeriksaan Anggaran POK & Penunjukan 3 Pereviu',
    sla: 'Penunjukan 3 Pereviu Internal',
    description:
      'Sekretaris PPM memverifikasi ketersediaan POK PPM, kemudian Kepala Pusat PPM menyetujui & menunjuk tepat 3 Pereviu Internal bebas CoI.',
    actors: 'Sekretaris PPM • Kapus PPM',
  },
  {
    step: '03',
    title: 'Penilaian Proposal, Revisi, & Verifikasi Revisi',
    sla: 'Reviu 10 hari • Revisi 3 hari • Cek 1 hari',
    description:
      'Tiga pereviu mengisi Form Penilaian secara anonim (blind review), Sekretaris PPM mengoordinasikan hasil, dan Pemohon menindaklanjuti revisi.',
    actors: '3 Pereviu • Sekretaris PPM • Pemohon',
  },
  {
    step: '04',
    title: 'Nota Dinas Pengantar & Disposisi Direktur',
    sla: 'Draf Nota Dinas 180 menit • Disposisi 1 hari',
    description:
      'Admin Umum PPM menyusun Nota Dinas Pengantar, Kapus PPM memeriksa & TTE, lalu disampaikan ke Direktur untuk disposisi persetujuan.',
    actors: 'Admin Umum PPM • Kapus PPM • Direktur',
  },
  {
    step: '05',
    title: 'Penerbitan Sprin/Kepdir & Pelaksanaan',
    sla: 'Pelaksanaan 180 hari kalender',
    description:
      'Admin Umum PPM menyusun Surat Perintah (Penelitian) atau Kepdir (PkM), diperiksa Kapus PPM, dan disahkan Direktur.',
    actors: 'Admin Umum PPM • Kapus PPM • Direktur',
  },
  {
    step: '06',
    title: 'Penyerahan Laporan Akhir & Pengarsipan PPM',
    sla: 'Laporan 2 hari • Arsip 15 menit',
    description:
      'Pemohon menyerahkan laporan akhir setelah selesai pelaksanaan dan Staf Data PPM mengarsipkan dokumen final ke database PPM.',
    actors: 'Pemohon • Staf Data PPM',
  },
];

export const OFFICIAL_GUIDES: GuideDocument[] = [
  {
    id: 'guide-main',
    code: 'SOP-28/PS/09/2026',
    title: 'Pedoman Pengajuan Proposal Penelitian & PkM Poltek SSN',
    meta: 'Format PDF • Acuan SOP 28/PS/09/2026 • Pusat PPM',
    href: '/docs/panduan-pkm-2026.pdf',
    filename: 'Pedoman-SOP-PPM-Poltek-SSN-2026.pdf',
  },
  {
    id: 'guide-approval',
    code: 'FORMAT-ADMINISTRASI',
    title: 'Template Izin Prinsip & Pengesahan Proposal PPM',
    meta: 'Format PDF • Kelengkapan Administrasi Usulan',
    href: '/docs/template-pengesahan-pkm-2026.pdf',
    filename: 'Template-Pengesahan-PPM-Poltek-SSN-2026.pdf',
  },
  {
    id: 'guide-rubric',
    code: 'FORM-PENILAIAN',
    title: 'Rubrik Form Penilaian Proposal Pereviu Internal',
    meta: 'Format PDF • Acuan Penilaian Substansi, Metodologi, & Luaran',
    href: '/docs/rubrik-penilaian-reviewer-2026.pdf',
    filename: 'Rubrik-Penilaian-Pereviu-PPM-2026.pdf',
  },
];
