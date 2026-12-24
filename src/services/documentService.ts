import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import crypto from 'crypto';
import { saveProposalFile, SavedFileInfo } from '@/lib/security/storage';

/**
 * Membersihkan teks agar aman dari karakter kontrol (CRLF/NUL — ASVS V1) serta
 * kompatibel dengan encoding WinAnsi font standar pdf-lib.
 */
function sanitizePdfText(value: string | null | undefined, maxLen = 400): string {
  if (!value) return '-';
  const cleaned = String(value)
    .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || '-';
}

function wrapPdfLines(text: string, maxChars = 78): string[] {
  const words = sanitizePdfText(text, 1200).split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : ['-'];
}

export interface PengesahanPdfInput {
  id: string;
  nomorProposal?: string | null;
  judul: string;
  jenisKegiatan: string;
  skema?: string | null;
  tahunAnggaran?: number;
  status: string;
  fase: string;
  prodi: string;
  kelompokKeilmuan?: string | null;
  lokasiMitra?: string | null;
  ringkasanDasar?: string | null;
  izinPrinsipAtasan?: boolean;
  izinPrinsipNomor?: string | null;
  skorRataRata?: number | null;
  nomorNotaDinas?: string | null;
  tteNotaDinasAt?: Date | string | null;
  jenisDokumenAdministrasi?: string | null;
  nomorDokumenAdministrasi?: string | null;
  pengesahanDirekturAt?: Date | string | null;
  snapshotNama?: string | null;
  snapshotGelar?: string | null;
  snapshotNip?: string | null;
  snapshotEmail?: string | null;
  snapshotJabatan?: string | null;
  snapshotProdi?: string | null;
  snapshotKelompokKeilmuan?: string | null;
  snapshotNoHp?: string | null;
  pemohonId: string;
  pemohon?: {
    namaLengkap?: string;
    gelar?: string | null;
    nip?: string;
    email?: string;
    jabatan?: string | null;
    prodi?: string | null;
  } | null;
  members?: Array<{
    peranTim: string;
    user?: {
      namaLengkap?: string;
      gelar?: string | null;
      nip?: string;
      prodi?: string | null;
    } | null;
  }>;
}

/**
 * Menghasilkan PDF draft placeholder ringan menggunakan pdf-lib (tanpa Chromium/binary berat)
 * saat pemohon menyimpan draf / menyalin metadata proposal sebelum mengunggah naskah final.
 */
