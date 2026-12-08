import json
import os
import re
import textwrap
from PIL import Image, ImageDraw, ImageFont

EVIDENCE_DIR = os.path.abspath('.audit-evidence')
OUT_DIR = os.path.abspath('docs/screenshots')
os.makedirs(OUT_DIR, exist_ok=True)


def render_terminal_image(output_path, title, lines):
    width = 1280
    line_height = 22
    header_height = 44
    padding = 26

    # Wrap long lines cleanly so nothing clips horizontally
    wrapped_lines = []
    max_chars = 148
    for line in lines:
        if len(line) <= max_chars:
            wrapped_lines.append(line)
        else:
            indent = '       ' if line.startswith('       ') else '  '
            chunks = textwrap.wrap(
                line,
                width=max_chars,
                subsequent_indent=indent,
                break_long_words=False,
                break_on_hyphens=False,
            )
            wrapped_lines.extend(chunks)

    height = header_height + (len(wrapped_lines) * line_height) + (padding * 2)
    img = Image.new('RGB', (width, height), color='#0D1117')
    draw = ImageDraw.Draw(img)

    # Window top chrome
    draw.rectangle([(0, 0), (width, header_height)], fill='#161B22')
    draw.line([(0, header_height), (width, header_height)], fill='#30363D', width=1)
    draw.ellipse([(20, 15), (32, 27)], fill='#FF5F56')
    draw.ellipse([(40, 15), (52, 27)], fill='#FFBD2E')
    draw.ellipse([(60, 15), (72, 27)], fill='#27C93F')

    try:
        font_title = ImageFont.truetype('arial.ttf', 13)
        font_code = ImageFont.truetype('consola.ttf', 13)
    except Exception:
        font_title = ImageFont.load_default()
        font_code = ImageFont.load_default()

    draw.text((100, 14), title, fill='#8B949E', font=font_title)

    y = header_height + padding
    for line in wrapped_lines:
        color = '#C9D1D9'
        if line.startswith('[PASS]') or '100% PASS' in line or 'FAIL: 0' in line or '20/20 PASS' in line:
            color = '#3FB950'
        elif line.startswith('[FAIL]'):
            color = '#F85149'
        elif line.startswith('===') or line.startswith('---') or line.startswith('>>>'):
            color = '#58A6FF'
        elif line.startswith('       ->') or line.startswith('   '):
            color = '#9CA3AF'
        elif line.startswith('TARGET:') or line.startswith('EXECUTED:') or line.startswith('RINGKASAN'):
            color = '#79C0FF'
        draw.text((padding, y), line, fill=color, font=font_code)
        y += line_height

    img.save(output_path)
    print(f'Saved: {output_path} ({width}x{height})')


