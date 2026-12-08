import { Prisma, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';

export interface AuditLogPayload {
  actorId?: string | null;
  activeRole?: Role | string | null;
  action: string;
  targetType?: string;
  targetId?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  // Field kompatibilitas sementara untuk caller lama sebelum refactor API proposal
  actor_id?: string | null;
  active_role?: string | null;
  ip_address?: string | null;
  action_type?: string;
  target_id?: string | null;
  status_code?: string | number | null;
  details?: Record<string, unknown> | string | null;
}

const VALID_ROLES = new Set<string>(Object.values(Role));

/**
 * Membersihkan input teks dari karakter kontrol CR, LF, TAB, dan NUL
 * untuk mencegah Log Injection (CWE-117 / OWASP ASVS V5).
 */
export function sanitizeLogInput(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, 250);
}

/**
 * Pola kunci sensitif yang dilarang keras tersimpan di audit log atau error respons.
 */
const SENSITIVE_KEY_PATTERN =
  /password|passwd|pass|token|session|secret|auth|authorization|cookie|bearer|credential|hash/i;

function sanitizeStringValue(val: string): string {
  return val
    .replace(/[\r\n\x00-\x1f\x7f]/g, ' ')
    .replace(
      /(password|passwd|token|secret|session_token|cookie)\s*[:=]\s*["']?[^"',\s]+["']?/gi,
      '$1=[REDACTED]'
    )
    .slice(0, 2000);
}

function cleanMetadataValue(obj: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (obj === null || obj === undefined) return null;
  if (typeof obj === 'string') return sanitizeStringValue(obj);
  if (typeof obj === 'number' || typeof obj === 'boolean') return obj;
  if (obj instanceof Date) return obj.toISOString();

  if (Array.isArray(obj)) {
    return obj.slice(0, 50).map((item) => cleanMetadataValue(item, depth + 1));
  }

  if (typeof obj === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const safeKey = sanitizeLogInput(key).slice(0, 80);
      if (!safeKey) continue;
      if (SENSITIVE_KEY_PATTERN.test(safeKey)) {
        cleaned[safeKey] = '[REDACTED]';
      } else {
        cleaned[safeKey] = cleanMetadataValue(value, depth + 1);
      }
    }
    return cleaned;
  }

  return sanitizeStringValue(String(obj));
}

/**
 * Membersihkan objek metadata JSON agar aman dari Log Injection & kebocoran kredensial.
 */
export function sanitizeAuditMetadata(
  metadata: unknown
): Prisma.InputJsonValue | undefined {
  if (metadata === null || metadata === undefined) {
    return undefined;
  }

  if (typeof metadata === 'string') {
    try {
      const parsed = JSON.parse(metadata);
      return cleanMetadataValue(parsed) as Prisma.InputJsonValue;
    } catch {
      return { message: sanitizeStringValue(metadata) };
    }
  }

  return cleanMetadataValue(metadata) as Prisma.InputJsonValue;
}

/**
 * Mengambil alamat IP klien secara aman dari request headers.
 */
export function extractClientIp(headersOrRequest: Headers | Request): string {
  const headers =
    headersOrRequest instanceof Request ? headersOrRequest.headers : headersOrRequest;

  const forwardedFor = headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = sanitizeLogInput(forwardedFor.split(',')[0]);
    if (firstIp) return firstIp.slice(0, 64);
  }

  const realIp = headers.get('x-real-ip');
  if (realIp) return sanitizeLogInput(realIp).slice(0, 64);

  const cfConnectingIp = headers.get('cf-connecting-ip');
  if (cfConnectingIp) return sanitizeLogInput(cfConnectingIp).slice(0, 64);

  return '127.0.0.1';
}

function normalizeRole(role: Role | string | null | undefined): Role | null {
  if (!role) return null;
  const candidate = String(role).trim();
  return VALID_ROLES.has(candidate) ? (candidate as Role) : null;
}

function inferTargetType(action: string, targetType?: string): string {
  if (targetType) return sanitizeLogInput(targetType).toUpperCase().slice(0, 60);
  const upper = action.toUpperCase();
  if (upper.includes('REVIEW')) return 'HASIL_REVIU';
  if (upper.includes('LAPORAN') || upper.includes('ARSIP')) return 'LAPORAN';
  if (upper.includes('NOTA_DINAS') || upper.includes('SURAT') || upper.includes('KEPDIR')) {
    return 'DOKUMEN_ADMINISTRASI';
  }
  if (upper.includes('PROPOSAL') || upper.includes('CPL') || upper.includes('REVISION')) {
    return 'PROPOSAL';
  }
  if (upper.includes('LOGIN') || upper.includes('LOGOUT') || upper.includes('REGISTER')) {
    return 'AUTH';
  }
  if (upper.includes('ROLE') || upper.includes('SESSION')) return 'SESSION';
  return 'SYSTEM';
}

/**
 * Mencatat peristiwa sistem secara append-only ke tabel audit_logs PostgreSQL.
 * Mendukung 4 pencatatan wajib SOP 28/PS/09/2026 serta seluruh event auth/authz.
 */
export async function logAuditEvent(payload: AuditLogPayload): Promise<void> {
  const rawAction = payload.action || payload.action_type || 'UNKNOWN_EVENT';
  const action = sanitizeLogInput(rawAction).slice(0, 100) || 'UNKNOWN_EVENT';
  const actorId = payload.actorId ?? payload.actor_id ?? null;
  const activeRole = normalizeRole(payload.activeRole ?? payload.active_role);
  const targetType = inferTargetType(action, payload.targetType);
  const targetId = sanitizeLogInput(payload.targetId ?? payload.target_id ?? null) || null;
  const fromStatus = sanitizeLogInput(payload.fromStatus) || null;
  const toStatus = sanitizeLogInput(payload.toStatus) || null;
  const ipAddress = sanitizeLogInput(payload.ipAddress ?? payload.ip_address ?? '127.0.0.1');

  const rawMetadata: Record<string, unknown> = {
    ...(payload.metadata ?? {}),
  };
  if (payload.status_code !== undefined && payload.status_code !== null) {
    rawMetadata.statusCode = String(payload.status_code);
  }
  if (payload.details !== undefined && payload.details !== null) {
    rawMetadata.details = payload.details;
  }

  const sanitizedMetadata =
    Object.keys(rawMetadata).length > 0 ? sanitizeAuditMetadata(rawMetadata) : undefined;

  try {
    await prisma.auditLog.create({
      data: {
        actorId,
        activeRole,
        action,
        targetType,
        targetId,
        fromStatus,
        toStatus,
        metadata: sanitizedMetadata,
        ipAddress: ipAddress || '127.0.0.1',
      },
    });
  } catch (err) {
    console.error(
      '[AUDIT_WRITE_ERROR]',
      sanitizeLogInput(err instanceof Error ? err.message : 'Gagal menulis audit log')
    );
  }
}
