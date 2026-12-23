import {
  PrismaClient,
  Role,
  VerificationStatus,
  AvailabilityStatus,
  JenisKegiatan,
  JenisDokumenAdministrasi,
  StatusAnggaranPok,
  ProposalPhase,
  ProposalStatus,
  RevisionVerificationStatus,
} from '@prisma/client';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { hashPassword } from '../src/lib/auth/password';
import { sanitizePdfMetadata } from '../src/services/documentService';

const prisma = new PrismaClient();

async function buildAndStoreSeedPdf(params: {
  uuid: string;
  folder: 'proposals' | 'reports';
  nomorProposal: string;
  judul: string;
  prodi: string;
  authorLabel: string;
  jenisKegiatan: string;
  includeAuthorInContent?: boolean;
}): Promise<string> {
  const fileName = `doc-${params.uuid}.pdf`;
  const fileUrl = `/uploads/${params.folder}/${fileName}`;

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawText('POLITEKNIK SIBER DAN SANDI NEGARA', {
    x: 50,
    y: 780,
    size: 13,
    font: fontBold,
    color: rgb(0.04, 0.12, 0.29),
  });
  page.drawText('PUSAT PENELITIAN DAN PENGABDIAN KEPADA MASYARAKAT (PPM)', {
    x: 50,
    y: 760,
    size: 10,
    font: fontBold,
    color: rgb(0.06, 0.46, 0.43),
  });
  page.drawText(`Dokumen Resmi SIM-PPM (${params.folder === 'reports' ? 'Laporan Akhir' : 'Usulan Proposal'})`, {
    x: 50,
    y: 725,
    size: 11,
    font: fontBold,
  });
  page.drawText(`Nomor: ${params.nomorProposal}`, { x: 50, y: 695, size: 10, font: fontRegular });
  page.drawText(`Jenis Kegiatan: ${params.jenisKegiatan}`, { x: 50, y: 677, size: 10, font: fontRegular });
  page.drawText(`Program Studi: ${params.prodi}`, { x: 50, y: 659, size: 10, font: fontRegular });
  page.drawText(
    `Pengusul: ${params.includeAuthorInContent === false ? '[PENELAAHAN ANONIM - BLIND REVIEW]' : params.authorLabel}`,
    { x: 50, y: 641, size: 10, font: fontRegular }
  );
  page.drawText(`Judul: ${params.judul.slice(0, 85)}`, { x: 50, y: 610, size: 10, font: fontRegular });
  if (params.judul.length > 85) {
    page.drawText(params.judul.slice(85, 170), { x: 50, y: 594, size: 10, font: fontRegular });
  }
  page.drawText('Dokumen ini dibuat sesuai SOP 28/PS/09/2026 Poltek SSN.', {
    x: 50,
    y: 545,
    size: 9,
    font: fontRegular,
    color: rgb(0.3, 0.35, 0.42),
  });

  if (params.includeAuthorInContent !== false) {
    pdfDoc.setTitle(params.judul);
    pdfDoc.setAuthor(params.authorLabel);
    pdfDoc.setSubject(params.nomorProposal);
  }

  const rawBytes = Buffer.from(await pdfDoc.save());
  const finalBytes =
    params.includeAuthorInContent === false ? await sanitizePdfMetadata(rawBytes) : rawBytes;

  await prisma.storedFile.upsert({
    where: { fileUrl },
    update: {
      fileName,
      mimeType: 'application/pdf',
      sizeBytes: finalBytes.byteLength,
      content: Uint8Array.from(finalBytes),
    },
    create: {
      fileUrl,
      fileName,
      mimeType: 'application/pdf',
      sizeBytes: finalBytes.byteLength,
      content: Uint8Array.from(finalBytes),
    },
  });

  return fileUrl;
}

// Password demo dummy >= 12 karakter (dapat dioverride via env SEED_DEMO_PASSWORD)
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'PoltekSSN#Ppm2026!';

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

interface MasterPegawaiSeed {
  nip: string;
  email: string;
  namaLengkap: string;
  gelar?: string | null;
  prodi?: string | null;
  jabatan: string;
  kelompokKeilmuan?: string | null;
  isDosen: boolean;
  statusAktif: boolean;
}

interface UserSeedSpec {
  nip: string;
  noHp: string;
  availabilityStatus?: AvailabilityStatus;
  roles: Array<{
    role: Role;
    assignedByKey?: string;
    skPenunjukan?: string | null;
  }>;
}

async function upsertUserWithRoles(
  spec: UserSeedSpec,
  pegawai: MasterPegawaiSeed,
  sharedPasswordHash: string,
  resolvedUsersByNip: Record<string, { id: string }>
) {
  const user = await prisma.user.upsert({
    where: { nip: spec.nip },
    update: {
      email: pegawai.email,
      namaLengkap: pegawai.namaLengkap,
      gelar: pegawai.gelar ?? null,
      jabatan: pegawai.jabatan,
      prodi: pegawai.prodi ?? null,
      kelompokKeilmuan: pegawai.kelompokKeilmuan ?? null,
      noHp: spec.noHp,
      isActive: true,
      verificationStatus: VerificationStatus.VERIFIED,
      availabilityStatus: spec.availabilityStatus ?? AvailabilityStatus.AKTIF,
    },
    create: {
      nip: spec.nip,
      email: pegawai.email,
      passwordHash: sharedPasswordHash,
      namaLengkap: pegawai.namaLengkap,
      gelar: pegawai.gelar ?? null,
      jabatan: pegawai.jabatan,
      prodi: pegawai.prodi ?? null,
      kelompokKeilmuan: pegawai.kelompokKeilmuan ?? null,
      noHp: spec.noHp,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      verificationStatus: VerificationStatus.VERIFIED,
      availabilityStatus: spec.availabilityStatus ?? AvailabilityStatus.AKTIF,
    },
  });

  for (const roleCfg of spec.roles) {
    const assignerId = roleCfg.assignedByKey
      ? resolvedUsersByNip[roleCfg.assignedByKey]?.id ?? null
      : null;

    await prisma.userRole.upsert({
      where: {
        userId_role: {
          userId: user.id,
          role: roleCfg.role,
        },
      },
      update: {
        isActive: true,
        assignedBy: assignerId,
        skPenunjukan: roleCfg.skPenunjukan ?? null,
      },
      create: {
        userId: user.id,
        role: roleCfg.role,
        isActive: true,
        assignedBy: assignerId,
        skPenunjukan: roleCfg.skPenunjukan ?? null,
      },
    });
  }

  resolvedUsersByNip[spec.nip] = user;
  return user;
}

