import { PrismaClient } from '@prisma/client';

const POSTGRES_PROTO_REGEX = /^postgres(?:ql)?:\/\//i;

/**
 * Membersihkan format DATABASE_URL akibat copy-paste dari file .env ke dashboard hosting
 * (tanda kutip pembungkus, spasi berlebih, atau prefix literal `DATABASE_URL=`),
 * tanpa pernah mencetak nilai rahasia/kredensial ke log.
 */
function resolveDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (raw === undefined) {
    console.error('[PRISMA_DB_URL_CHECK] present=false');
    return undefined;
  }

  let cleaned = raw.trim();
  const hadEdgeWhitespace = cleaned !== raw;
  const hadKeyPrefix = /^DATABASE_URL\s*=/i.test(cleaned);
  if (hadKeyPrefix) {
    cleaned = cleaned.replace(/^DATABASE_URL\s*=\s*/i, '').trim();
  }

  const hadQuotes =
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")));
  if (hadQuotes) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  const hasValidProto = POSTGRES_PROTO_REGEX.test(cleaned);
  if (!hasValidProto) {
    const colonIdx = cleaned.indexOf(':');
    const schemeHint =
      cleaned.length === 0
        ? 'empty'
        : colonIdx > 0 && colonIdx <= 20 && /^[a-zA-Z][a-zA-Z0-9+.-]*$/.test(cleaned.slice(0, colonIdx))
        ? cleaned.slice(0, colonIdx).toLowerCase()
        : 'none';
    console.error(
      `[PRISMA_DB_URL_CHECK] present=true validProto=false length=${cleaned.length} scheme=${schemeHint} hadQuotes=${hadQuotes} hadKeyPrefix=${hadKeyPrefix} hadEdgeWhitespace=${hadEdgeWhitespace}`
    );
    return undefined;
  }

  if (hadQuotes || hadKeyPrefix || hadEdgeWhitespace) {
    console.warn(
      `[PRISMA_DB_URL_CHECK] normalized=true hadQuotes=${hadQuotes} hadKeyPrefix=${hadKeyPrefix} hadEdgeWhitespace=${hadEdgeWhitespace}`
    );
    return cleaned;
  }

  return undefined;
}

const normalizedDatabaseUrl = resolveDatabaseUrl();

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(normalizedDatabaseUrl
      ? { datasources: { db: { url: normalizedDatabaseUrl } } }
      : {}),
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

globalForPrisma.prisma = prisma;

export default prisma;