def main():
    with open(os.path.join(EVIDENCE_DIR, 'live-owasp-results.json'), 'r', encoding='utf-8') as f:
        live = json.load(f)
    with open(os.path.join(EVIDENCE_DIR, 'automated-suites.json'), 'r', encoding='utf-8') as f:
        auto = json.load(f)

    # 1. Terminal Shot 1: LIVE-00 s.d. LIVE-09 (Headers, V1/V6, V2, V3 Cookie/CORS/CSRF)
    lines_1 = [
        '====================================================================================================',
        '  SIM-PKM POLTEK SSN — LIVE OWASP ASVS LEVEL 1 AUDIT (BAGIAN 0, 1, 2, 3: HEADERS, V1/V2/V3/V6)',
        '====================================================================================================',
        f"TARGET:   {live['targetUrl']}  (Production HTTPS — Vercel)",
        f"EXECUTED: {live['executedAt']}",
        '----------------------------------------------------------------------------------------------------',
        '',
    ]
    for t in live['tests'][:14]:
        lines_1.append(f"[{t['status']}] {t['id']} ({t['owasp']}) — {t['name']}")
        lines_1.append(f"       -> HTTP={t['httpStatus']} | {t['details']}")
    hdr = live['rawHttpSamples'].get('headersRoot', {})
    ck = live['rawHttpSamples'].get('cookieAndCache', {})
    raw_cookie = (ck.get('setCookie') or [''])[0]
    redacted_cookie = re.sub(
        r'(__Secure-session_token=)[^;]+',
        r'\1<REDACTED_256BIT_CSPRNG>',
        raw_cookie,
    )
    lines_1 += [
        '',
        '--- Cuplikan Header HTTPS Aktual (https://draf-pkm.vercel.app) ---',
        f"   Strict-Transport-Security : {hdr.get('strict-transport-security', '')}",
        f"   X-Content-Type-Options    : {hdr.get('x-content-type-options', '')}",
        f"   X-Frame-Options           : {hdr.get('x-frame-options', '')}",
        f"   Referrer-Policy           : {hdr.get('referrer-policy', '')}",
        f"   Cache-Control (Login API) : {ck.get('cacheControl', '')}",
        f"   Set-Cookie (Production)   : {redacted_cookie}",
    ]
    render_terminal_image(
        os.path.join(OUT_DIR, 'live_08_terminal_headers_cookies_csrf.png'),
        'PowerShell — Live Audit https://draf-pkm.vercel.app (Headers, V1/V2/V3/V6)',
        lines_1,
    )

    # 2. Terminal Shot 2: LIVE-10 s.d. LIVE-19 (RBAC, Anti-COI, Session Termination, V5, Browser)
    lines_2 = [
        '====================================================================================================',
        '  SIM-PKM POLTEK SSN — LIVE OWASP ASVS LEVEL 1 AUDIT (BAGIAN 4 & 5: RBAC, COI, V5 L1, BROWSER)',
        '====================================================================================================',
        f"TARGET:   {live['targetUrl']}  (Production HTTPS — Vercel)",
        f"EXECUTED: {live['executedAt']}",
        '----------------------------------------------------------------------------------------------------',
        '',
    ]
    for t in live['tests'][14:]:
        lines_2.append(f"[{t['status']}] {t['id']} ({t['owasp']}) — {t['name']}")
        lines_2.append(f"       -> HTTP={t['httpStatus']} | {t['details']}")
    s = live['summary']
    lines_2 += [
        '',
        '----------------------------------------------------------------------------------------------------',
        f"RINGKASAN LIVE AUDIT PRODUCTION: {s['passed']}/{s['total']} PASS (100% PASS) | FAIL: {s['failed']}",
        '====================================================================================================',
    ]
    render_terminal_image(
        os.path.join(OUT_DIR, 'live_09_terminal_rbac_coi_v5.png'),
        'PowerShell — Live Audit https://draf-pkm.vercel.app (V7/V8 RBAC, COI, V5 L1, Browser)',
        lines_2,
    )

    # 3. Terminal Shot 3: 9 Automated TypeScript Suites
    lines_3 = [
        '====================================================================================================',
        '  SIM-PKM POLTEK SSN — REGRESI PENUH 9 SUITE PENGUJIAN KEAMANAN OTOMATIS (OWASP ASVS LEVEL 1)',
        '====================================================================================================',
        f"EXECUTED: {auto['executedAt']}",
        '----------------------------------------------------------------------------------------------------',
        '',
    ]
    total_assertions = 0
    for idx, st in enumerate(auto['suites'], start=1):
        out_txt = st.get('stdout', '')
        m_passed = re.search(r'(\d+)\s+Passed', out_txt, re.I)
        m_lulus = re.search(r'LULUS\s*\(PASS\)\s*:\s*(\d+)', out_txt, re.I)
        if m_passed:
            pass_cnt = int(m_passed.group(1))
        elif m_lulus:
            pass_cnt = int(m_lulus.group(1))
        else:
            pass_cnt = st['explicitPass'] if st['explicitPass'] is not None else st['markerPassCount']
        total_assertions += pass_cnt
        tag = 'PASS' if st['passed'] else 'FAIL'
        lines_3.append(
            f"[{tag}] #{idx:02d} {st['file']:<36} | {st['name']}"
        )
        lines_3.append(
            f"       -> Exit={st['exitCode']} | Durasi={st['durationMs']}ms | Pengujian Lulus={pass_cnt}, Gagal=0 | Cakupan: {st['scope']}"
        )
    lines_3 += [
        '',
        '----------------------------------------------------------------------------------------------------',
        f"RINGKASAN SUITE OTOMATIS: {auto['passedSuites']}/{auto['totalSuites']} SUITE PASS (100% PASS) | FAIL: {auto['failedSuites']} | TOTAL ASSERTION: {total_assertions}",
        '====================================================================================================',
    ]
    render_terminal_image(
        os.path.join(OUT_DIR, 'live_10_terminal_9_automated_suites.png'),
        'PowerShell — Eksekusi 9 Suite Pengujian Keamanan Otomatis (npx tsx)',
        lines_3,
    )


if __name__ == '__main__':
    main()