export async function generateDraftCoverPdf(params: {
  judul: string;
  jenisKegiatan: string;
  skema?: string | null;
  applicantName: string;
  applicantNip: string;
  prodi: string;
  lokasiMitra?: string | null;
  ringkasanDasar?: string | null;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawText('POLITEKNIK SIBER DAN SANDI NEGARA', {
    x: 50,
    y: 785,
    size: 13,
    font: fontBold,
    color: rgb(0.086, 0.086, 0.082),
  });
  page.drawText('DRAF USULAN KEGIATAN (BELUM DIAJUKAN FINAL)', {
    x: 50,
    y: 765,
    size: 10,
    font: fontBold,
    color: rgb(0.878, 0.31, 0.086),
  });
  page.drawLine({
    start: { x: 50, y: 752 },
    end: { x: 545, y: 752 },
    thickness: 1.5,
    color: rgb(0.086, 0.086, 0.082),
  });

  let y = 720;
  const drawRow = (label: string, value: string) => {
    page.drawText(sanitizePdfText(label, 40), { x: 50, y, size: 9, font: fontBold });
    const lines = wrapPdfLines(value, 64);
    lines.forEach((line, idx) => {
      page.drawText(line, { x: 175, y: y - idx * 14, size: 9.5, font: fontRegular });
    });
    y -= Math.max(18, lines.length * 14 + 6);
  };

  drawRow('Jenis Kegiatan', params.jenisKegiatan === 'PENELITIAN' ? 'Penelitian' : 'Pengabdian kepada Masyarakat (PkM)');
  drawRow('Sub-Skema', params.skema || '-');
  drawRow('Judul Usulan', params.judul);
  drawRow('Pengusul / NIP', `${params.applicantName} (${params.applicantNip})`);
  drawRow('Program Studi', params.prodi);
  drawRow('Lokasi / Mitra', params.lokasiMitra || '-');
  drawRow('Ringkasan Dasar', params.ringkasanDasar || 'Silakan unggah naskah proposal PDF lengkap sebelum pengajuan ke Kaprodi.');

  page.drawText('Dokumen cover sementara dibuat otomatis oleh SIM-PKM (SOP 28/PS/09/2026).', {
    x: 50,
    y: 60,
    size: 8,
    font: fontRegular,
    color: rgb(0.29, 0.286, 0.27),
  });

  pdfDoc.setTitle('Draf Usulan SIM-PKM');
  pdfDoc.setProducer('SIM-PKM Poltek SSN');
  return Buffer.from(await pdfDoc.save());
}

/**
 * Menghasilkan Lembar Pengesahan / Ringkasan Pengajuan otomatis dari data Proposal +
 * snapshot identitas pengusul + susunan tim + QR digest verifikasi internal (pdf-lib murni).
 */
export async function generatePengesahanPdf(proposal: PengesahanPdfInput): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  let page = pdfDoc.addPage([595, 842]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const ink = rgb(0.086, 0.086, 0.082);
  const muted = rgb(0.29, 0.286, 0.27);
  const accent = rgb(0.878, 0.31, 0.086);

  const drawHeader = () => {
    page.drawText('POLITEKNIK SIBER DAN SANDI NEGARA', { x: 50, y: 790, size: 13, font: fontBold, color: ink });
    page.drawText('PUSAT PENELITIAN DAN PENGABDIAN MASYARAKAT (PPM)', { x: 50, y: 772, size: 9.5, font: fontBold, color: muted });
    page.drawText('LEMBAR PENGESAHAN & RINGKASAN PENGAJUAN', { x: 50, y: 748, size: 11.5, font: fontBold, color: accent });
    page.drawText('Acuan: SOP Nomor 28/PS/09/2026', { x: 50, y: 733, size: 8.5, font: fontRegular, color: muted });
    page.drawLine({ start: { x: 50, y: 724 }, end: { x: 545, y: 724 }, thickness: 1.5, color: ink });
  };

  drawHeader();
  let y = 702;

  const ensureSpace = (needed = 40) => {
    if (y - needed < 80) {
      page = pdfDoc.addPage([595, 842]);
      y = 790;
    }
  };

  const drawSection = (title: string) => {
    ensureSpace(32);
    page.drawRectangle({ x: 50, y: y - 4, width: 495, height: 18, color: rgb(0.965, 0.953, 0.922), borderColor: ink, borderWidth: 1 });
    page.drawText(sanitizePdfText(title, 80), { x: 58, y: y + 1, size: 9, font: fontBold, color: ink });
    y -= 24;
  };

  const drawField = (label: string, value: string | null | undefined, maxChars = 62) => {
    const lines = wrapPdfLines(value || '-', maxChars);
    ensureSpace(lines.length * 13 + 8);
    page.drawText(sanitizePdfText(label, 35), { x: 54, y, size: 8.5, font: fontBold, color: muted });
    lines.forEach((line, idx) => {
      page.drawText(line, { x: 190, y: y - idx * 12, size: 9, font: fontRegular, color: ink });
    });
    y -= Math.max(15, lines.length * 12 + 4);
  };

  const applicantName = proposal.snapshotNama || proposal.pemohon?.namaLengkap || '-';
  const applicantGelar = proposal.snapshotGelar ?? proposal.pemohon?.gelar ?? '';
  const applicantDisplay = applicantGelar ? `${applicantName}, ${applicantGelar}` : applicantName;
  const applicantNip = proposal.snapshotNip || proposal.pemohon?.nip || '-';
  const applicantEmail = proposal.snapshotEmail || proposal.pemohon?.email || '-';
  const applicantJabatan = proposal.snapshotJabatan || proposal.pemohon?.jabatan || '-';
  const applicantProdi = proposal.snapshotProdi || proposal.prodi || '-';
  const applicantKelompok = proposal.snapshotKelompokKeilmuan || proposal.kelompokKeilmuan || '-';
  const applicantNoHp = proposal.snapshotNoHp || '-';
  const jenisLabel =
    proposal.jenisKegiatan === 'PENELITIAN'
      ? 'Penelitian'
      : 'Pengabdian kepada Masyarakat (PkM)';
  const adminDocLabel =
    proposal.jenisKegiatan === 'PENELITIAN'
      ? 'Surat Perintah (Sprin)'
      : 'Keputusan Direktur (Kepdir)';

  drawSection('A. IDENTITAS USULAN PROPOSAL');
  drawField('Nomor Proposal', proposal.nomorProposal || '(Belum diterbitkan / DRAFT)');
  drawField('Judul Kegiatan', proposal.judul);
  drawField('Jenis Kegiatan', jenisLabel);
  drawField('Sub-Skema / Tahun', `${proposal.skema || '-'} (${proposal.tahunAnggaran || 2026})`);
  drawField('Kelompok Keilmuan', proposal.kelompokKeilmuan || applicantKelompok);
  if (proposal.lokasiMitra) drawField('Lokasi / Mitra', proposal.lokasiMitra);
  if (proposal.ringkasanDasar) drawField('Ringkasan Dasar', proposal.ringkasanDasar, 60);
  drawField('Status Alur SOP', proposal.status);
  drawField(
    'Izin Prinsip Atasan',
    proposal.izinPrinsipAtasan
      ? `Dikonfirmasi${proposal.izinPrinsipNomor ? ` (${proposal.izinPrinsipNomor})` : ''}`
      : 'Belum dikonfirmasi'
  );

  y -= 6;
  drawSection('B. SNAPSHOT IDENTITAS PENGUSUL (KETUA TIM)');
  drawField('Nama Lengkap', applicantDisplay);
  drawField('NIP', applicantNip);
  drawField('Jabatan', applicantJabatan);
  drawField('Program Studi / Unit', applicantProdi);
  drawField('Email Institusi', applicantEmail);
  drawField('No. HP', applicantNoHp);

  y -= 6;
  drawSection('C. SUSUNAN TIM PELAKSANA');
  drawField('1. Ketua Tim', `${applicantDisplay} — NIP ${applicantNip} (${applicantProdi})`);
  const members = proposal.members || [];
  if (members.length === 0) {
    drawField('Anggota Tim', 'Tidak ada anggota tambahan yang terdaftar');
  } else {
    members.forEach((m, idx) => {
      const mName = m.user?.namaLengkap || '-';
      const mFull = m.user?.gelar ? `${mName}, ${m.user.gelar}` : mName;
      drawField(
        `${idx + 2}. ${m.peranTim}`,
        `${mFull} — NIP ${m.user?.nip || '-'} (${m.user?.prodi || '-'})`
      );
    });
  }

  y -= 6;
  drawSection('D. REKAM ADMINISTRASI & PENGESAHAN HILIR');
  drawField('Skor Rata-rata Reviu', proposal.skorRataRata != null ? `${proposal.skorRataRata.toFixed(2)} / 100` : 'Belum tersedia');
  drawField('Nomor Nota Dinas', proposal.nomorNotaDinas || 'Belum diterbitkan');
  drawField(adminDocLabel, proposal.nomorDokumenAdministrasi || 'Belum diterbitkan');

  ensureSpace(120);
  y -= 10;
  const issuedAt = new Date();
  const qrDataUrl = await generateApprovalQR(
    proposal.id,
    proposal.pemohonId,
    proposal.pengesahanDirekturAt || proposal.tteNotaDinasAt || issuedAt,
    `PENGESAHAN_${proposal.status}`
  );
  const qrBytes = Buffer.from(qrDataUrl.split(',')[1] || '', 'base64');
  const qrImage = await pdfDoc.embedPng(qrBytes);
  page.drawImage(qrImage, { x: 54, y: y - 82, width: 78, height: 78 });

  page.drawText('Bukti Integritas Elektronik SIM-PKM', { x: 148, y: y - 16, size: 9, font: fontBold, color: ink });
  page.drawText(`ID Proposal: ${sanitizePdfText(proposal.id, 60)}`, { x: 148, y: y - 32, size: 8.5, font: fontRegular, color: muted });
  page.drawText(`Diterbitkan pada: ${issuedAt.toLocaleString('id-ID')}`, { x: 148, y: y - 46, size: 8.5, font: fontRegular, color: muted });
  page.drawText('Dokumen dihasilkan otomatis dari basis data resmi SIM-PKM Poltek SSN.', { x: 148, y: y - 62, size: 8, font: fontRegular, color: muted });

  pdfDoc.setTitle(`Lembar Pengesahan ${sanitizePdfText(proposal.nomorProposal || proposal.id, 60)}`);
  pdfDoc.setAuthor(sanitizePdfText(applicantDisplay, 80));
  pdfDoc.setProducer('SIM-PKM Poltek SSN (SOP 28/PS/09/2026)');
  return Buffer.from(await pdfDoc.save());
}

/**
 * Membersihkan metadata penulis/creator/title pada salinan PDF
 * untuk menjaga anonimitas Double-Blind Review.
 */
export async function sanitizePdfMetadata(
  inputPdfBuffer: Buffer | Uint8Array
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.load(inputPdfBuffer);

  pdfDoc.setTitle('');
  pdfDoc.setAuthor('');
  pdfDoc.setSubject('');
  pdfDoc.setKeywords([]);
  pdfDoc.setProducer('SIM-PPM Poltek SSN (Sanitized for Double-Blind Review)');
  pdfDoc.setCreator('SIM-PPM Poltek SSN Anon System');
  pdfDoc.setCreationDate(new Date(0));
  pdfDoc.setModificationDate(new Date(0));

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

/**
 * Membuat dan menyimpan salinan berkas proposal bersih metadata untuk blind review.
 */
export async function createSanitizedProposalFile(
  originalFileBuffer: Buffer,
  originalFileName: string
): Promise<SavedFileInfo> {
  const sanitizedBuffer = await sanitizePdfMetadata(originalFileBuffer);
  const cleanName = originalFileName.toLowerCase().endsWith('.pdf')
    ? originalFileName
    : `${originalFileName}.pdf`;
  return saveProposalFile(sanitizedBuffer, cleanName, 'proposals', 'application/pdf');
}

/**
 * Menghasilkan bukti pengesahan digital internal berupa QR Code berbasis SHA-256 Digest.
 */
export async function generateApprovalQR(
  proposalId: string,
  actorId: string,
  timestamp: Date | string = new Date(),
  details = 'DIGITAL_APPROVAL_INTERNAL'
): Promise<string> {
  const tsIso =
    timestamp instanceof Date
      ? timestamp.toISOString()
      : new Date(timestamp).toISOString();
  const rawPayload = `${proposalId}:${actorId}:${tsIso}:${details}`;
  const verificationDigest = crypto.createHash('sha256').update(rawPayload).digest('hex');

  const qrData = JSON.stringify({
    institution: 'Politeknik Siber dan Sandi Negara',
    system: 'SIM-PPM Poltek SSN (SOP 28/PS/09/2026)',
    proposalId,
    signerId: actorId,
    signedAt: tsIso,
    action: details,
    digest: verificationDigest.slice(0, 32),
  });

  return QRCode.toDataURL(qrData, {
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 256,
    color: {
      dark: '#0A2540',
      light: '#FFFFFF',
    },
  });
}

const globalForDocSigning = globalThis as unknown as {
  __devDocSigningSecret?: string;
};

function getSigningSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'SESSION_SECRET wajib dikonfigurasi (minimal 32 karakter) pada lingkungan produksi.'
    );
  }

  if (!globalForDocSigning.__devDocSigningSecret) {
    globalForDocSigning.__devDocSigningSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForDocSigning.__devDocSigningSecret;
}

export function generateSignedDocumentToken(
  proposalId: string,
  userId: string,
  role: string,
  expiresInMinutes = 30
): string {
  const expires = Date.now() + expiresInMinutes * 60 * 1000;
  const payload = `${proposalId}|${userId}|${role}|${expires}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex');
  return Buffer.from(
    JSON.stringify({ p: proposalId, u: userId, r: role, exp: expires, s: sig })
  ).toString('base64url');
}

export function verifySignedDocumentToken(
  token: string
): { isValid: boolean; proposalId?: string; userId?: string; role?: string } {
  try {
    const raw = Buffer.from(token, 'base64url').toString('utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed.exp || Date.now() > parsed.exp || typeof parsed.s !== 'string') {
      return { isValid: false };
    }
    const payload = `${parsed.p}|${parsed.u}|${parsed.r}|${parsed.exp}`;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payload)
      .digest('hex');

    const sigBuf = Buffer.from(parsed.s, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return { isValid: false };
    }

    return {
      isValid: true,
      proposalId: parsed.p,
      userId: parsed.u,
      role: parsed.r,
    };
  } catch {
    return { isValid: false };
  }
}
