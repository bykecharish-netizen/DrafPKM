/**
 * Real Route-Handler & Security Module Verification Harness (OWASP ASVS v5.0.0 L1 — V6 & V7)
 * Mengeksekusi KODE AKTUAL `src/lib/**` dan `src/app/api/**` melalui `globalThis.prisma`
 * in-memory store saat database eksternal (Supabase) tidak dapat dijangkau di localhost.
 */

import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { Role, VerificationStatus, AvailabilityStatus } from '@prisma/client';

interface MemUserRole {
  id: string;
  userId: string;
  role: Role;
  isActive: boolean;
  assignedBy?: string | null;
  skPenunjukan?: string | null;
}

interface MemUser {
  id: string;
  nip: string;
  email: string;
  passwordHash: string;
  namaLengkap: string;
  gelar: string | null;
  jabatan: string | null;
  prodi: string | null;
  kelompokKeilmuan: string | null;
  noHp: string | null;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  verificationStatus: VerificationStatus;
  availabilityStatus: AvailabilityStatus;
}

interface MemSession {
  id: string;
  userId: string;
  tokenHash: string;
  activeRole: Role;
  ipAddress: string | null;
  userAgent: string | null;
  lastActivityAt: Date;
  expiresAt: Date;
  createdAt: Date;
}

interface MemAuditLog {
  id: string;
  actorId: string | null;
  activeRole: Role | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: Date;
}

