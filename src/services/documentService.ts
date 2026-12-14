import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';
import crypto from 'crypto';
import { saveProposalFile, SavedFileInfo } from '@/lib/security/storage';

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