async function main() {
  // ASVS v5.0.0-6.3.2: Cegah eksekusi tidak sengaja seeding akun demo pada lingkungan produksi
  if (process.env.NODE_ENV === 'production') {
    if (process.env.ALLOW_PRODUCTION_SEED !== 'true') {
      throw new Error(
        'Seeding akun demo diblokir pada NODE_ENV=production. Tetapkan ALLOW_PRODUCTION_SEED=true dan SEED_DEMO_PASSWORD yang kuat secara eksplisit jika benar-benar diperlukan.'
      );
    }
    if (!process.env.SEED_DEMO_PASSWORD || process.env.SEED_DEMO_PASSWORD.length < 15) {
      throw new Error(
        'Pada mode produksi, SEED_DEMO_PASSWORD wajib diisi secara eksplisit minimal 15 karakter (tanpa kata sandi bawaan).'
      );
    }
  }

  console.log('🌱 Memulai seeding basis data SIM-PPM Poltek SSN (SOP 28/PS/09/2026)...');

  // Hash password demo standar ASVS L1 (>= 12 karakter) memakai modul password.ts
  const demoPasswordHash = await hashPassword(DEMO_PASSWORD);

  // 1. Seed Referensi MasterPegawai (Sumber kebenaran identitas registrasi V1 & V2)
  const masterPegawaiData: MasterPegawaiSeed[] = [
    {
      nip: '197205201998031001',
      email: 'hendra.kusuma@poltekssn.ac.id',
      namaLengkap: 'Marsekal Pertama TNI Hendra Kusuma',
      gelar: 'S.Sos., M.Si.',
      prodi: 'Poltek SSN',
      jabatan: 'Direktur Politeknik Siber dan Sandi Negara',
      kelompokKeilmuan: 'Manajemen Pertahanan Siber',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '197801012003121002',
      email: 'ahmad.dahlan@poltekssn.ac.id',
      namaLengkap: 'Dr. Ir. Ahmad Dahlan',
      gelar: 'M.T.',
      prodi: 'Pusat PPM',
      jabatan: 'Kepala Pusat Penelitian dan Pengabdian kepada Masyarakat',
      kelompokKeilmuan: 'Keamanan Jaringan & Sistem',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198609182011012003',
      email: 'dewi.anggraini@poltekssn.ac.id',
      namaLengkap: 'Dr. Dewi Anggraini',
      gelar: 'S.E., M.M.',
      prodi: 'Rekayasa Kriptografi',
      jabatan: 'Dosen / Sekretaris Pusat PPM',
      kelompokKeilmuan: 'Tata Kelola & Penjaminan Mutu',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198503152010121001',
      email: 'budi.santoso@poltekssn.ac.id',
      namaLengkap: 'Dr. Budi Santoso',
      gelar: 'S.ST., M.Kom., Ph.D.',
      prodi: 'Rekayasa Kriptografi',
      jabatan: 'Ketua Program Studi Rekayasa Kriptografi',
      kelompokKeilmuan: 'Kriptografi Terapan',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198304212009122001',
      email: 'ratna.wijaya@poltekssn.ac.id',
      namaLengkap: 'Dr. Ratna Wijaya',
      gelar: 'S.ST., M.T.',
      prodi: 'Rekayasa Keamanan Siber',
      jabatan: 'Ketua Program Studi Rekayasa Keamanan Siber',
      kelompokKeilmuan: 'Keamanan Jaringan & Sistem',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '199305102016031004',
      email: 'staf.data.ppm@poltekssn.ac.id',
      namaLengkap: 'Andi Kurniawan',
      gelar: 'S.ST.',
      prodi: 'Pusat PPM',
      jabatan: 'Pengolah Data dan Informasi Pusat PPM',
      kelompokKeilmuan: 'Administrasi Sistem Informasi',
      isDosen: false,
      statusAktif: true,
    },
    {
      nip: '199208142015031003',
      email: 'admin.umum.ppm@poltekssn.ac.id',
      namaLengkap: 'Rian Pratama',
      gelar: 'S.Kom.',
      prodi: 'Pusat PPM',
      jabatan: 'Pengadministrasi Umum Pusat PPM',
      kelompokKeilmuan: 'Administrasi Persuratan & Tata Usaha',
      isDosen: false,
      statusAktif: true,
    },
    {
      nip: '198207102008122001',
      email: 'siti.aminah@poltekssn.ac.id',
      namaLengkap: 'Dr. Siti Aminah',
      gelar: 'S.Si., M.Sc.',
      prodi: 'Rekayasa Perangkat Keras Kriptografi',
      jabatan: 'Lektor / Pereviu Internal PPM',
      kelompokKeilmuan: 'Hardware Security & Embedded Systems',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198811252014021002',
      email: 'dedi.gunawan@poltekssn.ac.id',
      namaLengkap: 'Dedi Gunawan',
      gelar: 'S.T., M.Eng.',
      prodi: 'Rekayasa Keamanan Siber',
      jabatan: 'Lektor / Pereviu Internal PPM',
      kelompokKeilmuan: 'Forensik Digital & Analisis Malware',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198109222006041003',
      email: 'teguh.prakoso@poltekssn.ac.id',
      namaLengkap: 'Dr. Teguh Prakoso',
      gelar: 'S.Si., M.T.',
      prodi: 'Rekayasa Kriptografi',
      jabatan: 'Lektor Kepala / Pereviu Internal PPM',
      kelompokKeilmuan: 'Kriptografi Terapan',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198406152010121008',
      email: 'hendro.susilo@poltekssn.ac.id',
      namaLengkap: 'Dr. Hendro Susilo',
      gelar: 'S.ST., M.Kom.',
      prodi: 'Rekayasa Kriptografi',
      jabatan: 'Lektor (Tugas Belajar S3)',
      kelompokKeilmuan: 'Kriptografi Terapan',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '198901012015011099',
      email: 'farhan.prasetyo@poltekssn.ac.id',
      namaLengkap: 'Farhan Prasetyo',
      gelar: 'S.ST., M.T.',
      prodi: 'Rekayasa Keamanan Siber',
      jabatan: 'Asisten Ahli / Dosen Pengusul',
      kelompokKeilmuan: 'Forensik Digital & Analisis Malware',
      isDosen: true,
      statusAktif: true,
    },
    {
      nip: '199004122017031005',
      email: 'reza.firmansyah@poltekssn.ac.id',
      namaLengkap: 'Dr. Reza Firmansyah',
      gelar: 'S.ST., M.T.',
      prodi: 'Rekayasa Kriptografi',
      jabatan: 'Lektor / Dosen Pengusul',
      kelompokKeilmuan: 'Kriptografi Terapan',
      isDosen: true,
      statusAktif: true,
    },
    // Pegawai aktif terdaftar di MasterPegawai namun belum registrasi akun User (untuk uji alur registrasi)
    {
      nip: '199103052018021007',
      email: 'maya.kusuma@poltekssn.ac.id',
      namaLengkap: 'Dr. Maya Kusuma',
      gelar: 'S.Kom., M.Sc.',
      prodi: 'Rekayasa Keamanan Siber',
      jabatan: 'Asisten Ahli',
      kelompokKeilmuan: 'Keamanan Jaringan & Sistem',
      isDosen: true,
      statusAktif: true,
    },
  ];

  const masterByNip: Record<string, MasterPegawaiSeed> = {};
  for (const peg of masterPegawaiData) {
    masterByNip[peg.nip] = peg;
    await prisma.masterPegawai.upsert({
      where: { nip: peg.nip },
      update: {
        email: peg.email,
        namaLengkap: peg.namaLengkap,
        gelar: peg.gelar ?? null,
        prodi: peg.prodi ?? null,
        jabatan: peg.jabatan,
        kelompokKeilmuan: peg.kelompokKeilmuan ?? null,
        isDosen: peg.isDosen,
        statusAktif: peg.statusAktif,
      },
      create: {
        nip: peg.nip,
        email: peg.email,
        namaLengkap: peg.namaLengkap,
        gelar: peg.gelar ?? null,
        prodi: peg.prodi ?? null,
        jabatan: peg.jabatan,
        kelompokKeilmuan: peg.kelompokKeilmuan ?? null,
        isDosen: peg.isDosen,
        statusAktif: peg.statusAktif,
      },
    });
  }
  console.log(`✅ MasterPegawai disemai secara idempoten (${masterPegawaiData.length} entitas).`);

  // 2. Seed Pengguna & Relasi Multi-Peran (8 Peran SOP)
  const resolvedUsers: Record<string, { id: string }> = {};
  const direkturNip = '197205201998031001';

  const userSpecs: UserSeedSpec[] = [
    // Direktur harus disemai lebih dahulu agar id-nya bisa direferensikan oleh assignedBy
    {
      nip: direkturNip,
      noHp: '081234567892',
      roles: [{ role: Role.DIREKTUR }],
    },
    // Kepala Pusat PPM
    {
      nip: '197801012003121002',
      noHp: '081234567891',
      roles: [{ role: Role.KAPUS_PPM }],
    },
    // Staf Pengolah Data & Informasi PPM
    {
      nip: '199305102016031004',
      noHp: '081234567899',
      roles: [{ role: Role.STAF_DATA_PPM }],
    },
    // Pengadministrasi Umum PPM
    {
      nip: '199208142015031003',
      noHp: '081234567893',
      roles: [{ role: Role.ADMIN_UMUM_PPM }],
    },
    // Akun Multi-Peran 1: PEMOHON + SEKRETARIS_PPM (ditunjuk Direktur dengan SK Penunjukan)
    {
      nip: '198609182011012003',
      noHp: '081234567800',
      roles: [
        { role: Role.PEMOHON },
        {
          role: Role.SEKRETARIS_PPM,
          assignedByKey: direkturNip,
          skPenunjukan: 'SK-DIR/014/IX/2026',
        },
      ],
    },
    // Akun Multi-Peran 2a: PEMOHON + KAPRODI (Rekayasa Kriptografi)
    {
      nip: '198503152010121001',
      noHp: '081234567890',
      roles: [{ role: Role.PEMOHON }, { role: Role.KAPRODI }],
    },
    // Akun Multi-Peran 2b: PEMOHON + KAPRODI (Rekayasa Keamanan Siber)
    {
      nip: '198304212009122001',
      noHp: '081234567898',
      roles: [{ role: Role.PEMOHON }, { role: Role.KAPRODI }],
    },
    // Akun Multi-Peran 3a (Reviewer 1): PEMOHON + REVIEWER (ditunjuk Direktur)
    {
      nip: '198207102008122001',
      noHp: '081234567894',
      roles: [
        { role: Role.PEMOHON },
        {
          role: Role.REVIEWER,
          assignedByKey: direkturNip,
          skPenunjukan: 'SK-DIR/015/IX/2026',
        },
      ],
    },
    // Akun Multi-Peran 3b (Reviewer 2): PEMOHON + REVIEWER (ditunjuk Direktur)
    {
      nip: '198811252014021002',
      noHp: '081234567895',
      roles: [
        { role: Role.PEMOHON },
        {
          role: Role.REVIEWER,
          assignedByKey: direkturNip,
          skPenunjukan: 'SK-DIR/015/IX/2026',
        },
      ],
    },
    // Akun Multi-Peran 3c (Reviewer 3): PEMOHON + REVIEWER (ditunjuk Direktur)
    {
      nip: '198109222006041003',
      noHp: '081234567802',
      roles: [
        { role: Role.PEMOHON },
        {
          role: Role.REVIEWER,
          assignedByKey: direkturNip,
          skPenunjukan: 'SK-DIR/015/IX/2026',
        },
      ],
    },
    // Reviewer 4 (Tugas Belajar - untuk verifikasi filter ketersediaan reviewer)
    {
      nip: '198406152010121008',
      noHp: '081234567801',
      availabilityStatus: AvailabilityStatus.TUGAS_BELAJAR,
      roles: [
        { role: Role.PEMOHON },
        {
          role: Role.REVIEWER,
          assignedByKey: direkturNip,
          skPenunjukan: 'SK-DIR/015/IX/2026',
        },
      ],
    },
    // Dosen Pemohon Murni 1
    {
      nip: '198901012015011099',
      noHp: '081234567803',
      roles: [{ role: Role.PEMOHON }],
    },
    // Dosen Pemohon Murni 2
    {
      nip: '199004122017031005',
      noHp: '081234567896',
      roles: [{ role: Role.PEMOHON }],
    },
  ];

  for (const spec of userSpecs) {
    await upsertUserWithRoles(spec, masterByNip[spec.nip], demoPasswordHash, resolvedUsers);
  }

  const direktur = resolvedUsers['197205201998031001'];
  const kapusPpm = resolvedUsers['197801012003121002'];
  const stafDataPpm = resolvedUsers['199305102016031004'];
  const adminUmumPpm = resolvedUsers['199208142015031003'];
  const sekretarisPpm = resolvedUsers['198609182011012003'];
  const kaprodiRk = resolvedUsers['198503152010121001'];
  const reviewer1 = resolvedUsers['198207102008122001'];
  const reviewer2 = resolvedUsers['198811252014021002'];
  const reviewer3 = resolvedUsers['198109222006041003'];
  const pemohonRks = resolvedUsers['198901012015011099'];
  const pemohonRk = resolvedUsers['199004122017031005'];

  console.log('✅ Akun pengguna (8 peran SOP + >= 3 Reviewer + >= 3 Multi-Peran) berhasil disemai.');

  const baseNow = new Date('2026-09-15T08:00:00Z');

  // Siapkan berkas PDF persisten (asli + versi blind review bersih metadata) di tabel stored_files
  const prop1FileUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000001',
    folder: 'proposals',
    nomorProposal: 'PRP-PEN-2026-001',
    judul:
      'Implementasi Skema Enkripsi Homomorfik pada Protokol Pertukaran Kunci Berbasis Kisi (Lattice-Based Cryptography)',
    prodi: 'Rekayasa Kriptografi',
    authorLabel: 'Dr. Reza Firmansyah, S.ST., M.T. (NIP 199004122017031005)',
    jenisKegiatan: 'PENELITIAN',
    includeAuthorInContent: true,
  });
  const prop1SanitizedUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000101',
    folder: 'proposals',
    nomorProposal: 'PRP-PEN-2026-001',
    judul:
      'Implementasi Skema Enkripsi Homomorfik pada Protokol Pertukaran Kunci Berbasis Kisi (Lattice-Based Cryptography)',
    prodi: 'Rekayasa Kriptografi',
    authorLabel: 'Anonim',
    jenisKegiatan: 'PENELITIAN',
    includeAuthorInContent: false,
  });

  // 3. Proposal 1 (PENELITIAN): Fase 3 DALAM_PROSES_REVIU (tepat 3 Pereviu Internal, SLA 10 hari)
  const proposal1 = await prisma.proposal.upsert({
    where: { nomorProposal: 'PRP-PEN-2026-001' },
    update: {
      fileUrl: prop1FileUrl,
      sanitizedFileUrl: prop1SanitizedUrl,
    },
    create: {
      nomorProposal: 'PRP-PEN-2026-001',
      judul:
        'Implementasi Skema Enkripsi Homomorfik pada Protokol Pertukaran Kunci Berbasis Kisi (Lattice-Based Cryptography)',
      jenisKegiatan: JenisKegiatan.PENELITIAN,
      skema: 'Penelitian Terapan Internal Poltek SSN',
      tahunAnggaran: 2026,
      fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
      status: ProposalStatus.DALAM_PROSES_REVIU,
      pemohonId: pemohonRk.id,
      prodi: 'Rekayasa Kriptografi',
      kelompokKeilmuan: 'Kriptografi Terapan',
      fileUrl: prop1FileUrl,
      sanitizedFileUrl: prop1SanitizedUrl,
      izinPrinsipAtasan: true,
      izinPrinsipNomor: 'IP-RK/021/IX/2026',
      kesesuaianRipRipkm: true,
      catatanKaprodi: 'Tema selaras dengan RIP Poltek SSN bidang Kriptografi Pasca-Kuantum.',
      kelengkapanBerkasValid: true,
      catatanKelengkapan: 'Seluruh dokumen administrasi awal dan RAB lengkap.',
      statusAnggaranPok: StatusAnggaranPok.TERSEDIA,
      paguAnggaran: 45000000,
      catatanAnggaranPok: 'Tersedia pada MAK 525119 POK Pusat PPM TA 2026.',
      slaReviuMulaiAt: baseNow,
      slaReviuBatasAt: addDays(baseNow, 10),
    },
  });

  // Anggota Proposal 1 (Dr. Budi Santoso ikut sebagai anggota -> uji CoI Guard jika ditinjau)
  await prisma.proposalMember.upsert({
    where: {
      proposalId_userId: {
        proposalId: proposal1.id,
        userId: kaprodiRk.id,
      },
    },
    update: {},
    create: {
      proposalId: proposal1.id,
      userId: kaprodiRk.id,
      peranTim: 'Anggota Peneliti',
    },
  });

  // Tepat 3 Pereviu Internal untuk Proposal 1
  const prop1Reviewers = [
    {
      reviewerId: reviewer1.id,
      slot: 1,
      skorSubstansi: 84,
      skorMetodologi: 82,
      skorLuaran: 80,
      skorTotal: 82.0,
      rekomendasiHasil: 'DITERIMA',
      catatanPenilaian:
        'Metodologi penelitian berbasis kisi sangat mutakhir. Perjelas parameter benchmark hardware.',
      isLocked: true,
      submittedAt: addDays(baseNow, 3),
    },
    {
      reviewerId: reviewer2.id,
      slot: 2,
      skorSubstansi: 80,
      skorMetodologi: 78,
      skorLuaran: 76,
      skorTotal: 78.2,
      rekomendasiHasil: 'DITERIMA',
      catatanPenilaian:
        'Kesesuaian roadmap penelitian prodi Kriptografi kuat dan target luaran jurnal SINTA 2 terukur.',
      isLocked: true,
      submittedAt: addDays(baseNow, 4),
    },
    {
      reviewerId: reviewer3.id,
      slot: 3,
      skorSubstansi: null,
      skorMetodologi: null,
      skorLuaran: null,
      skorTotal: null,
      rekomendasiHasil: null,
      catatanPenilaian: null,
      isLocked: false,
      submittedAt: null,
    },
  ];

  for (const rev of prop1Reviewers) {
    await prisma.proposalReviewer.upsert({
      where: {
        proposalId_reviewerId: {
          proposalId: proposal1.id,
          reviewerId: rev.reviewerId,
        },
      },
      update: {},
      create: {
        proposalId: proposal1.id,
        reviewerId: rev.reviewerId,
        reviewerSlot: rev.slot,
        skPenunjukan: 'SK-DIR/015/IX/2026',
        skorSubstansi: rev.skorSubstansi,
        skorMetodologi: rev.skorMetodologi,
        skorLuaran: rev.skorLuaran,
        skorTotal: rev.skorTotal,
        rekomendasiHasil: rev.rekomendasiHasil,
        catatanPenilaian: rev.catatanPenilaian,
        formPenilaianPayload: rev.skorTotal
          ? {
              kriteriaSubstansi: rev.skorSubstansi,
              kriteriaMetodologi: rev.skorMetodologi,
              kriteriaLuaran: rev.skorLuaran,
            }
          : undefined,
        isLocked: rev.isLocked,
        submittedAt: rev.submittedAt,
        statusVerifikasiRevisi: RevisionVerificationStatus.BELUM_DIVERIFIKASI,
      },
    });
  }

  const prop2FileUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000002',
    folder: 'proposals',
    nomorProposal: 'PRP-PKM-2026-002',
    judul:
      'Pendampingan Keamanan Infrastruktur Siber dan Literasi Sandi pada Pemerintah Desa Digital Kabupaten Bogor',
    prodi: 'Rekayasa Keamanan Siber',
    authorLabel: 'Farhan Prasetyo, S.ST., M.T. (NIP 198901012015011099)',
    jenisKegiatan: 'PENGABDIAN_MASYARAKAT',
    includeAuthorInContent: true,
  });
  const prop2SanitizedUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000102',
    folder: 'proposals',
    nomorProposal: 'PRP-PKM-2026-002',
    judul:
      'Pendampingan Keamanan Infrastruktur Siber dan Literasi Sandi pada Pemerintah Desa Digital Kabupaten Bogor',
    prodi: 'Rekayasa Keamanan Siber',
    authorLabel: 'Anonim',
    jenisKegiatan: 'PENGABDIAN_MASYARAKAT',
    includeAuthorInContent: false,
  });
  const prop2ReportUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000202',
    folder: 'reports',
    nomorProposal: 'PRP-PKM-2026-002',
    judul:
      'Laporan Akhir: Pendampingan Keamanan Infrastruktur Siber dan Literasi Sandi pada Pemerintah Desa Digital Kabupaten Bogor',
    prodi: 'Rekayasa Keamanan Siber',
    authorLabel: 'Farhan Prasetyo, S.ST., M.T. (NIP 198901012015011099)',
    jenisKegiatan: 'PENGABDIAN_MASYARAKAT',
    includeAuthorInContent: true,
  });

  // 4. Proposal 2 (PENGABDIAN_MASYARAKAT): Fase 6 DIARSIPKAN (dokumen akhir Kepdir)
  const proposal2 = await prisma.proposal.upsert({
    where: { nomorProposal: 'PRP-PKM-2026-002' },
    update: {
      fileUrl: prop2FileUrl,
      sanitizedFileUrl: prop2SanitizedUrl,
      laporanAkhirUrl: prop2ReportUrl,
    },
    create: {
      nomorProposal: 'PRP-PKM-2026-002',
      judul:
        'Pendampingan Keamanan Infrastruktur Siber dan Literasi Sandi pada Pemerintah Desa Digital Kabupaten Bogor',
      jenisKegiatan: JenisKegiatan.PENGABDIAN_MASYARAKAT,
      skema: 'PkM Kemitraan Masyarakat Poltek SSN',
      tahunAnggaran: 2026,
      fase: ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN,
      status: ProposalStatus.DIARSIPKAN,
      pemohonId: pemohonRks.id,
      prodi: 'Rekayasa Keamanan Siber',
      kelompokKeilmuan: 'Keamanan Jaringan & Sistem',
      fileUrl: prop2FileUrl,
      sanitizedFileUrl: prop2SanitizedUrl,
      laporanAkhirUrl: prop2ReportUrl,
      izinPrinsipAtasan: true,
      izinPrinsipNomor: 'IP-RKS/008/III/2026',
      kesesuaianRipRipkm: true,
      catatanKaprodi: 'Sesuai dengan RIPKM Poltek SSN klaster Penguatan Keamanan Siber Daerah.',
      kelengkapanBerkasValid: true,
      catatanKelengkapan: 'Berkas proposal dan surat kesediaan mitra desa lengkap.',
      statusAnggaranPok: StatusAnggaranPok.TERSEDIA,
      paguAnggaran: 30000000,
      catatanAnggaranPok: 'Didanai POK PkM TA 2026.',
      skorRataRata: 86.0,
      nomorNotaDinas: 'ND-PPM/010/2026',
      notaDinasUrl: 'https://storage.poltekssn.ac.id/admin/nd-ppm-010-2026.pdf',
      tteNotaDinasAt: new Date('2026-03-10T09:00:00Z'),
      disposisiDirekturCatatan: 'Disetujui untuk dilaksanakan sesuai jadwal POK.',
      disposisiDirekturAt: new Date('2026-03-12T10:30:00Z'),
      jenisDokumenAdministrasi: JenisDokumenAdministrasi.KEPUTUSAN_DIREKTUR,
      nomorDokumenAdministrasi: 'KEPDIR-PPM/012/2026',
      dokumenAdministrasiUrl: 'https://storage.poltekssn.ac.id/admin/kepdir-ppm-012-2026.pdf',
      pengesahanDirekturAt: new Date('2026-03-15T14:00:00Z'),
      slaReviuMulaiAt: new Date('2026-02-20T08:00:00Z'),
      slaReviuBatasAt: new Date('2026-03-02T08:00:00Z'),
      slaPelaksanaanMulaiAt: new Date('2026-03-16T00:00:00Z'),
      slaPelaksanaanBatasAt: new Date('2026-09-12T00:00:00Z'),
      slaLaporanMulaiAt: new Date('2026-09-12T00:00:00Z'),
      slaLaporanBatasAt: new Date('2026-09-14T00:00:00Z'),
      diarsipkanAt: new Date('2026-09-14T15:00:00Z'),
    },
  });

  const prop2ReviewerIds = [reviewer1.id, reviewer2.id, reviewer3.id];
  for (let i = 0; i < prop2ReviewerIds.length; i++) {
    await prisma.proposalReviewer.upsert({
      where: {
        proposalId_reviewerId: {
          proposalId: proposal2.id,
          reviewerId: prop2ReviewerIds[i],
        },
      },
      update: {},
      create: {
        proposalId: proposal2.id,
        reviewerId: prop2ReviewerIds[i],
        reviewerSlot: i + 1,
        skPenunjukan: 'SK-DIR/015/IX/2026',
        skorSubstansi: 86,
        skorMetodologi: 85,
        skorLuaran: 87,
        skorTotal: 86.0,
        rekomendasiHasil: 'DITERIMA',
        catatanPenilaian: 'Program pengabdian terukur dan berdampak langsung pada tata kelola keamanan desa.',
        isLocked: true,
        submittedAt: new Date('2026-03-01T11:00:00Z'),
        statusVerifikasiRevisi: RevisionVerificationStatus.DISETUJUI,
        catatanVerifikasiRevisi: 'Revisi minor jadwal kegiatan telah sesuai.',
        verifiedRevisiAt: new Date('2026-03-04T09:30:00Z'),
      },
    });
  }

  const prop3FileUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000003',
    folder: 'proposals',
    nomorProposal: 'PRP-PEN-2026-003',
    judul:
      'Analisis Ketahanan Implementasi Hardware Security Module Berbasis FPGA Terhadap Side-Channel DPA',
    prodi: 'Rekayasa Perangkat Keras Kriptografi',
    authorLabel: 'Dr. Siti Aminah, S.Si., M.Sc. (NIP 198207102008122001)',
    jenisKegiatan: 'PENELITIAN',
    includeAuthorInContent: true,
  });
  const prop3SanitizedUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000103',
    folder: 'proposals',
    nomorProposal: 'PRP-PEN-2026-003',
    judul:
      'Analisis Ketahanan Implementasi Hardware Security Module Berbasis FPGA Terhadap Side-Channel DPA',
    prodi: 'Rekayasa Perangkat Keras Kriptografi',
    authorLabel: 'Anonim',
    jenisKegiatan: 'PENELITIAN',
    includeAuthorInContent: false,
  });

  // 5. Proposal 3 (PENELITIAN): Fase 2 MENUNGGU_PENUNJUKAN_REVIEWER
  // Ketua = reviewer1 (Dr. Siti Aminah) untuk menguji CoI Guard agar reviewer1 dikecualikan saat Kapus menunjuk 3 pereviu!
  const proposal3 = await prisma.proposal.upsert({
    where: { nomorProposal: 'PRP-PEN-2026-003' },
    update: {
      fileUrl: prop3FileUrl,
      sanitizedFileUrl: prop3SanitizedUrl,
    },
    create: {
      nomorProposal: 'PRP-PEN-2026-003',
      judul:
        'Analisis Ketahanan Implementasi Hardware Security Module Berbasis FPGA Terhadap Side-Channel DPA',
      jenisKegiatan: JenisKegiatan.PENELITIAN,
      skema: 'Penelitian Dasar Keamanan Perangkat Keras',
      tahunAnggaran: 2026,
      fase: ProposalPhase.FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU,
      status: ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER,
      pemohonId: reviewer1.id,
      prodi: 'Rekayasa Perangkat Keras Kriptografi',
      kelompokKeilmuan: 'Hardware Security & Embedded Systems',
      fileUrl: prop3FileUrl,
      sanitizedFileUrl: prop3SanitizedUrl,
      izinPrinsipAtasan: true,
      izinPrinsipNomor: 'IP-RPKK/004/IX/2026',
      kesesuaianRipRipkm: true,
      catatanKaprodi: 'Selaras dengan RIP riset keamanan perangkat keras.',
      kelengkapanBerkasValid: true,
      catatanKelengkapan: 'Kelengkapan administrasi dan surat izin prinsip valid.',
      statusAnggaranPok: StatusAnggaranPok.TERSEDIA,
      paguAnggaran: 55000000,
      catatanAnggaranPok: 'Anggaran laboratorium FPGA tersedia di POK.',
    },
  });

  const prop4FileUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000004',
    folder: 'proposals',
    nomorProposal: 'PRP-PKM-2026-004',
    judul:
      'Pelatihan Tanggap Insiden Siber dan Hardening Server Bagi Tim CSIRT Pemerintah Daerah',
    prodi: 'Rekayasa Keamanan Siber',
    authorLabel: 'Farhan Prasetyo, S.ST., M.T. (NIP 198901012015011099)',
    jenisKegiatan: 'PENGABDIAN_MASYARAKAT',
    includeAuthorInContent: true,
  });
  const prop4SanitizedUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000104',
    folder: 'proposals',
    nomorProposal: 'PRP-PKM-2026-004',
    judul:
      'Pelatihan Tanggap Insiden Siber dan Hardening Server Bagi Tim CSIRT Pemerintah Daerah',
    prodi: 'Rekayasa Keamanan Siber',
    authorLabel: 'Anonim',
    jenisKegiatan: 'PENGABDIAN_MASYARAKAT',
    includeAuthorInContent: false,
  });

  // 6. Proposal 4 (PENGABDIAN_MASYARAKAT): Fase 1 MENUNGGU_VALIDASI_KAPRODI
  await prisma.proposal.upsert({
    where: { nomorProposal: 'PRP-PKM-2026-004' },
    update: {
      fileUrl: prop4FileUrl,
      sanitizedFileUrl: prop4SanitizedUrl,
    },
    create: {
      nomorProposal: 'PRP-PKM-2026-004',
      judul:
        'Pelatihan Tanggap Insiden Siber dan Hardening Server Bagi Tim CSIRT Pemerintah Daerah',
      jenisKegiatan: JenisKegiatan.PENGABDIAN_MASYARAKAT,
      skema: 'PkM Penguatan CSIRT Daerah',
      tahunAnggaran: 2026,
      fase: ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI,
      status: ProposalStatus.MENUNGGU_VALIDASI_KAPRODI,
      pemohonId: pemohonRks.id,
      prodi: 'Rekayasa Keamanan Siber',
      kelompokKeilmuan: 'Keamanan Jaringan & Sistem',
      fileUrl: prop4FileUrl,
      sanitizedFileUrl: prop4SanitizedUrl,
      izinPrinsipAtasan: true,
      izinPrinsipNomor: 'IP-RKS/019/IX/2026',
    },
  });

  const prop5FileUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000005',
    folder: 'proposals',
    nomorProposal: 'PRP-PEN-2026-005',
    judul:
      'Deteksi Anomali Lalu Lintas Terenkripsi pada Infrastruktur SCADA Gardu Induk Menggunakan eBPF',
    prodi: 'Rekayasa Kriptografi',
    authorLabel: 'Dr. Reza Firmansyah, S.ST., M.T. (NIP 199004122017031005)',
    jenisKegiatan: 'PENELITIAN',
    includeAuthorInContent: true,
  });
  const prop5SanitizedUrl = await buildAndStoreSeedPdf({
    uuid: '11111111-1111-4111-8111-000000000105',
    folder: 'proposals',
    nomorProposal: 'PRP-PEN-2026-005',
    judul:
      'Deteksi Anomali Lalu Lintas Terenkripsi pada Infrastruktur SCADA Gardu Induk Menggunakan eBPF',
    prodi: 'Rekayasa Kriptografi',
    authorLabel: 'Anonim',
    jenisKegiatan: 'PENELITIAN',
    includeAuthorInContent: false,
  });

  // 7. Proposal 5 (PENELITIAN): Fase 3 REVISI_HASIL_REVIU (SLA revisi 3 hari)
  const proposal5 = await prisma.proposal.upsert({
    where: { nomorProposal: 'PRP-PEN-2026-005' },
    update: {
      fileUrl: prop5FileUrl,
      sanitizedFileUrl: prop5SanitizedUrl,
    },
    create: {
      nomorProposal: 'PRP-PEN-2026-005',
      judul:
        'Deteksi Anomali Lalu Lintas Terenkripsi pada Infrastruktur SCADA Gardu Induk Menggunakan eBPF',
      jenisKegiatan: JenisKegiatan.PENELITIAN,
      skema: 'Penelitian Kolaborasi Keamanan Sistem',
      tahunAnggaran: 2026,
      fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
      status: ProposalStatus.REVISI_HASIL_REVIU,
      pemohonId: pemohonRk.id,
      prodi: 'Rekayasa Kriptografi',
      kelompokKeilmuan: 'Kriptografi Terapan',
      fileUrl: prop5FileUrl,
      sanitizedFileUrl: prop5SanitizedUrl,
      izinPrinsipAtasan: true,
      izinPrinsipNomor: 'IP-RK/030/IX/2026',
      kesesuaianRipRipkm: true,
      kelengkapanBerkasValid: true,
      statusAnggaranPok: StatusAnggaranPok.TERSEDIA,
      paguAnggaran: 40000000,
      skorRataRata: 67.0,
      slaReviuMulaiAt: addDays(baseNow, -12),
      slaReviuBatasAt: addDays(baseNow, -2),
      slaRevisiMulaiAt: baseNow,
      slaRevisiBatasAt: addDays(baseNow, 3),
    },
  });

  // 3 Pereviu untuk Proposal 5 yang menyarankan revisi
  const prop5Reviewers = [reviewer1.id, reviewer2.id, reviewer3.id];
  for (let i = 0; i < prop5Reviewers.length; i++) {
    await prisma.proposalReviewer.upsert({
      where: {
        proposalId_reviewerId: {
          proposalId: proposal5.id,
          reviewerId: prop5Reviewers[i],
        },
      },
      update: {},
      create: {
        proposalId: proposal5.id,
        reviewerId: prop5Reviewers[i],
        reviewerSlot: i + 1,
        skPenunjukan: 'SK-DIR/015/IX/2026',
        skorSubstansi: 68,
        skorMetodologi: 66,
        skorLuaran: 67,
        skorTotal: 67.0,
        rekomendasiHasil: 'REVISI',
        catatanPenilaian:
          'Perlu pendalaman skenario pengujian isolasi jaringan SCADA dan penyelarasan RAB.',
        isLocked: true,
        submittedAt: addDays(baseNow, -3),
        statusVerifikasiRevisi: RevisionVerificationStatus.BELUM_DIVERIFIKASI,
      },
    });
  }

  // 8. Seed 4 Pencatatan Wajib SOP & Event Otorisasi pada AuditLog secara idempoten
  const auditSeeds = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      actorId: stafDataPpm.id,
      activeRole: Role.STAF_DATA_PPM,
      action: 'SOP_PENCATATAN_PROPOSAL',
      targetType: 'PROPOSAL',
      targetId: proposal1.id,
      fromStatus: ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN,
      toStatus: ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK,
      metadata: {
        nomorProposal: 'PRP-PEN-2026-001',
        jenisKegiatan: JenisKegiatan.PENELITIAN,
        catatan: 'Rekap dan penomoran proposal Penelitian selesai.',
      },
      ipAddress: '127.0.0.1',
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      actorId: sekretarisPpm.id,
      activeRole: Role.SEKRETARIS_PPM,
      action: 'SOP_PENCATATAN_HASIL_REVIU',
      targetType: 'HASIL_REVIU',
      targetId: proposal5.id,
      fromStatus: ProposalStatus.DALAM_PROSES_REVIU,
      toStatus: ProposalStatus.REVISI_HASIL_REVIU,
      metadata: {
        nomorProposal: 'PRP-PEN-2026-005',
        jumlahReviewer: 3,
        skorRataRata: 67.0,
      },
      ipAddress: '127.0.0.1',
    },
    {
      id: '00000000-0000-4000-8000-000000000003',
      actorId: adminUmumPpm.id,
      activeRole: Role.ADMIN_UMUM_PPM,
      action: 'SOP_PENCATATAN_DOKUMEN_ADMINISTRASI',
      targetType: 'DOKUMEN_ADMINISTRASI',
      targetId: proposal2.id,
      fromStatus: ProposalStatus.MENUNGGU_PENGESAHAN_DIREKTUR,
      toStatus: ProposalStatus.DALAM_PELAKSANAAN,
      metadata: {
        nomorNotaDinas: 'ND-PPM/010/2026',
        jenisDokumenAdministrasi: JenisDokumenAdministrasi.KEPUTUSAN_DIREKTUR,
        nomorDokumenAdministrasi: 'KEPDIR-PPM/012/2026',
      },
      ipAddress: '127.0.0.1',
    },
    {
      id: '00000000-0000-4000-8000-000000000004',
      actorId: stafDataPpm.id,
      activeRole: Role.STAF_DATA_PPM,
      action: 'SOP_PENCATATAN_LAPORAN',
      targetType: 'LAPORAN',
      targetId: proposal2.id,
      fromStatus: ProposalStatus.MENUNGGU_VERIFIKASI_LAPORAN,
      toStatus: ProposalStatus.DIARSIPKAN,
      metadata: {
        nomorProposal: 'PRP-PKM-2026-002',
        arsipLengkap: true,
      },
      ipAddress: '127.0.0.1',
    },
    {
      id: '00000000-0000-4000-8000-000000000005',
      actorId: kapusPpm.id,
      activeRole: Role.KAPUS_PPM,
      action: 'SOP_REVIEWER_ASSIGNMENT_INFO',
      targetType: 'PROPOSAL',
      targetId: proposal3.id,
      fromStatus: ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK,
      toStatus: ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER,
      metadata: {
        nomorProposal: 'PRP-PEN-2026-003',
        pemohonNip: '198207102008122001',
        coiNote: 'Pemohon merangkap REVIEWER; harus dikecualikan oleh CoI Guard.',
      },
      ipAddress: '127.0.0.1',
    },
    {
      id: '00000000-0000-4000-8000-000000000006',
      actorId: direktur.id,
      activeRole: Role.DIREKTUR,
      action: 'ROLE_APPOINTMENT_SK_SEED',
      targetType: 'USER_ROLE',
      targetId: sekretarisPpm.id,
      fromStatus: null,
      toStatus: 'ACTIVE',
      metadata: {
        skPenunjukan: 'SK-DIR/014/IX/2026',
        assignedRole: Role.SEKRETARIS_PPM,
      },
      ipAddress: '127.0.0.1',
    },
  ];

  for (const log of auditSeeds) {
    await prisma.auditLog.upsert({
      where: { id: log.id },
      update: {},
      create: log,
    });
  }

  console.log(
    `✅ Proposal SOP (${[proposal1.nomorProposal, proposal2.nomorProposal, proposal3.nomorProposal, 'PRP-PKM-2026-004', proposal5.nomorProposal].join(', ')}) & 4 pencatatan wajib AuditLog berhasil disemai.`
  );
  console.log('🎉 Seeding basis data SIM-PPM Poltek SSN (SOP 28/PS/09/2026) selesai!');
}

main()
  .catch((e) => {
    console.error('❌ Terjadi kesalahan saat seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