function createInMemoryPrisma() {
  const users = new Map<string, MemUser>();
  const userRoles: MemUserRole[] = [];
  const sessions = new Map<string, MemSession>();
  const auditLogs: MemAuditLog[] = [];

  function attachUser(u: MemUser, include?: Record<string, unknown>) {
    const out: Record<string, unknown> = { ...u };
    if (include?.roles) {
      const rolesCfg = include.roles as { where?: { isActive?: boolean } } | boolean;
      out.roles = userRoles.filter((r) => {
        if (r.userId !== u.id) return false;
        if (typeof rolesCfg === 'object' && rolesCfg.where?.isActive !== undefined) {
          return r.isActive === rolesCfg.where.isActive;
        }
        return true;
      });
    }
    return out;
  }

  function matchWhere(obj: Record<string, unknown>, where?: Record<string, unknown>): boolean {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((clause) => matchWhere(obj, clause as Record<string, unknown>))) return false;
        continue;
      }
      const actual = obj[k];
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        const cond = v as Record<string, unknown>;
        if ('equals' in cond) {
          if (cond.mode === 'insensitive') {
            if (String(actual ?? '').toLowerCase() !== String(cond.equals ?? '').toLowerCase()) {
              return false;
            }
          } else if (actual !== cond.equals) {
            return false;
          }
        }
        if ('in' in cond && Array.isArray(cond.in)) {
          if (!cond.in.includes(actual)) return false;
        }
        if ('not' in cond) {
          if (actual === cond.not) return false;
        }
        if ('gte' in cond && cond.gte instanceof Date) {
          if (!(actual instanceof Date) || actual.getTime() < cond.gte.getTime()) return false;
        }
      } else if (actual !== v) {
        return false;
      }
    }
    return true;
  }

  const client = {
    user: {
      async findUnique(args: { where: { id?: string; nip?: string }; include?: Record<string, unknown> }) {
        const found = [...users.values()].find((u) =>
          args.where.id ? u.id === args.where.id : u.nip === args.where.nip
        );
        return found ? attachUser(found, args.include) : null;
      },
      async findFirst(args: {
        where?: Record<string, unknown>;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const found = [...users.values()].find((u) =>
          matchWhere(u as unknown as Record<string, unknown>, args.where)
        );
        if (!found) return null;
        const effectiveInclude = args.include ?? (args.select?.roles ? { roles: args.select.roles } : undefined);
        return attachUser(found, effectiveInclude);
      },
      async update(args: {
        where: { id: string };
        data: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const u = users.get(args.where.id);
        if (!u) throw new Error('User not found');
        for (const [k, v] of Object.entries(args.data)) {
          if (v && typeof v === 'object' && 'increment' in (v as Record<string, unknown>)) {
            const inc = Number((v as Record<string, unknown>).increment || 0);
            (u as unknown as Record<string, unknown>)[k] =
              Number((u as unknown as Record<string, unknown>)[k] || 0) + inc;
          } else {
            (u as unknown as Record<string, unknown>)[k] = v;
          }
        }
        return attachUser(u, { roles: { where: { isActive: true } } });
      },
    },
    userRole: {
      async findFirst(args: { where?: Record<string, unknown> }) {
        return (
          userRoles.find((r) => matchWhere(r as unknown as Record<string, unknown>, args.where)) ??
          null
        );
      },
      async deleteMany(args: { where?: { userId?: string } }) {
        let count = 0;
        for (let i = userRoles.length - 1; i >= 0; i--) {
          if (!args.where?.userId || userRoles[i].userId === args.where.userId) {
            userRoles.splice(i, 1);
            count++;
          }
        }
        return { count };
      },
      async createMany(args: { data: Array<Omit<MemUserRole, 'id'>> }) {
        for (const row of args.data) {
          userRoles.push({ id: crypto.randomUUID(), ...row });
        }
        return { count: args.data.length };
      },
    },
    session: {
      async create(args: { data: Omit<MemSession, 'id'> }) {
        const row: MemSession = { id: crypto.randomUUID(), ...args.data };
        sessions.set(row.id, row);
        return row;
      },
      async findUnique(args: { where: { tokenHash?: string; id?: string }; include?: Record<string, unknown> }) {
        const found = [...sessions.values()].find((s) =>
          args.where.tokenHash ? s.tokenHash === args.where.tokenHash : s.id === args.where.id
        );
        if (!found) return null;
        const user = users.get(found.userId);
        if (!user) return null;
        return {
          ...found,
          user: attachUser(user, { roles: true }),
        };
      },
      async update(args: { where: { id: string }; data: Partial<MemSession> }) {
        const s = sessions.get(args.where.id);
        if (!s) throw new Error('Session not found');
        Object.assign(s, args.data);
        return s;
      },
      async delete(args: { where: { id: string } }) {
        const s = sessions.get(args.where.id);
        if (s) sessions.delete(args.where.id);
        return s ?? null;
      },
      async deleteMany(args: { where?: Record<string, unknown> }) {
        let count = 0;
        for (const [id, s] of sessions.entries()) {
          if (matchWhere(s as unknown as Record<string, unknown>, args.where)) {
            sessions.delete(id);
            count++;
          }
        }
        return { count };
      },
    },
    auditLog: {
      async create(args: { data: Partial<MemAuditLog> }) {
        const row: MemAuditLog = {
          id: crypto.randomUUID(),
          actorId: args.data.actorId ?? null,
          activeRole: args.data.activeRole ?? null,
          action: args.data.action ?? 'EVENT',
          targetType: args.data.targetType ?? null,
          targetId: args.data.targetId ?? null,
          fromStatus: args.data.fromStatus ?? null,
          toStatus: args.data.toStatus ?? null,
          metadata: args.data.metadata ?? null,
          ipAddress: args.data.ipAddress ?? null,
          createdAt: args.data.createdAt ?? new Date(),
        };
        auditLogs.push(row);
        return row;
      },
      async findFirst(args: { where?: Record<string, unknown>; orderBy?: { createdAt?: 'desc' | 'asc' } }) {
        const matches = auditLogs.filter((l) =>
          matchWhere(l as unknown as Record<string, unknown>, args.where)
        );
        matches.sort((a, b) =>
          args.orderBy?.createdAt === 'asc'
            ? a.createdAt.getTime() - b.createdAt.getTime()
            : b.createdAt.getTime() - a.createdAt.getTime()
        );
        return matches[0] ?? null;
      },
      async findMany(args: {
        where?: Record<string, unknown>;
        orderBy?: { createdAt?: 'desc' | 'asc' };
        take?: number;
      }) {
        const matches = auditLogs.filter((l) =>
          matchWhere(l as unknown as Record<string, unknown>, args.where)
        );
        matches.sort((a, b) =>
          args.orderBy?.createdAt === 'asc'
            ? a.createdAt.getTime() - b.createdAt.getTime()
            : b.createdAt.getTime() - a.createdAt.getTime()
        );
        return args.take ? matches.slice(0, args.take) : matches;
      },
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      return fn(client);
    },
    __seed(user: MemUser, roles: Role[]) {
      users.set(user.id, user);
      for (const role of roles) {
        userRoles.push({ id: crypto.randomUUID(), userId: user.id, role, isActive: true });
      }
    },
    __sessions: sessions,
  };

  return client;
}

const memPrisma = createInMemoryPrisma();
(globalThis as unknown as { prisma: unknown }).prisma = memPrisma;

function makeRequest(
  pathStr: string,
  options: { method?: string; body?: unknown; cookie?: string; ip?: string } = {}
): NextRequest {
  const headers = new Headers({
    'content-type': 'application/json',
    origin: 'http://localhost:3000',
    referer: 'http://localhost:3000/',
    'user-agent': 'ASVS-V6-V7-Harness/1.0',
  });
  if (options.cookie) headers.set('cookie', options.cookie);
  if (options.ip) headers.set('x-forwarded-for', options.ip);

  return new NextRequest(`http://localhost:3000${pathStr}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function readSetCookie(res: Response): { name: string; value: string; raw: string; pair: string } | null {
  const list =
    typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie')].filter(Boolean) as string[];
  for (const raw of list) {
    const m = raw.match(/^(?:(__Host-session|pkm_session|__Secure-session_token|session_token))=([^;]*)/);
    if (m && m[2]) {
      return { name: m[1], value: m[2], raw, pair: `${m[1]}=${m[2]}` };
    }
  }
  return null;
}

const results: Array<{ control: string; title: string; passed: boolean; detail: string }> = [];
function record(control: string, title: string, passed: boolean, detail: string) {
  results.push({ control, title, passed, detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${control} | ${title} — ${detail}`);
}

async function run() {
  const [
    passwordMod,
    policyMod,
    sessionMod,
    auditMod,
    loginRoute,
    changePwdRoute,
    issueCodeRoute,
    activateRoute,
    logoutRoute,
    meRoute,
    switchRoleRoute,
    adminUserRoute,
    rbacMod,
  ] = await Promise.all([
    import('../src/lib/auth/password'),
    import('../src/lib/security/password-policy'),
    import('../src/lib/auth/session'),
    import('../src/lib/security/audit'),
    import('../src/app/api/auth/login/route'),
    import('../src/app/api/auth/change-password/route'),
    import('../src/app/api/auth/activation-code/route'),
    import('../src/app/api/auth/activate/route'),
    import('../src/app/api/auth/logout/route'),
    import('../src/app/api/auth/me/route'),
    import('../src/app/api/auth/switch-role/route'),
    import('../src/app/api/admin/users/[id]/route'),
    import('../src/lib/rbac/requireRole'),
  ]);

  const userId = crypto.randomUUID();
  const adminId = crypto.randomUUID();
  const userNip = '199105052020011001';
  const adminNip = '198001012005011001';
  const initPass = 'KataSandiAwalUjiAman2026!';
  const adminPass = 'KataSandiAdminUjiAman2026!';

  memPrisma.__seed(
    {
      id: userId,
      nip: userNip,
      email: 'pemohon.uji@poltekssn.ac.id',
      passwordHash: await passwordMod.hashPassword(initPass),
      namaLengkap: 'Pemohon Uji ASVS',
      gelar: 'M.Kom.',
      jabatan: 'Dosen',
      prodi: 'Rekayasa Keamanan Siber',
      kelompokKeilmuan: 'Kriptografi',
      noHp: '081234567890',
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      verificationStatus: VerificationStatus.VERIFIED,
      availabilityStatus: AvailabilityStatus.AKTIF,
    },
    [Role.PEMOHON]
  );

  memPrisma.__seed(
    {
      id: adminId,
      nip: adminNip,
      email: 'kapus.uji@poltekssn.ac.id',
      passwordHash: await passwordMod.hashPassword(adminPass),
      namaLengkap: 'Kapus Uji ASVS',
      gelar: 'Dr.',
      jabatan: 'Kepala Pusat PPM',
      prodi: 'Pusat PPM',
      kelompokKeilmuan: 'Keamanan Siber',
      noHp: '081298765432',
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      verificationStatus: VerificationStatus.VERIFIED,
      availabilityStatus: AvailabilityStatus.AKTIF,
    },
    [Role.KAPUS_PPM]
  );

  // 6.2.4 dict size
  record(
    'v5.0.0-6.2.4 (module)',
    'COMMON_PASSWORDS_COUNT >= 3.000 di modul runtime',
    policyMod.getCommonPasswordsCount() >= 3000,
    `COMMON_PASSWORDS_COUNT=${policyMod.getCommonPasswordsCount()}`
  );

  // 7.2.1 unauth guard
  const unauthMe = await meRoute.GET(makeRequest('/api/auth/me'));
  const unauthRbac = await rbacMod.requireAuth(makeRequest('/api/proposals'), 'TEST_UNAUTH');
  record(
    'v5.0.0-7.2.1',
    'Verifikasi sesi di backend tepercaya (me & requireAuth)',
    unauthMe.status === 401 && !unauthRbac.authorized && unauthRbac.response.status === 401,
    `GET /api/auth/me unauth -> ${unauthMe.status}; requireAuth unauth -> ${!unauthRbac.authorized ? unauthRbac.response.status : 200}`
  );

  // Login 1 -> 7.2.2 & 7.2.3
  const login1 = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.10',
      body: { identifier: userNip, password: initPass },
    })
  );
  const c1 = readSetCookie(login1);
  const entropyBits = c1 ? Buffer.from(c1.value, 'base64url').length * 8 : 0;
  const storedSession1 = [...memPrisma.__sessions.values()][0];
  const hashMatches =
    Boolean(c1 && storedSession1) &&
    storedSession1.tokenHash !== c1!.value &&
    storedSession1.tokenHash === sessionMod.hashSessionToken(c1!.value);

  // Verifikasi nama & Path cookie: root prod (__Host-session), subpath prod (__Secure-pkm_session), & dev (pkm_session)
  const prevEnv = process.env.NODE_ENV;
  const prevBasePath = process.env.NEXT_PUBLIC_BASE_PATH;
  (process.env as Record<string, string>).NODE_ENV = 'production';
  process.env.NEXT_PUBLIC_BASE_PATH = '';
  const prodCookieName = sessionMod.getSessionCookieName();
  const prodOpts = sessionMod.getSessionCookieOptions();
  process.env.NEXT_PUBLIC_BASE_PATH = '/kelompok_1';
  const subpathCookieName = sessionMod.getSessionCookieName();
  const subpathOpts = sessionMod.getSessionCookieOptions();
  (process.env as Record<string, string>).NODE_ENV = 'development';
  process.env.NEXT_PUBLIC_BASE_PATH = '';
  const devCookieName = sessionMod.getSessionCookieName();
  const devOpts = sessionMod.getSessionCookieOptions();
  (process.env as Record<string, string>).NODE_ENV = prevEnv ?? 'development';
  if (prevBasePath === undefined) delete process.env.NEXT_PUBLIC_BASE_PATH;
  else process.env.NEXT_PUBLIC_BASE_PATH = prevBasePath;

  record(
    'v5.0.0-7.2.2',
    'Token sesi dinamis tersimpan sebagai hash SHA-256 di DB',
    login1.status === 200 && Boolean(c1) && hashMatches,
    `Login HTTP ${login1.status}, token tidak disimpan plaintext di DB (SHA-256 hash terverifikasi)`
  );
  record(
    'v5.0.0-7.2.3',
    'Entropi CSPRNG >= 128-bit & isolasi cookie root/subpath/dev',
    Boolean(c1) &&
      /^[A-Za-z0-9_-]{43}$/.test(c1!.value) &&
      entropyBits === 256 &&
      prodCookieName === '__Host-session' &&
      prodOpts.secure === true &&
      prodOpts.httpOnly === true &&
      prodOpts.path === '/' &&
      !('domain' in prodOpts) &&
      subpathCookieName === '__Secure-pkm_session' &&
      subpathOpts.secure === true &&
      subpathOpts.httpOnly === true &&
      subpathOpts.path === '/kelompok_1' &&
      !('domain' in subpathOpts) &&
      devCookieName === 'pkm_session' &&
      devOpts.secure === false &&
      devOpts.path === '/',
    `Token=43c (${entropyBits}-bit), root=${prodCookieName}(Path=/), subpath=${subpathCookieName}(Path=/kelompok_1), dev=${devCookieName}(Secure=false)`
  );

  // 7.2.4: Regenerasi sesi saat login ulang
  const login2 = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c1!.pair,
      body: { identifier: userNip, password: initPass },
    })
  );
  const c2 = readSetCookie(login2);
  const replayC1 = await meRoute.GET(makeRequest('/api/auth/me', { cookie: c1!.pair }));
  const verifyC2 = await meRoute.GET(makeRequest('/api/auth/me', { cookie: c2!.pair }));
  record(
    'v5.0.0-7.2.4',
    'Regenerasi token sesi saat login & pencabutan token lama',
    login2.status === 200 &&
      Boolean(c2) &&
      c2!.value !== c1!.value &&
      replayC1.status === 401 &&
      verifyC2.status === 200,
    `Token berubah (${c2!.value !== c1!.value}), replay token lama -> HTTP ${replayC1.status}, token baru -> HTTP ${verifyC2.status}`
  );

  // 6.2.1: Penolakan < 12 karakter
  const shortPwd = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c2!.pair,
      body: { currentPassword: initPass, newPassword: 'pendek11chr' },
    })
  );
  record(
    'v5.0.0-6.2.1',
    'Penolakan kata sandi < 12 karakter',
    shortPwd.status === 400,
    `"pendek11chr" (11 char) -> HTTP ${shortPwd.status}`
  );

  // 6.2.4: Penolakan top 3000 common password (>= 12 karakter)
  const common1 = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c2!.pair,
      body: { currentPassword: initPass, newPassword: 'password1234' },
    })
  );
  const common2 = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c2!.pair,
      body: { currentPassword: initPass, newPassword: 'indonesia2026' },
    })
  );
  record(
    'v5.0.0-6.2.4',
    'Penolakan kata sandi dalam daftar top 3.000',
    common1.status === 400 && common2.status === 400,
    `"password1234" -> HTTP ${common1.status}, "indonesia2026" -> HTTP ${common2.status}`
  );

  // 6.2.3: currentPassword salah ditolak 401
  const wrongCur = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c2!.pair,
      body: { currentPassword: 'SalahPasswordLama!', newPassword: 'kampus siber aman selalu' },
    })
  );
  record(
    'v5.0.0-6.2.3',
    'Ganti kata sandi wajib verifikasi currentPassword',
    wrongCur.status === 401,
    `currentPassword salah -> HTTP ${wrongCur.status}`
  );

  // 6.2.2 & 6.2.5: Passphrase tanpa huruf besar/angka/simbol sukses + regenerasi sesi
  const passphrase = 'kampus siber aman selalu';
  const changeOk = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c2!.pair,
      body: { currentPassword: initPass, newPassword: passphrase },
    })
  );
  const c3 = readSetCookie(changeOk);
  const replayC2AfterPwdChange = await meRoute.GET(makeRequest('/api/auth/me', { cookie: c2!.pair }));
  record(
    'v5.0.0-6.2.2',
    'Ganti kata sandi sukses untuk pengguna terautentikasi (+ regenerasi sesi)',
    changeOk.status === 200 && Boolean(c3) && c3!.value !== c2!.value && replayC2AfterPwdChange.status === 401,
    `POST /api/auth/change-password -> HTTP ${changeOk.status}, replay token lama -> HTTP ${replayC2AfterPwdChange.status}`
  );
  record(
    'v5.0.0-6.2.5',
    'Passphrase "kampus siber aman selalu" diterima tanpa aturan komposisi',
    changeOk.status === 200,
    `Passphrase huruf kecil + spasi diterima penuh (HTTP ${changeOk.status})`
  );

  // 6.2.8: Exact raw password (spasi awal/akhir, case-sensitive, >72-byte tanpa truncation)
  const longExact =
    '  Sandi Panjang Melebihi Tujuh Puluh Dua Byte Untuk Uji Non Truncation 2026! A  ';
  const setLong = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.10',
      cookie: c3!.pair,
      body: { currentPassword: passphrase, newPassword: longExact },
    })
  );
  const tryTrim = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.21',
      body: { identifier: userNip, password: longExact.trim() },
    })
  );
  const tryLower = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.22',
      body: { identifier: userNip, password: longExact.toLowerCase() },
    })
  );
  const tryDiff78 = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.23',
      body: { identifier: userNip, password: longExact.slice(0, -3) + 'B  ' },
    })
  );
  const tryExact = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.24',
      body: { identifier: userNip, password: longExact },
    })
  );
  record(
    'v5.0.0-6.2.8',
    'Verifikasi eksak tanpa trim, tanpa lowercase, tanpa pemotongan 72-byte (scrypt)',
    setLong.status === 200 &&
      tryTrim.status === 401 &&
      tryLower.status === 401 &&
      tryDiff78.status === 401 &&
      tryExact.status === 200,
    `Trim=${tryTrim.status}, Lower=${tryLower.status}, Diff@byte78=${tryDiff78.status}, Exact(80B)=${tryExact.status}`
  );

  // 6.3.1: Simulasi brute-force memicu 429 cooldown di IP penyerang TANPA mengunci IP sah
  const attackerIp = '203.0.113.88';
  const bruteStatuses: number[] = [];
  let retryAfterHeader: string | null = null;
  for (let i = 0; i < 6; i++) {
    const resp = await loginRoute.POST(
      makeRequest('/api/auth/login', {
        method: 'POST',
        ip: attackerIp,
        body: { identifier: userNip, password: `SalahBrute-${i}` },
      })
    );
    bruteStatuses.push(resp.status);
    if (resp.status === 429) {
      retryAfterHeader = resp.headers.get('retry-after');
      break;
    }
  }
  const legitOtherIp = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.77',
      body: { identifier: userNip, password: longExact },
    })
  );
  const c5 = readSetCookie(legitOtherIp);
  record(
    'v5.0.0-6.3.1',
    'Rate limit & adaptive cooldown tanpa malicious account lockout lintas-IP',
    bruteStatuses.includes(429) && Number(retryAfterHeader) > 0 && legitOtherIp.status === 200,
    `IP penyerang (${attackerIp}) -> [${bruteStatuses.join(', ')}] (Retry-After=${retryAfterHeader}s); IP sah -> HTTP ${legitOtherIp.status}`
  );

  // 7.4.1: Logout membatalkan sesi di server (replay ditolak 401)
  const logoutResp = await logoutRoute.POST(
    makeRequest('/api/auth/logout', {
      method: 'POST',
      ip: '198.51.100.77',
      cookie: c5!.pair,
      body: {},
    })
  );
  const replayAfterLogout = await meRoute.GET(makeRequest('/api/auth/me', { cookie: c5!.pair }));
  record(
    'v5.0.0-7.4.1',
    'Invalidasi sesi penuh di server saat logout (replay ditolak 401)',
    logoutResp.status === 200 && replayAfterLogout.status === 401,
    `POST /api/auth/logout -> HTTP ${logoutResp.status}, replay token lama -> HTTP ${replayAfterLogout.status}`
  );

  // Login admin untuk uji 6.4.1 & 7.4.2
  const adminLogin = await loginRoute.POST(
    makeRequest('/api/auth/login', {
      method: 'POST',
      ip: '198.51.100.90',
      body: { identifier: adminNip, password: adminPass },
    })
  );
  const adminCookie = readSetCookie(adminLogin);

  // 6.4.1: Kode aktivasi CSPRNG sekali pakai, kedaluwarsa singkat, memaksa ganti sandi
  const issueResp = await issueCodeRoute.POST(
    makeRequest('/api/auth/activation-code', {
      method: 'POST',
      ip: '198.51.100.90',
      cookie: adminCookie!.pair,
      body: { nip: userNip, ttlMinutes: 10 },
    })
  );
  const issueJson = await issueResp.json();
  const activationCode = issueJson?.data?.activationCode as string;

  const redeem1 = await activateRoute.POST(
    makeRequest('/api/auth/activate', {
      method: 'POST',
      ip: '198.51.100.31',
      body: { identifier: userNip, activationCode },
    })
  );
  const redeem1Json = await redeem1.json();
  const activatedCookie = readSetCookie(redeem1);

  const redeemReplay = await activateRoute.POST(
    makeRequest('/api/auth/activate', {
      method: 'POST',
      ip: '198.51.100.32',
      body: { identifier: userNip, activationCode },
    })
  );

  const blockedPkm = await rbacMod.requireAuth(
    makeRequest('/api/proposals', { cookie: activatedCookie!.pair }),
    'TEST_MUST_CHANGE_PWD'
  );
  const blockedBody = !blockedPkm.authorized ? await blockedPkm.response.json() : null;

  const finishChange = await changePwdRoute.POST(
    makeRequest('/api/auth/change-password', {
      method: 'POST',
      ip: '198.51.100.31',
      cookie: activatedCookie!.pair,
      body: {
        currentPassword: activationCode,
        newPassword: 'frasa sandi permanen baru yang aman',
      },
    })
  );
  const finalCookie = readSetCookie(finishChange);
  const allowedPkm = await rbacMod.requireAuth(
    makeRequest('/api/proposals', { cookie: finalCookie!.pair }),
    'TEST_AFTER_CHANGE_PWD'
  );

  record(
    'v5.0.0-6.4.1',
    'Kode aktivasi CSPRNG sekali pakai, berumur pendek, & memaksa ganti sandi',
    issueResp.status === 201 &&
      typeof activationCode === 'string' &&
      activationCode.length === 24 &&
      redeem1.status === 200 &&
      redeem1Json?.mustChangePassword === true &&
      redeemReplay.status === 401 &&
      !blockedPkm.authorized &&
      blockedPkm.response.status === 403 &&
      blockedBody?.code === 'PASSWORD_CHANGE_REQUIRED' &&
      finishChange.status === 200 &&
      allowedPkm.authorized === true,
    `Issue=${issueResp.status} (24c CSPRNG), Redeem1=${redeem1.status}, Replay=${redeemReplay.status}, AksesPKMSebelumGanti=403 (${blockedBody?.code}), GantiSandi=${finishChange.status}, AksesPKMSetelahGanti=200`
  );

  // 7.4.2: Penonaktifan akun memutus seluruh sesi aktif secara atomik
  const deactivateResp = await adminUserRoute.PATCH(
    makeRequest(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      ip: '198.51.100.90',
      cookie: adminCookie!.pair,
      body: { isActive: false },
    }),
    { params: Promise.resolve({ id: userId }) }
  );
  const deactivateJson = await deactivateResp.json();
  const replayMeDeactivated = await meRoute.GET(
    makeRequest('/api/auth/me', { cookie: finalCookie!.pair })
  );
  const replayRbacDeactivated = await rbacMod.requireAuth(
    makeRequest('/api/proposals', { cookie: finalCookie!.pair }),
    'TEST_DEACTIVATED'
  );

  record(
    'v5.0.0-7.4.2',
    'Penonaktifan akun oleh admin memutus seluruh sesi aktif secara atomik',
    deactivateResp.status === 200 &&
      Number(deactivateJson?.sessionsInvalidated) >= 1 &&
      replayMeDeactivated.status === 401 &&
      !replayRbacDeactivated.authorized &&
      replayRbacDeactivated.response.status === 401,
    `PATCH isActive=false -> HTTP ${deactivateResp.status} (sessionsInvalidated=${deactivateJson?.sessionsInvalidated}), replay /api/auth/me=${replayMeDeactivated.status}, replay requireAuth=${!replayRbacDeactivated.authorized ? replayRbacDeactivated.response.status : 200}`
  );

  // V6.3.1 Trusted Proxy IP anti-spoofing di mode produksi
  const savedNodeEnv = process.env.NODE_ENV;
  (process.env as Record<string, string>).NODE_ENV = 'production';
  const ipSpoofedXff = auditMod.extractClientIp(
    new Headers({ 'x-forwarded-for': '1.2.3.4, 203.0.113.42' })
  );
  const ipVercelPriority = auditMod.extractClientIp(
    new Headers({
      'x-forwarded-for': '1.2.3.4',
      'x-vercel-forwarded-for': '198.51.100.50',
    })
  );
  (process.env as Record<string, string>).NODE_ENV = savedNodeEnv ?? 'development';
  record(
    'v5.0.0-6.3.1 (proxy IP)',
    'extractClientIp kebal X-Forwarded-For spoofing di produksi',
    ipSpoofedXff === '203.0.113.42' && ipVercelPriority === '198.51.100.50',
    `XFF rightmost=${ipSpoofedXff}, x-vercel-forwarded-for priority=${ipVercelPriority}`
  );

  // V8.2.1 & V8.2.2 Anti-Privilege Escalation pada activation-code
  const direkturId = crypto.randomUUID();
  const direkturNip = '197001011995011001';
  memPrisma.__seed(
    {
      id: direkturId,
      nip: direkturNip,
      email: 'direktur.uji@poltekssn.ac.id',
      passwordHash: await passwordMod.hashPassword('KataSandiDirekturUji2026!'),
      namaLengkap: 'Direktur Uji ASVS',
      gelar: 'Dr.',
      jabatan: 'Direktur',
      prodi: null,
      kelompokKeilmuan: null,
      noHp: null,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      verificationStatus: VerificationStatus.VERIFIED,
      availabilityStatus: AvailabilityStatus.AKTIF,
    },
    [Role.DIREKTUR]
  );
  const kapusEscalationAttempt = await issueCodeRoute.POST(
    makeRequest('/api/auth/activation-code', {
      method: 'POST',
      ip: '198.51.100.90',
      cookie: adminCookie!.pair,
      body: { nip: direkturNip },
    })
  );
  record(
    'v5.0.0-8.2.1/8.2.2',
    'Anti-privilege escalation: KAPUS_PPM ditolak menerbitkan kode aktivasi untuk DIREKTUR',
    kapusEscalationAttempt.status === 403,
    `KAPUS_PPM -> target DIREKTUR -> HTTP ${kapusEscalationAttempt.status}`
  );

  // V7 switch-role: tolak peran tak dimiliki (403 + sesi lama tetap aktif) & rotasi sesi untuk peran sah
  const unauthorizedSwitch = await switchRoleRoute.POST(
    makeRequest('/api/auth/switch-role', {
      method: 'POST',
      ip: '198.51.100.90',
      cookie: adminCookie!.pair,
      body: { targetRole: 'DIREKTUR' },
    })
  );
  const oldAdminSessionStillAlive = await meRoute.GET(
    makeRequest('/api/auth/me', { cookie: adminCookie!.pair })
  );
  record(
    'v5.0.0-7.2.4 (switch-role)',
    'switch-role menolak peran tak dimiliki (403) & mempertahankan sesi lama',
    unauthorizedSwitch.status === 403 && oldAdminSessionStillAlive.status === 200,
    `KAPUS_PPM -> DIREKTUR -> HTTP ${unauthorizedSwitch.status}, sesi lama /api/auth/me=${oldAdminSessionStillAlive.status}`
  );

  const failed = results.filter((r) => !r.passed).length;
  console.log(
    `\n[HARNESS SUMMARY] ${results.length - failed}/${results.length} LULUS (${failed} GAGAL)`
  );
  if (failed > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error('[HARNESS FATAL]', err);
  process.exitCode = 1;
});
