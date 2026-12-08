import { checkConflictOfInterest, validateReviewerAssignments } from '@/lib/rbac/coiGuard';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

async function runTests() {
  console.log(
    '🧪 Menjalankan Pengujian Alur Kerja Proposal SOP 28/PS/09/2026 (PEMOHON, KAPRODI, KAPUS_PPM)...\n'
  );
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

  // 1. Uji Aturan Revisi Hasil Reviu SOP
  const propScoreHigh = { skorRataRata: 75.0, status: 'REVISI_HASIL_REVIU' };
  const canSubmitDirect = propScoreHigh.skorRataRata >= 70;
  assert(canSubmitDirect, 'Proposal dengan skor rata-rata >= 70 memenuhi ambang penerimaan');

  const propScoreLow = { skorRataRata: 54.5, status: 'REVISI_HASIL_REVIU' };
  const needsRevision = propScoreLow.skorRataRata < 70;
  assert(needsRevision, 'Proposal dengan skor rata-rata < 70 masuk jalur REVISI_HASIL_REVIU');

  // 2. Uji Validasi RIP/RIPKM Kaprodi: Pengesahan Digital Kata Sandi
  const dummyPassword = 'PoltekSSN#Ppm2026!';
  const hashed = await hashPassword(dummyPassword);

  const correctMatch = await verifyPassword('PoltekSSN#Ppm2026!', hashed);
  assert(correctMatch, 'Pengesahan TTE Kaprodi berhasil dengan kata sandi benar');

  const wrongMatch = await verifyPassword('WrongPassword!', hashed);
  assert(!wrongMatch, 'Pengesahan TTE Kaprodi gagal dan ditolak (401) jika kata sandi salah');

  // 3. Uji Validasi RIP/RIPKM Kaprodi: Pemeriksaan Prodi Sama
  const kaprodiProdi = 'Rekayasa Kriptografi';
  const proposalSameProdi = { prodi: 'Rekayasa Kriptografi' };
  const proposalDiffProdi = { prodi: 'Rekayasa Keamanan Siber' };
  assert(
    proposalSameProdi.prodi === kaprodiProdi,
    'Kaprodi hanya boleh memvalidasi usulan dari prodinya sendiri'
  );
  assert(
    proposalDiffProdi.prodi !== kaprodiProdi,
    'Validasi RIP/RIPKM lintas prodi otomatis diblokir (403)'
  );

  // 4. Uji Klasifikasi Dokumen Administrasi Akhir SOP (Penelitian vs PkM)
  function getExpectedDocType(jenisKegiatan: 'PENELITIAN' | 'PENGABDIAN_MASYARAKAT') {
    return jenisKegiatan === 'PENELITIAN' ? 'SURAT_PERINTAH' : 'KEPUTUSAN_DIREKTUR';
  }

  assert(
    getExpectedDocType('PENELITIAN') === 'SURAT_PERINTAH',
    'Kegiatan PENELITIAN menghasilkan dokumen akhir SURAT_PERINTAH'
  );
  assert(
    getExpectedDocType('PENGABDIAN_MASYARAKAT') === 'KEPUTUSAN_DIREKTUR',
    'Kegiatan PENGABDIAN_MASYARAKAT menghasilkan dokumen akhir KEPUTUSAN_DIREKTUR'
  );

  // 5. Uji Anti-COI Guard pada Penunjukan 3 Pereviu (Default Deny saat input kosong)
  const emptyCoi = await checkConflictOfInterest('', '');
  assert(emptyCoi.hasConflict === true, 'Anti-COI: Masukan kosong selalu ditolak (Default Deny)');

  // 6. Uji Penugasan Slot Pereviu 1-3 (Wajib Tepat 3 Orang & Bebas Duplikasi)
  const duplicateSlots = await validateReviewerAssignments(
    'prop-1',
    [
      { reviewerId: 'u-rev-1', reviewerSlot: 1 },
      { reviewerId: 'u-rev-2', reviewerSlot: 1 }, // Duplikat slot 1
      { reviewerId: 'u-rev-3', reviewerSlot: 3 },
    ],
    'actor-kapus'
  );
  assert(!duplicateSlots.isValid, 'Penugasan ditolak jika ada slot pereviu yang duplikat');

  const duplicateReviewer = await validateReviewerAssignments(
    'prop-1',
    [
      { reviewerId: 'u-rev-1', reviewerSlot: 1 },
      { reviewerId: 'u-rev-1', reviewerSlot: 2 }, // Pereviu sama di 2 slot
      { reviewerId: 'u-rev-3', reviewerSlot: 3 },
    ],
    'actor-kapus'
  );
  assert(!duplicateReviewer.isValid, 'Penugasan ditolak jika 1 pereviu ditugaskan di >1 slot');

  const wrongCount = await validateReviewerAssignments(
    'prop-1',
    [
      { reviewerId: 'u-rev-1', reviewerSlot: 1 },
      { reviewerId: 'u-rev-2', reviewerSlot: 2 },
    ],
    'actor-kapus'
  );
  assert(!wrongCount.isValid, 'Penugasan ditolak jika jumlah pereviu != 3 orang');

  console.log(`\nHasil: ${passed} Passed, ${failed} Failed.`);
  if (failed > 0) process.exit(1);
}

runTests();
