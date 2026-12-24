import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { stripBasePath, withBasePath } from '@/lib/utils/basePath';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const STATIC_PREFIXES = ['/_next/', '/public/', '/images/', '/uploads/'];
const STATIC_EXTENSIONS = /\.(?:ico|png|jpg|jpeg|svg|webp|gif|css|js|map|woff2?|ttf|eot)$/i;

/**
 * Membangun daftar putih Origin tepercaya untuk CORS & Anti-CSRF (ASVS V3 & V5).
 */
function getTrustedOrigins(request: NextRequest): Set<string> {
  const allowed = new Set<string>([request.nextUrl.origin]);

  const forwardedHost = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const forwardedProto =
    request.headers.get('x-forwarded-proto') ||
    (request.nextUrl.protocol ? request.nextUrl.protocol.replace(':', '') : 'https');
  if (forwardedHost) {
    try {
      allowed.add(new URL(`${forwardedProto}://${forwardedHost}`).origin);
    } catch {
      // Abaikan header host tidak valid
    }
  }

  const envOrigins = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ];

  for (const raw of envOrigins) {
    if (!raw) continue;
    try {
      allowed.add(new URL(raw).origin);
    } catch {
      // Abaikan URL env tidak valid
    }
  }

  return allowed;
}

function isRefererAllowed(referer: string | null, trustedOrigins: Set<string>): boolean {
  if (!referer) return false;
  try {
    return trustedOrigins.has(new URL(referer).origin);
  } catch {
    return false;
  }
}

function isStaticAssetPath(normalizedPath: string): boolean {
  if (normalizedPath === '/favicon.ico' || normalizedPath === '/robots.txt') {
    return true;
  }
  if (STATIC_PREFIXES.some((prefix) => normalizedPath.startsWith(prefix))) {
    return true;
  }
  return STATIC_EXTENSIONS.test(normalizedPath);
}

/**
 * Proxy Batas Server Next.js 16:
 * 1. Melewatkan aset statis (/_next, /public, /images, favicon) tanpa hambatan.
 * 2. Menjaga rute /dashboard/** agar wajib memiliki cookie sesi (mendukung NEXT_PUBLIC_BASE_PATH).
 * 3. Menegakkan CORS allowlist dan proteksi CSRF Origin/Referer pada seluruh endpoint mutasi /api/*.
 */
