import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { sanitizeLogInput } from '@/lib/security/audit';

export class FileValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FileValidationError';
    this.statusCode = statusCode;
  }
}

export interface SavedFileInfo {
  fileName: string;
  filePath: string;
  fileUrl: string;
  fileSize: number;
}

const ALLOWED_SUBFOLDERS = new Set(['proposals', 'revisions', 'reports', 'admin']);
export const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validasi ketat berkas PDF sesuai OWASP ASVS Level 1 V5:
 * 1. Ekstensi wajib .pdf
 * 2. MIME type wajib application/pdf
 * 3. Ukuran berkas maksimal 10 MB
 * 4. Magic bytes 5 byte pertama wajib %PDF- (0x25 0x50 0x44 0x46 0x2D)
 */
export function validatePdfFile(
  fileBuffer: Buffer | Uint8Array,
  fileName: string,
  mimeType?: string
): void {
  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    throw new FileValidationError(
      'Nama berkas tidak valid (mengandung karakter path traversal terlarang).',
      400
    );
  }
  const cleanName = path.basename(fileName);
  const ext = path.extname(cleanName).toLowerCase();
  if (ext !== '.pdf') {
    throw new FileValidationError(
      `Format ekstensi berkas '${ext || '-'}' tidak didukung. Hanya berkas PDF (.pdf) yang diizinkan.`,
      415
    );
  }

  if (mimeType) {
    const cleanMime = mimeType.toLowerCase().split(';')[0].trim();
    if (cleanMime !== 'application/pdf') {
      throw new FileValidationError(
        `Tipe media '${cleanMime}' tidak didukung. Berkas wajib berupa 'application/pdf'.`,
        415
      );
    }
  }

  if (fileBuffer.byteLength > MAX_PDF_SIZE_BYTES) {
    throw new FileValidationError('Ukuran berkas melebihi batas maksimal 10 MB.', 400);
  }

  if (fileBuffer.byteLength < 5) {
    throw new FileValidationError('Berkas PDF tidak valid atau kosong.', 400);
  }

  const bytes = Buffer.from(fileBuffer.slice(0, 5));
  const isPdfMagic =
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d;   // -

  if (!isPdfMagic) {
    throw new FileValidationError(
      'Format berkas tidak valid. Magic bytes berkas wajib diawali %PDF- yang sah.',
      415
    );
  }
}

function sanitizeSubFolder(subFolder: string): string {
  const clean = subFolder.replace(/[^a-zA-Z0-9_-]/g, '');
  return ALLOWED_SUBFOLDERS.has(clean) ? clean : 'proposals';
}

/**
 * Menyimpan berkas PDF ke penyimpanan privat (di luar public web root)
 * dengan nama UUID v4 acak untuk mencegah Path Traversal (CWE-22).
 */
export async function saveProposalFile(
  fileBuffer: Buffer | Uint8Array,
  originalName: string,
  subFolder = 'proposals',
  mimeType?: string
): Promise<SavedFileInfo> {
  validatePdfFile(fileBuffer, originalName, mimeType);

  const safeFolder = sanitizeSubFolder(subFolder);
  const safeFileName = `doc-${crypto.randomUUID()}.pdf`;

  const privateRoot = path.join(process.cwd(), '.storage', 'uploads');
  const tempRoot = path.join(os.tmpdir(), 'sim-ppm-uploads');

  let uploadDir =
    process.env.VERCEL === '1'
      ? path.join(tempRoot, safeFolder)
      : path.join(privateRoot, safeFolder);
  let fullFilePath = path.join(uploadDir, safeFileName);

  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ uploadDir)) {
      fs.mkdirSync(/*turbopackIgnore: true*/ uploadDir, { recursive: true });
    }
    await fs.promises.writeFile(/*turbopackIgnore: true*/ fullFilePath, fileBuffer);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
      uploadDir = path.join(tempRoot, safeFolder);
      if (!fs.existsSync(/*turbopackIgnore: true*/ uploadDir)) {
        fs.mkdirSync(/*turbopackIgnore: true*/ uploadDir, { recursive: true });
      }
      fullFilePath = path.join(uploadDir, safeFileName);
      await fs.promises.writeFile(/*turbopackIgnore: true*/ fullFilePath, fileBuffer);
    } else {
      throw err;
    }
  }

  const fileUrl = `/uploads/${safeFolder}/${safeFileName}`;

  try {
    await prisma.storedFile.upsert({
      where: { fileUrl },
      update: {
        fileName: safeFileName,
        mimeType: 'application/pdf',
        sizeBytes: fileBuffer.byteLength,
        content: Uint8Array.from(fileBuffer),
      },
      create: {
        fileUrl,
        fileName: safeFileName,
        mimeType: 'application/pdf',
        sizeBytes: fileBuffer.byteLength,
        content: Uint8Array.from(fileBuffer),
      },
    });
  } catch (dbErr) {
    console.warn(
      '[STORAGE_DB_PERSIST_SKIPPED]',
      sanitizeLogInput(dbErr instanceof Error ? dbErr.message : 'Unknown storage DB error')
    );
  }

  return {
    fileName: safeFileName,
    filePath: fullFilePath,
    fileUrl,
    fileSize: fileBuffer.byteLength,
  };
}

/**
 * Mencari berkas tersimpan secara aman (anti-Path Traversal) dari jalur /uploads/<folder>/<uuid>.pdf.
 */
export async function readStoredProposalFile(fileUrl: string): Promise<Buffer | null> {
  if (!fileUrl || !fileUrl.startsWith('/uploads/') || fileUrl.includes('..')) {
    return null;
  }

  const parts = fileUrl.split('/').filter(Boolean);
  if (parts.length !== 3 || parts[0] !== 'uploads') {
    return null;
  }

  const folder = sanitizeSubFolder(parts[1]);
  const baseName = path.basename(parts[2]);
  if (!/^doc-[a-f0-9-]{36}\.pdf$/i.test(baseName)) {
    return null;
  }

  const candidateDirs = [
    path.join(process.cwd(), '.storage', 'uploads', folder),
    path.join(os.tmpdir(), 'sim-ppm-uploads', folder),
    path.join(process.cwd(), 'public', 'uploads', folder),
  ];

  for (const dir of candidateDirs) {
    const resolvedDir = path.resolve(/*turbopackIgnore: true*/ dir);
    const candidatePath = path.resolve(/*turbopackIgnore: true*/ resolvedDir, baseName);
    if (!candidatePath.startsWith(resolvedDir + path.sep)) {
      continue;
    }
    if (fs.existsSync(/*turbopackIgnore: true*/ candidatePath)) {
      return fs.promises.readFile(/*turbopackIgnore: true*/ candidatePath);
    }
  }

  try {
    const stored = await prisma.storedFile.findUnique({
      where: { fileUrl },
      select: { content: true },
    });
    if (stored?.content) {
      return Buffer.from(stored.content);
    }
  } catch (dbErr) {
    console.warn(
      '[STORAGE_DB_READ_FAILED]',
      sanitizeLogInput(dbErr instanceof Error ? dbErr.message : 'Unknown storage read error')
    );
  }

  return null;
}
