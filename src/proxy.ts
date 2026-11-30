import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Membangun daftar putih (allowlist) Origin tepercaya untuk CORS & Anti-CSRF (Kontrol 3.4.2 & 3.5.1-3.5.3).
 * DILARANG menggunakan wildcard '*' pada endpoint yang membawa cookie sesi atau data sensitif.
 */
function getTrustedOrigins(request: NextRequest): Set<string> {
  const allowed = new Set<string>([request.nextUrl.origin]);

  // Dukung Host header aktual (berguna di belakang reverse proxy / Vercel production)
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
      // Abaikan nilai env URL tidak valid
    }
  }

  return allowed;
}

/**
 * Memeriksa apakah header Referer (jika dikirim oleh klien) berasal dari origin tepercaya.
 */
function isRefererAllowed(referer: string | null, trustedOrigins: Set<string>): boolean {
  if (!referer) return true;
  try {
    const refOrigin = new URL(referer).origin;
    return trustedOrigins.has(refOrigin);
  } catch {
    return false;
  }
}

/**
 * [Kontrol 2.3.1, 3.3.1, 3.4.2, 3.5.1-3.5.3]
 * Proxy Gerbang Pertama Sisi Server (Next.js 16 Server Boundary Guard):
 * 1. Pembatasan CORS allowlist tanpa wildcard '*' untuk seluruh /api/* dan /dashboard/*.
 * 2. Proteksi Anti-CSRF berlapis (Origin allowlist, Referer allowlist, Sec-Fetch-Site, & Content-Type)
 *    pada seluruh metode mutasi /api/*.
 * 3. Proteksi halaman /dashboard dan API terproteksi (/api/proposals, /api/reviews, /api/users, /api/admin, /api/auth/switch-role)
 *    terhadap permintaan tanpa cookie sesi (mendukung __Secure-session_token dan session_token).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionToken =
    request.cookies.get('__Secure-session_token')?.value ||
    request.cookies.get('session_token')?.value;
  const trustedOrigins = getTrustedOrigins(request);
  const origin = request.headers.get('origin');
  const isOriginAllowed = origin ? trustedOrigins.has(origin) : true;

  // 1. Proteksi Halaman Dasbor: blokir Origin asing & arahkan pengguna yang belum masuk ke gerbang utama (/)
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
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
      const gatewayUrl = new URL('/', request.url);
      return NextResponse.redirect(gatewayUrl);
    }

    const dashResponse = NextResponse.next();
    dashResponse.headers.set('Vary', 'Origin');
    dashResponse.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return dashResponse;
  }

  // 2. Pengamanan Lapisan HTTP untuk seluruh endpoint /api/* (CORS Allowlist & Anti-CSRF)
  if (pathname.startsWith('/api/')) {
    // 2a. Tolak Origin lintas domain di luar allowlist (Kontrol 3.4.2 & 3.5.1)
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

    // 2b. Tangani Preflight OPTIONS secara eksplisit hanya untuk origin terpercaya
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

    // 2c. Anti-CSRF berlapis pada metode mutasi (Kontrol 3.5.1, 3.5.2, 3.5.3)
    if (MUTATING_METHODS.has(request.method)) {
      const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase().trim();
      if (secFetchSite === 'cross-site') {
        return NextResponse.json(
          { error: 'Permintaan lintas situs (CSRF) ditolak' },
          {
            status: 403,
            headers: {
              Vary: 'Origin',
              'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            },
          }
        );
      }

      // Validasi Referer lintas situs saat header Referer dikirim (mitigasi CSRF tanpa Origin)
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

      // Tolak simple-request CSRF content-type (form-urlencoded / text/plain)
      // dan tolak body tanpa Content-Type yang sah (izinkan body kosong misal POST /api/auth/logout)
      const contentType = (request.headers.get('content-type') || '').toLowerCase().trim();
      const contentLength = Number(request.headers.get('content-length') || '0');
      const hasTransferEncoding = Boolean(request.headers.get('transfer-encoding'));
      const isAllowedContentType =
        contentType.includes('application/json') || contentType.includes('multipart/form-data');

      if ((contentType && !isAllowedContentType) || (!contentType && (contentLength > 0 || hasTransferEncoding))) {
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

    // 3. Proteksi Endpoint API Terproteksi (Kontrol 2.3.1 - No Skipping Steps)
    const isProtectedApi =
      pathname.startsWith('/api/proposals') ||
      pathname.startsWith('/api/reviews') ||
      pathname.startsWith('/api/users') ||
      pathname.startsWith('/api/admin') ||
      pathname.startsWith('/api/auth/switch-role');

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
    '/dashboard',
    '/dashboard/:path*',
    '/api/:path*',
  ],
};
