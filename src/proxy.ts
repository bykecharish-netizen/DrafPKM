import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * [Kontrol 2.3.1 - No Skipping Steps]
 * Proxy Gerbang Pertama Sisi Server (Next.js 16 Server Boundary Guard)
 * Memastikan alur navigasi terkunci rapat:
 * 1. Halaman /dashboard wajib memiliki cookie session_token; pengguna yang belum masuk
 *    langsung diarahkan ke halaman gerbang utama (/) yang hanya menampilkan tombol Masuk / Daftar.
 * 2. Endpoint API terproteksi (/api/proposals, /api/reviews, /api/users, /api/auth/switch-role)
 *    wajib memiliki cookie session_token.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionToken = request.cookies.get('session_token')?.value;

  // 1. Proteksi Halaman Dasbor: arahkan pengguna yang belum masuk ke gerbang utama (/)
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    if (!sessionToken) {
      const gatewayUrl = new URL('/', request.url);
      return NextResponse.redirect(gatewayUrl);
    }
  }

  // 2. Proteksi Endpoint API Terproteksi (Defense-in-depth sebelum masuk requireRole)
  const isProtectedApi =
    pathname.startsWith('/api/proposals') ||
    pathname.startsWith('/api/reviews') ||
    pathname.startsWith('/api/users') ||
    pathname.startsWith('/api/auth/switch-role');

  if (isProtectedApi && !sessionToken) {
    return NextResponse.json(
      { error: 'Sesi telah kedaluwarsa atau tidak terautentikasi (401 Unauthorized)' },
      {
        status: 401,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        },
      }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard',
    '/dashboard/:path*',
    '/api/proposals',
    '/api/proposals/:path*',
    '/api/reviews/:path*',
    '/api/users',
    '/api/users/:path*',
    '/api/auth/switch-role',
  ],
};