export function proxy(request: NextRequest) {
  const normalizedPath = stripBasePath(request.nextUrl.pathname);

  // 1. Jangan pernah blokir aset statis
  if (isStaticAssetPath(normalizedPath)) {
    return NextResponse.next();
  }

  const sessionToken =
    request.cookies.get('__Host-session')?.value ||
    request.cookies.get('__Secure-pkm_session')?.value ||
    request.cookies.get('pkm_session')?.value ||
    request.cookies.get('__Secure-session_token')?.value ||
    request.cookies.get('session_token')?.value;
  const trustedOrigins = getTrustedOrigins(request);
  const origin = request.headers.get('origin');
  const isOriginAllowed = origin ? trustedOrigins.has(origin) : true;

  // 2. Proteksi Rute Dasbor (/dashboard dan /dashboard/**)
  if (normalizedPath === '/dashboard' || normalizedPath.startsWith('/dashboard/')) {
    if (origin && !isOriginAllowed) {
      return NextResponse.json(
        { error: 'Akses lintas origin tidak diizinkan' },
        {
          status: 403,
          headers: {
            Vary: 'Origin',
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          },
        }
      );
    }

    if (!sessionToken) {
      const gatewayUrl = request.nextUrl.clone();
      gatewayUrl.pathname = request.nextUrl.basePath ? '/' : withBasePath('/');
      gatewayUrl.search = '';
      return NextResponse.redirect(gatewayUrl);
    }

    const dashResponse = NextResponse.next();
    dashResponse.headers.set('Vary', 'Origin');
    dashResponse.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return dashResponse;
  }

  // 3. Proteksi CORS & Anti-CSRF seluruh endpoint /api/*
  if (normalizedPath.startsWith('/api/')) {
    if (origin && !isOriginAllowed) {
      return NextResponse.json(
        { error: 'Akses lintas origin (CORS/CSRF) tidak diizinkan' },
        {
          status: 403,
          headers: {
            Vary: 'Origin',
            'Cross-Origin-Resource-Policy': 'same-origin',
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          },
        }
      );
    }

    if (request.method === 'OPTIONS') {
      const preflightHeaders: Record<string, string> = {
        Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With',
        'Access-Control-Allow-Credentials': 'true',
        'Cross-Origin-Resource-Policy': 'same-origin',
      };
      if (origin && isOriginAllowed) {
        preflightHeaders['Access-Control-Allow-Origin'] = origin;
      }
      return new NextResponse(null, { status: 204, headers: preflightHeaders });
    }

    // Proteksi CSRF untuk seluruh endpoint mutasi (POST/PUT/PATCH/DELETE) — ASVS v5.0.0-3.5.1 s.d. 3.5.3
    if (MUTATING_METHODS.has(request.method)) {
      const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase().trim();
      const secFetchMode = (request.headers.get('sec-fetch-mode') || '').toLowerCase().trim();
      if (secFetchSite === 'cross-site' || secFetchMode === 'no-cors') {
        return NextResponse.json(
          { error: 'Permintaan lintas situs (CSRF) ditolak' },
          {
            status: 403,
            headers: {
              Vary: 'Origin',
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            },
          }
        );
      }

      const referer = request.headers.get('referer');
      if (referer && !isRefererAllowed(referer, trustedOrigins)) {
        return NextResponse.json(
          { error: 'Permintaan lintas situs (CSRF Referer) ditolak' },
          {
            status: 403,
            headers: {
              Vary: 'Origin',
              'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            },
          }
        );
      }

      // Untuk browser fetch yang mengirim Sec-Fetch-Site/Mode tanpa Origin/Referer
      // ataupun permintaan mutasi bertipe konten non-JSON/multipart:
      const contentType = (request.headers.get('content-type') || '').toLowerCase().trim();
      const contentLength = Number(request.headers.get('content-length') || '0');
      const isAllowedContentType =
        contentType.includes('application/json') || contentType.includes('multipart/form-data');

      if ((contentType && !isAllowedContentType) || (!contentType && contentLength > 0)) {
        return NextResponse.json(
          {
            error:
              'Tipe konten tidak didukung. Gunakan application/json atau multipart/form-data.',
          },
          {
            status: 415,
            headers: {
              'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            },
          }
        );
      }
    }

    const isProtectedApi =
      normalizedPath.startsWith('/api/proposals') ||
      normalizedPath.startsWith('/api/reviews') ||
      normalizedPath.startsWith('/api/users') ||
      normalizedPath.startsWith('/api/directory') ||
      normalizedPath.startsWith('/api/admin') ||
      normalizedPath.startsWith('/api/auth/switch-role') ||
      normalizedPath.startsWith('/api/auth/change-password') ||
      normalizedPath.startsWith('/api/auth/activation-code');

    if (isProtectedApi && !sessionToken) {
      return NextResponse.json(
        { error: 'Sesi telah kedaluwarsa atau tidak terautentikasi (401 Unauthorized)' },
        {
          status: 401,
          headers: {
            Vary: 'Origin',
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          },
        }
      );
    }

    const response = NextResponse.next();
    response.headers.set('Vary', 'Origin');
    response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    if (origin && isOriginAllowed) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Access-Control-Allow-Credentials', 'true');
    }
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|images/|docs/|public/|.*\\.(?:ico|png|jpg|jpeg|svg|webp|gif|css|js|map|woff2?|ttf|eot)$).*)',
  ],
};
