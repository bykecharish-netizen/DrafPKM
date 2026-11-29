/**
 * Modul Sanitasi Anti-XSS & Validasi URL Aman (OWASP ASVS Level 1 - Kontrol 1.2.1, 1.2.2, 1.3.1)
 *
 * Implementasi murni TypeScript tanpa ketergantungan jsdom/isomorphic-dompurify pada runtime server
 * agar 100% kompatibel dan bebas crash (FUNCTION_INVOCATION_FAILED) pada lingkungan Vercel Serverless.
 */

const ALLOWED_HTML_TAGS = new Set([
  'b',
  'i',
  'em',
  'strong',
  'a',
  'p',
  'br',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'span',
]);

const ALLOWED_HTML_ATTRS = new Set(['href', 'title', 'target', 'rel', 'class']);

const DANGEROUS_BLOCK_PATTERN =
  /<\s*(script|style|iframe|object|embed|svg|math|template|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_SINGLE_PATTERN =
  /<\s*(script|style|iframe|object|embed|svg|math|template|noscript)\b[^>]*\/?>/gi;

function stripDangerousBlocks(input: string): string {
  let result = input.replace(/<!--[\s\S]*?-->/g, '');
  let previous = '';
  // Iterasi untuk mencegah bypass bersarang (mis. <scr<script>ipt>)
  while (result !== previous) {
    previous = result;
    result = result
      .replace(DANGEROUS_BLOCK_PATTERN, '')
      .replace(DANGEROUS_SINGLE_PATTERN, '');
  }
  return result;
}

function escapeAttrValue(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeHref(href: string): boolean {
  const cleaned = href.replace(/[\u0000-\u0020]+/g, '').trim().toLowerCase();
  if (!cleaned) return false;
  if (
    cleaned.startsWith('javascript:') ||
    cleaned.startsWith('vbscript:') ||
    cleaned.startsWith('data:') ||
    cleaned.startsWith('file:')
  ) {
    return false;
  }
  return (
    cleaned.startsWith('https://') ||
    cleaned.startsWith('http://') ||
    cleaned.startsWith('mailto:') ||
    cleaned.startsWith('/') ||
    cleaned.startsWith('#')
  );
}

function sanitizeTagAttributes(rawAttrs: string): string {
  if (!rawAttrs || !rawAttrs.trim()) return '';
  const safeParts: string[] = [];

  rawAttrs.replace(
    /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g,
    (_full, rawName: string, dq?: string, sq?: string, uq?: string) => {
      const attrName = rawName.toLowerCase();
      // Tolak semua event handler (on*) dan atribut data-*
      if (attrName.startsWith('on') || attrName.startsWith('data-')) {
        return '';
      }
      if (!ALLOWED_HTML_ATTRS.has(attrName)) {
        return '';
      }
      const rawVal = (dq ?? sq ?? uq ?? '').trim();
      if (attrName === 'href' && !isSafeHref(rawVal)) {
        return '';
      }
      if (attrName === 'target' && !['_blank', '_self'].includes(rawVal)) {
        return '';
      }
      safeParts.push(`${attrName}="${escapeAttrValue(rawVal)}"`);
      return '';
    }
  );

  return safeParts.length > 0 ? ` ${safeParts.join(' ')}` : '';
}

/**
 * Sanitasi HTML berbasis allowlist ketat untuk konten kaya teks (misal: Catatan Telaah Reviewer).
 * Membuang tag berbahaya seperti <script>, <iframe>, <object>, <embed>, serta atribut on* (onerror, onload).
 */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== 'string') return '';

  const withoutDangerous = stripDangerousBlocks(dirty);

  const sanitized = withoutDangerous.replace(
    /<\s*(\/?)\s*([a-zA-Z0-9]+)([^>]*)>/g,
    (_match, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_HTML_TAGS.has(tag)) {
        return '';
      }
      if (slash === '/') {
        return tag === 'br' ? '' : `</${tag}>`;
      }
      if (tag === 'br') {
        return '<br>';
      }
      const cleanAttrs = sanitizeTagAttributes(rawAttrs);
      return `<${tag}${cleanAttrs}>`;
    }
  );

  return sanitized.trim();
}

/**
 * Sanitasi teks murni (plain text, misal: Judul Proposal, Nama, NIP/NPM).
 * Menghapus SELURUH tag HTML dan karakter injeksi sehingga tidak menyisakan tag HTML apa pun.
 */
export function sanitizePlainText(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== 'string') return '';

  const withoutDangerous = stripDangerousBlocks(dirty);
  // Hapus seluruh tag HTML tersisa serta karakter kontrol CRLF/tab
  const stripped = withoutDangerous
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .replace(/[\r\n\t]/g, ' ')
    .trim();

  return stripped;
}

/**
 * Validasi URL Aman (Kontrol 1.2.2 - Safe URL)
 * Menolak protokol berbahaya seperti javascript:, data:, vbscript:, file:
 * HANYA mengizinkan:
 * 1. Protokol aman: https://
 * 2. Path internal aplikasi: diawali /api/ atau /uploads/ (tanpa path traversal '..')
 */
export function isSafeUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();

  // Tolak protokol berbahaya eksplisit
  const dangerousProtocols = /^(javascript|data|vbscript|file|about):/i;
  if (dangerousProtocols.test(trimmed)) {
    return false;
  }

  // Izinkan path internal yang aman (tanpa path traversal '..')
  if (trimmed.startsWith('/api/') || trimmed.startsWith('/uploads/')) {
    if (trimmed.includes('..')) {
      return false; // Mencegah Path Traversal (CWE-22)
    }
    return true;
  }

  // Izinkan URL eksternal HANYA dengan protokol HTTPS
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Helper validasi URL aman yang melempar exception jika URL tidak aman
 */
export function assertSafeUrl(url: string | null | undefined): string {
  if (!isSafeUrl(url)) {
    throw new Error(
      'Tautan dokumen tidak aman. Hanya protokol https:// atau path internal (/api/, /uploads/) yang diizinkan.'
    );
  }
  return url!.trim();
}
