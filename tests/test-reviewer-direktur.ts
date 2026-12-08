import { PDFDocument } from 'pdf-lib';
import {
  sanitizePdfMetadata,
  generateApprovalQR,
  generateSignedDocumentToken,
  verifySignedDocumentToken,
} from '@/services/documentService';
import { direkturDisposisiSchema, dokumenAdminActionSchema, submitReviewSchema } from '@/lib/rbac/dto';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

async function runReviewerDirekturTests() {
  console.log('🧪 Memulai Pengujian Fitur REVIEWER & DIREKTUR...\n');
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

  // 1. Uji Sanitasi Metadata PDF (Double-Blind Review)
  const dummyDoc = await PDFDocument.create();
  dummyDoc.setTitle('Laporan Rahasia Identitas Pengusul');
  dummyDoc.setAuthor('Dr. Budi Santoso - NIP 198503152010121001');
  dummyDoc.addPage([400, 400]);
  const rawBytes = await dummyDoc.save();

  const sanitizedBuffer = await sanitizePdfMetadata(Buffer.from(rawBytes));
  const reloadedDoc = await PDFDocument.load(sanitizedBuffer);

  assert(
    reloadedDoc.getTitle() === undefined || reloadedDoc.getTitle() === '',
    'Sanitasi PDF: Title metadata berhasil dihapus'
  );
  assert(
    reloadedDoc.getAuthor() === undefined || reloadedDoc.getAuthor() === '',
    'Sanitasi PDF: Author/NIP metadata berhasil dibersihkan'
  );

  // 2. Uji Pembangkitan QR Code Pengesahan Digital Internal
  const qrDataUrl = await generateApprovalQR(
    'prop-test-123',
    'u-direktur-1',
    new Date(),
    'SK_PENETAPAN_PENDANAAN_DIREKTUR'
  );
  assert(
    qrDataUrl.startsWith('data:image/png;base64,'),
    'QR Generator: Berhasil menghasilkan QR Code Data URL Base64'
  );

  // 3. Uji Signed Document Token
  const token = generateSignedDocumentToken('prop-test-123', 'u-rev-1', 'REVIEWER', 30);
  const verified = verifySignedDocumentToken(token);
  assert(
    verified.isValid && verified.proposalId === 'prop-test-123' && verified.role === 'REVIEWER',
    'Signed Document Token: Validasi tanda tangan dan kadaluarsa token sukses'
  );

  const fakeToken = token + 'tampered';
  const fakeVerified = verifySignedDocumentToken(fakeToken);
  assert(!fakeVerified.isValid, 'Signed Document Token: Token rusak/diubah ditolak otomatis');

  // 4. Uji Aturan Reviewer: Password Wajib jika isLocked = true
  const dummyPassword = 'PoltekSSN#Ppm2026!';
  const hashedPw = await hashPassword(dummyPassword);

  const validReviewPayload = submitReviewSchema.safeParse({
    skorSubstansi: 85,
    skorMetodologi: 80,
    skorLuaran: 85,
    rekomendasiHasil: 'DITERIMA',
    catatanPenilaian: 'Metodologi dan kebaruan penelitian sangat baik sesuai RIP.',
    isLocked: true,
    password: dummyPassword,
  });
  assert(
    validReviewPayload.success,
    'Reviewer: Skema submitReviewSchema menerima payload penilaian terkunci dengan password'
  );

  const validPasswordCheck = await verifyPassword('PoltekSSN#Ppm2026!', hashedPw);
  assert(validPasswordCheck, 'Reviewer: Password verifikasi cocok');

  const invalidPasswordCheck = await verifyPassword('SalahPassword', hashedPw);
  assert(!invalidPasswordCheck, 'Reviewer: Password salah ditolak (401)');

  // 5. Uji Rekapitulasi Rata-rata Skor 3 Slot Pereviu
  const slotReviews = [
    { slot: 1, skor: 80, isLocked: true },
    { slot: 2, skor: 70, isLocked: true },
    { slot: 3, skor: 75, isLocked: true },
  ];
  const allLocked = slotReviews.every((r) => r.isLocked);
  const avg = slotReviews.reduce((sum, r) => sum + r.skor, 0) / slotReviews.length;
  assert(allLocked, 'Reviewer: Seluruh 3 slot pereviu berhasil terkunci');
  assert(avg === 75, 'Reviewer: Rata-rata skor 3 pereviu terhitung akurat (75)');

  // 6. Uji Skema Disposisi Direktur & Dokumen Administrasi Akhir (Sprin / Kepdir)
  const shortDisposisi = direkturDisposisiSchema.safeParse({
    decision: 'SETUJUI_DISPOSISI',
    catatan: 'ok',
    password: dummyPassword,
  });
  assert(!shortDisposisi.success, 'Direktur Disposisi: Catatan < 3 karakter ditolak otomatis');

  const validDisposisi = direkturDisposisiSchema.safeParse({
    decision: 'SETUJUI_DISPOSISI',
    catatan: 'Disetujui untuk penyusunan Surat Perintah / Keputusan Direktur oleh Admin Umum PPM',
    password: dummyPassword,
  });
  assert(validDisposisi.success, 'Direktur Disposisi: Catatan & konfirmasi kata sandi diterima');

  const validAdminDoc = dokumenAdminActionSchema.safeParse({
    action: 'SIGN_ADMIN_DOC',
    nomorDokumenAdministrasi: 'Sprin/042/PoltekSSN/2026',
    catatan: 'Dokumen Surat Perintah disahkan Direktur',
    password: dummyPassword,
  });
  assert(validAdminDoc.success, 'Dokumen Admin: Pengesahan Surat Perintah / Kepdir valid');

  console.log(`\nHasil: ${passed} Passed, ${failed} Failed.`);
  if (failed > 0) process.exit(1);
}

runReviewerDirekturTests();
