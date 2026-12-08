import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SUITES = [
  {
    id: 'suite-1-owasp-l1',
    name: 'OWASP ASVS Level 1 Hardening Verification',
    file: 'tests/test-owasp-asvs-l1.ts',
    scope: 'HSTS, CORS, Anti-CSRF, __Secure- Cookie, Kaprodi COI, Workflow Step Lock, V5 L1',
  },
  {
    id: 'suite-2-evidence-k1',
    name: 'Evidence Log Kelompok 1 (P01–P08)',
    file: 'tests/test-evidence-log-k1.ts',
    scope: 'Role Switcher, Staf/Sekretaris/Kapus PPM, 3-Condition Reviewer Plotting, Role Revocation',
  },
  {
    id: 'suite-3-v1-v2',
    name: 'SAST & Validasi Input V1/V2',
    file: 'scripts/test-v1-v2-validation.ts',
    scope: 'Anti-XSS, Safe URL, JSON Serialization, Anti-SQLi SAST, No eval/exec, PDF Magic Bytes, Zod .strict()',
  },
  {
    id: 'suite-4-auth-session',
    name: 'Autentikasi, Rate Limiting & Manajemen Sesi (SR-01 & SR-02)',
    file: 'scripts/test-auth-session.ts',
    scope: 'Master SDM/Siakad, Password Policy, bcrypt cost 12, Anti-Enumerasi, Rate Limit 429, Idle Timeout',
  },
  {
    id: 'suite-5-hardening-auth',
    name: 'Hardening Autentikasi & Integritas RBAC',
    file: 'scripts/test-hardening-auth.ts',
    scope: 'XSS/SQLi Login Gate, Mass Assignment, Switch-Role Guard, No Skipping Steps',
  },
  {
    id: 'suite-6-rbac-layer',
    name: 'Lapisan RBAC & Scope Isolation',
    file: 'tests/test-rbac-layer.ts',
    scope: 'Default Deny 403, Active Role Context Lock, ScopeFilter (Pribadi/Prodi/Institusi)',
  },
  {
    id: 'suite-7-coi-guard',
    name: 'Conflict of Interest (COI) Guard',
    file: 'tests/test-coi-guard.ts',
    scope: 'Anti-Self Review, Anti-Same Prodi Reviewer Assignment, Document Read COI',
  },
  {
    id: 'suite-8-proposal-workflow',
    name: 'Integritas Alur Kerja Proposal',
    file: 'tests/test-proposal-workflow.ts',
    scope: 'State Machine Pengajuan -> CPL -> Plotting -> Penilaian -> Pendanaan',
  },
  {
    id: 'suite-9-reviewer-direktur',
    name: 'Double-Blind Review & Otorisasi Direktur',
    file: 'tests/test-reviewer-direktur.ts',
    scope: 'Anonymized Proposal View, Re-Auth Password Direktur, Bypass Assign Audit Log',
  },
];

function stripAnsi(str) {
  return str.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
}

const outDir = path.join(process.cwd(), '.audit-evidence');
fs.mkdirSync(outDir, { recursive: true });

const results = [];
let totalPassedSuites = 0;

for (const suite of SUITES) {
  console.log(`\n>>> Menjalankan: npx tsx ${suite.file}`);
  const start = Date.now();
  const proc = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', suite.file],
    {
      encoding: 'utf-8',
      shell: process.platform === 'win32',
      env: { ...process.env, FORCE_COLOR: '0' },
      maxBuffer: 10 * 1024 * 1024,
    }
  );
  const durationMs = Date.now() - start;
  const stdout = stripAnsi(proc.stdout || '').trim();
  const stderr = stripAnsi(proc.stderr || '').trim();
  const exitCode = proc.status ?? 1;
  const passed = exitCode === 0;
  if (passed) totalPassedSuites++;

  // Parse pass/fail lines for factual count
  const passMatches = stdout.match(/(?:\[PASS\]|PASS:|✅|✓)/g) || [];
  const failMatches = stdout.match(/(?:\[FAIL\]|FAIL:|❌|✗)/g) || [];

  // Look for explicit summary patterns like "Passed: 17 | Failed: 0" or "LULUS (PASS): 9"
  let explicitPass = null;
  let explicitFail = null;
  const m1 = stdout.match(/(?:Passed|LULUS(?:\s*\(PASS\))?)\s*:\s*(\d+)/i);
  const m2 = stdout.match(/(?:Failed|GAGAL(?:\s*\(FAIL\))?)\s*:\s*(\d+)/i);
  const m3 = stdout.match(/(\d+)\s*\/\s*(\d+)\s*(?:PASS|LULUS)/i);
  if (m1) explicitPass = parseInt(m1[1], 10);
  if (m2) explicitFail = parseInt(m2[1], 10);
  if (explicitPass === null && m3) {
    explicitPass = parseInt(m3[1], 10);
    explicitFail = parseInt(m3[2], 10) - explicitPass;
  }

  const record = {
    ...suite,
    exitCode,
    passed,
    durationMs,
    explicitPass,
    explicitFail,
    markerPassCount: passMatches.length,
    markerFailCount: failMatches.length,
    stdout,
    stderr,
  };
  results.push(record);
  console.log(`    Status: ${passed ? 'PASS' : 'FAIL'} (exit=${exitCode}, ${durationMs}ms, pass=${explicitPass ?? passMatches.length}, fail=${explicitFail ?? 0})`);
}

const summary = {
  executedAt: new Date().toISOString(),
  totalSuites: SUITES.length,
  passedSuites: totalPassedSuites,
  failedSuites: SUITES.length - totalPassedSuites,
  suites: results,
};

const outPath = path.join(outDir, 'automated-suites.json');
fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf-8');
console.log(`\nRingkasan disimpan ke ${outPath}`);
console.log(`TOTAL SUITE: ${summary.totalSuites} | PASS: ${summary.passedSuites} | FAIL: ${summary.failedSuites}`);
process.exit(summary.failedSuites > 0 ? 1 : 0);
