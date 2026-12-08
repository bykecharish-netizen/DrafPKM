/**
 * Helper path & URL berbasis NEXT_PUBLIC_BASE_PATH untuk kompatibilitas
 * hosting di root maupun subpath (misal /kelompok_1 pada cPanel).
 */
export function getBasePath(): string {
  const raw = process.env.NEXT_PUBLIC_BASE_PATH || '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '/') {
    return '';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.replace(/\/+$/, '');
}

/**
 * Menambahkan prefix basePath secara idempoten ke path internal.
 */
export function withBasePath(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getBasePath();
  if (!base) {
    return normalizedPath;
  }
  if (normalizedPath === base || normalizedPath.startsWith(`${base}/`)) {
    return normalizedPath;
  }
  if (normalizedPath === '/') {
    return `${base}/`;
  }
  return `${base}${normalizedPath}`;
}

/**
 * Helper URL endpoint API yang mendukung NEXT_PUBLIC_BASE_PATH.
 */
export function apiUrl(path: string): string {
  return withBasePath(path);
}

/**
 * Menghapus prefix NEXT_PUBLIC_BASE_PATH dari pathname request bila ada.
 */
export function stripBasePath(pathname: string): string {
  const base = getBasePath();
  if (!base) {
    return pathname;
  }
  if (pathname === base) {
    return '/';
  }
  if (pathname.startsWith(`${base}/`)) {
    return pathname.slice(base.length) || '/';
  }
  return pathname;
}
