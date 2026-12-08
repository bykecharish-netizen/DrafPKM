import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { getProposalScopeFilter } from '@/lib/rbac/scopeFilter';
import {
  sanitizeProposalDto,
  createProposalSchema,
  dokumenAdminActionSchema,
  userSelfUpdateSchema,
} from '@/lib/rbac/dto';
import type { SessionWithUser } from '@/lib/auth/session';

async function runRbacTests() {
  console.log('🛡️ Memulai Pengujian Lapisan RBAC & Trusted Service Layer (SOP 28/PS/09/2026)...\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}`);
      failed++;
    }
  }

  // Mock session factory
  function createMockSession(
    role: Role,
    userId = 'user-1',
    prodi = 'Rekayasa Kriptografi'
  ): SessionWithUser {
    const now = new Date();
    return {
      id: 'session-123',
      userId,
      tokenHash: 'hash-123',
      activeRole: role,
      ipAddress: '127.0.0.1',
      userAgent: 'TestAgent/1.0',
      lastActivityAt: now,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      createdAt: now,
      user: {
        id: userId,
        nip: '198503152010121001',
        email: 'budi@poltekssn.ac.id',
        passwordHash: 'hash',
        namaLengkap: 'Dr. Budi Santoso',
        gelar: 'S.ST., M.Kom., Ph.D.',
        jabatan: 'Ketua Program Studi Rekayasa Kriptografi',
        prodi,
        kelompokKeilmuan: 'Kriptografi Terapan',
        noHp: '081234567890',
        isActive: true,
        verificationStatus: 'VERIFIED',
        availabilityStatus: 'AKTIF',
        failedLoginAttempts: 0,
        lockedUntil: null,
        createdAt: now,
        updatedAt: now,
        roles: [
          {
            id: 'role-1',
            userId,
            role,
            isActive: true,
            assignedBy: 'system',
            skPenunjukan: null,
            assignedAt: now,
          },
        ],
      },
    };
  }

  // --- 1. Scope Filter Tests (Anti-IDOR / BOLA) ---
  console.log('--- 1. Pengujian Scope Filter (Anti-IDOR) ---');
  const pemohonSession = createMockSession(Role.PEMOHON, 'usr-pemohon');
  const pemohonFilter = getProposalScopeFilter(pemohonSession) as {
    OR?: Array<{ pemohonId?: string; members?: { some?: { userId?: string } } }>;
  };
  assert(
    Array.isArray(pemohonFilter.OR) &&
      pemohonFilter.OR[0]?.pemohonId === 'usr-pemohon' &&
      pemohonFilter.OR[1]?.members?.some?.userId === 'usr-pemohon',
    'Scope filter PEMOHON hanya mencakup pemohonId miliknya atau anggota tim'
  );

  const kaprodiSession = createMockSession(Role.KAPRODI, 'usr-kaprodi', 'Rekayasa Keamanan Siber');
  const kaprodiFilter = getProposalScopeFilter(kaprodiSession) as { prodi?: string };
  assert(
    kaprodiFilter.prodi === 'Rekayasa Keamanan Siber',
    'Scope filter KAPRODI hanya mencakup proposal dari prodi yang sama'
  );

  const reviewerSession = createMockSession(Role.REVIEWER, 'usr-reviewer-1');
  const reviewerFilter = getProposalScopeFilter(reviewerSession) as {
    AND?: Array<{ reviews?: { some?: { reviewerId?: string } } }>;
  };
  assert(
    Array.isArray(reviewerFilter.AND) &&
      reviewerFilter.AND[0]?.reviews?.some?.reviewerId === 'usr-reviewer-1',
    'Scope filter REVIEWER hanya mencakup proposal yang ditugaskan & bebas COI'
  );

  const kapusSession = createMockSession(Role.KAPUS_PPM, 'usr-kapus');
  const kapusFilter = getProposalScopeFilter(kapusSession) as {
    status?: { in?: ProposalStatus[] };
  };
  assert(
    Array.isArray(kapusFilter.status?.in) &&
      kapusFilter.status.in.includes(ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER),
    'Scope filter KAPUS_PPM hanya menampilkan proposal pasca-POK dalam antreannya'
  );

  // --- 2. DTO Blind Review Tests (Fase 1-3) ---
  console.log('\n--- 2. Pengujian Blind Review & BOPLA Protection ---');
  const mockProposalReviewStage = {
    id: 'prop-001',
    nomorProposal: 'PPM-RK-2026-001',
    judul: 'Penelitian Kriptografi Pascakuantum',
    jenisKegiatan: 'PENELITIAN',
    skema: 'Penelitian Dasar',
    fase: ProposalPhase.FASE_3_REVIU_DAN_REVISI,
    status: ProposalStatus.DALAM_PROSES_REVIU,
    prodi: 'Rekayasa Kriptografi',
    fileUrl: 'storage://original-with-metadata.pdf',
    sanitizedFileUrl: 'storage://clean-sanitized.pdf',
    skorRataRata: null,
    createdAt: new Date(),
    pemohon: {
      id: 'usr-budi',
      namaLengkap: 'Dr. Budi Santoso',
      nip: '198503152010121001',
      email: 'budi@poltekssn.ac.id',
      gelar: 'Ph.D.',
    },
    members: [
      {
        id: 'mem-1',
        userId: 'usr-anggota',
        peranTim: 'Anggota Peneliti',
        user: { namaLengkap: 'Reza Firmansyah', nip: '199104102018011002' },
      },
    ],
    reviews: [
      {
        id: 'rev-1',
        reviewerId: 'usr-reviewer-1',
        reviewerSlot: 1,
        skorSubstansi: 85,
        skorMetodologi: 85,
        skorLuaran: 85,
        skorTotal: 85,
        rekomendasiHasil: 'DITERIMA',
        catatanPenilaian: 'Catatan Reviewer 1 yang rahasia',
        isLocked: true,
        statusVerifikasiRevisi: 'BELUM_DIVERIFIKASI',
      },
      {
        id: 'rev-2',
        reviewerId: 'usr-reviewer-2',
        reviewerSlot: 2,
        skorSubstansi: 70,
        skorMetodologi: 70,
        skorLuaran: 70,
        skorTotal: 70,
        rekomendasiHasil: 'REVISI',
        catatanPenilaian: 'Catatan Reviewer 2 yang rahasia',
        isLocked: false,
        statusVerifikasiRevisi: 'BELUM_DIVERIFIKASI',
      },
    ],
  };

  // Reviewer 1 mengakses fase reviu (Blind Review)
  const dtoForReviewer1 = sanitizeProposalDto(
    mockProposalReviewStage,
    Role.REVIEWER,
    'usr-reviewer-1'
  );
  assert(
    dtoForReviewer1.pemohon?.namaLengkap === '[PENELAAHAN ANONIM]',
    'Blind Review: Nama pemohon harus disamarkan menjadi [PENELAAHAN ANONIM]'
  );
  assert(
    dtoForReviewer1.pemohon?.nip === undefined && dtoForReviewer1.pemohon?.email === undefined,
    'Blind Review: NIP dan email pemohon harus dihapus dari respons'
  );
  assert(
    Array.isArray(dtoForReviewer1.members) && dtoForReviewer1.members.length === 0,
    'Blind Review: Anggota tim harus dikosongkan ([]) pada fase reviu'
  );
  assert(
    dtoForReviewer1.fileUrl === 'storage://clean-sanitized.pdf',
    'Blind Review: fileUrl asli digantikan oleh sanitizedFileUrl (bebas metadata)'
  );

  // Reviewer 1 hanya boleh melihat ulasan miliknya sendiri
  assert(
    dtoForReviewer1.reviews?.length === 1 && dtoForReviewer1.reviews[0]?.reviewerSlot === 1,
    'Isolasi Skor: Reviewer 1 HANYA dapat melihat ulasan slot 1 miliknya'
  );
  assert(
    !dtoForReviewer1.reviews?.some((r) => r.catatanPenilaian === 'Catatan Reviewer 2 yang rahasia'),
    'Isolasi Skor: Catatan dan skor Reviewer 2 tidak bocor ke Reviewer 1'
  );

  // --- 3. DTO Fase 6 Pelaporan (Identitas Dibuka) ---
  console.log('\n--- 3. Pengujian DTO Fase Pelaporan ---');
  const mockProposalReportStage = {
    ...mockProposalReviewStage,
    fase: ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN,
    status: ProposalStatus.DIARSIPKAN,
    skorRataRata: 85.0,
  };

  const dtoForReviewerInReport = sanitizeProposalDto(
    mockProposalReportStage,
    Role.REVIEWER,
    'usr-reviewer-1'
  );
  assert(
    dtoForReviewerInReport.pemohon?.namaLengkap === 'Dr. Budi Santoso',
    'Fase 6 Pelaporan: Identitas pemohon dibuka kembali setelah pelaksanaan'
  );
  assert(
    dtoForReviewerInReport.members?.length === 1,
    'Fase 6 Pelaporan: Anggota tim ditampilkan secara transparan'
  );

  // --- 4. Zod Input Allowlist Tests (Anti-Mass Assignment) ---
  console.log('\n--- 4. Pengujian Anti-Mass Assignment (Zod Allowlist) ---');

  const legalProposalInput = {
    judul: 'Pengembangan Algoritma Enkripsi Baru',
    jenisKegiatan: 'PENELITIAN',
    skema: 'Penelitian Dasar',
    izinPrinsipAtasan: true,
  };
  const parsedLegal = createProposalSchema.safeParse(legalProposalInput);
  assert(parsedLegal.success, 'Payload pengajuan legal berhasil divalidasi');

  const maliciousProposalInput = {
    ...legalProposalInput,
    status: 'DALAM_PELAKSANAAN', // Upaya bypass approval
    skorRataRata: 99.9, // Upaya manipulasi nilai
    nomorProposal: 'PPM-999',
  };
  const parsedMalicious = createProposalSchema.safeParse(maliciousProposalInput);
  assert(
    !parsedMalicious.success,
    'Anti-Mass Assignment: Percobaan menyuntikkan status/skorRataRata/nomorProposal DITOLAK oleh Zod .strict()'
  );

  const validAdminDoc = dokumenAdminActionSchema.safeParse({
    action: 'SIGN_ADMIN_DOC',
    nomorDokumenAdministrasi: 'Sprin/011/PoltekSSN/2026',
    catatan: 'Pengesahan Surat Perintah pelaksanaan penelitian',
    password: 'PoltekSSN#Ppm2026!',
  });
  assert(validAdminDoc.success, 'Dokumen Admin Action valid diterima');

  // Validasi Update Mandiri User: hanya noHp yang diizinkan
  const validUserUpdate = userSelfUpdateSchema.safeParse({ noHp: '081234567890' });
  assert(validUserUpdate.success, 'Pembaruan mandiri noHp format benar diterima');

  const maliciousUserUpdate = userSelfUpdateSchema.safeParse({
    noHp: '081234567890',
    namaLengkap: 'Hacker Name',
    nip: '000000000',
    role: 'DIREKTUR',
  });
  assert(
    !maliciousUserUpdate.success,
    'Pembaruan mandiri dengan kolom namaLengkap/nip/role DITOLAK oleh .strict()'
  );

  console.log(`\n========================================`);
  console.log(`Hasil Pengujian: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================`);

  if (failed > 0) {
    process.exit(1);
  }
}

runRbacTests().catch(console.error);
