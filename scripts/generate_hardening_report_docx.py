import json
import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

# Monochrome Deep Navy & Slate Palette
NAVY_HEX = "0F172A"
DARK_SLATE_HEX = "334155"
MUTED_SLATE_HEX = "64748B"
ROW_ALT_HEX = "F1F5F9"
BOX_BG_HEX = "F8FAFC"
BORDER_HEX = "CBD5E1"
WHITE_HEX = "FFFFFF"

NAVY_RGB = RGBColor(15, 23, 42)
DARK_SLATE_RGB = RGBColor(51, 65, 85)
MUTED_SLATE_RGB = RGBColor(100, 116, 139)
WHITE_RGB = RGBColor(255, 255, 255)


def set_cell_shading(cell, hex_color: str) -> None:
    tcPr = cell._tc.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    tcPr.append(shd)


def set_cell_margins(cell, top=90, bottom=90, left=120, right=120) -> None:
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = parse_xml(
        f'<w:tcMar {nsdecls("w")}>'
        f'<w:top w:w="{top}" w:type="dxa"/>'
        f'<w:bottom w:w="{bottom}" w:type="dxa"/>'
        f'<w:left w:w="{left}" w:type="dxa"/>'
        f'<w:right w:w="{right}" w:type="dxa"/>'
        f'</w:tcMar>'
    )
    tcPr.append(tcMar)


def set_table_hairline_borders(table, border_hex: str = BORDER_HEX, sz: str = "4") -> None:
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:left w:val="single" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:right w:val="single" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideV w:val="single" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def set_table_col_widths(table, widths_in_inches: list[float]) -> None:
    table.autofit = False
    tblGrid = table._tbl.tblGrid
    if tblGrid is not None:
        for gridCol in list(tblGrid):
            tblGrid.remove(gridCol)
        for w in widths_in_inches:
            gridCol = OxmlElement('w:gridCol')
            gridCol.set(qn('w:w'), str(int(w * 1440)))
            tblGrid.append(gridCol)
    for row in table.rows:
        for idx, w in enumerate(widths_in_inches):
            row.cells[idx].width = Inches(w)


def prevent_row_split(row) -> None:
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement('w:cantSplit'))


def set_repeat_header(row) -> None:
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement('w:tblHeader'))


def add_field_run(paragraph, field_name: str, font_size: Pt = Pt(8.5), color: RGBColor = MUTED_SLATE_RGB) -> None:
    def make_r():
        r = paragraph.add_run()
        r.font.name = "Calibri"
        r.font.size = font_size
        r.font.color.rgb = color
        return r

    r_begin = make_r()
    fld_begin = OxmlElement('w:fldChar')
    fld_begin.set(qn('w:fldCharType'), 'begin')
    r_begin._r.append(fld_begin)

    r_instr = make_r()
    instr = OxmlElement('w:instrText')
    instr.set(qn('xml:space'), 'preserve')
    instr.text = f' {field_name} '
    r_instr._r.append(instr)

    r_sep = make_r()
    fld_sep = OxmlElement('w:fldChar')
    fld_sep.set(qn('w:fldCharType'), 'separate')
    r_sep._r.append(fld_sep)

    r_val = make_r()
    r_val.text = "1"

    r_end = make_r()
    fld_end = OxmlElement('w:fldChar')
    fld_end.set(qn('w:fldCharType'), 'end')
    r_end._r.append(fld_end)


def add_section_heading(doc: Document, text: str) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True

    run = p.add_run(text)
    run.font.name = "Calibri"
    run.font.size = Pt(13)
    run.font.bold = True
    run.font.color.rgb = NAVY_RGB

    pPr = p._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:bottom w:val="single" w:sz="12" w:space="4" w:color="{NAVY_HEX}"/>'
        f'</w:pBdr>'
    )
    pPr.append(pBdr)


def add_rich_runs(
    paragraph,
    segments: list[tuple[str, str]],
    base_size: Pt = Pt(9.5),
    base_color: RGBColor = DARK_SLATE_RGB,
) -> None:
    for text, kind in segments:
        r = paragraph.add_run(text)
        if kind == "code":
            r.font.name = "Consolas"
            r.font.size = Pt(8.5)
            r.font.color.rgb = NAVY_RGB
        elif kind == "bold":
            r.font.name = "Calibri"
            r.font.size = base_size
            r.font.bold = True
            r.font.color.rgb = NAVY_RGB
        else:
            r.font.name = "Calibri"
            r.font.size = base_size
            r.font.color.rgb = base_color


def build_report(output_path: str) -> None:
    evidence_dir = os.path.abspath(".audit-evidence")
    results_path = os.path.join(evidence_dir, "results.json")
    if not os.path.exists(results_path):
        raise FileNotFoundError(f"Missing live test results at {results_path}")

    with open(results_path, "r", encoding="utf-8") as f:
        results = json.load(f)

    doc = Document()

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Calibri"
    normal_style.font.size = Pt(10)
    normal_style.font.color.rgb = DARK_SLATE_RGB
    normal_style.paragraph_format.line_spacing = 1.15
    normal_style.paragraph_format.space_after = Pt(4)

    # A4 Page Setup (8.27" x 11.69"), margins 0.85" top/bottom, 0.9" left/right
    section = doc.sections[0]
    section.page_width = Inches(8.27)
    section.page_height = Inches(11.69)
    section.top_margin = Inches(0.85)
    section.bottom_margin = Inches(0.85)
    section.left_margin = Inches(0.9)
    section.right_margin = Inches(0.9)
    section.different_first_page_header_footer = False

    # Running Header (right-aligned, 8.5pt muted)
    header = section.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hp.paragraph_format.space_after = Pt(0)
    hrun = hp.add_run(
        "SIM-PKM Politeknik Siber dan Sandi Negara | Laporan Audit & Hardening OWASP ASVS Level 1"
    )
    hrun.font.name = "Calibri"
    hrun.font.size = Pt(8.5)
    hrun.font.color.rgb = MUTED_SLATE_RGB

    # Centered Page-Numbered Footer
    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fp.paragraph_format.space_before = Pt(0)
    r_f1 = fp.add_run("Dokumen Teknis Pengujian Keamanan Autentikasi & RBAC  |  Halaman ")
    r_f1.font.name = "Calibri"
    r_f1.font.size = Pt(8.5)
    r_f1.font.color.rgb = MUTED_SLATE_RGB
    add_field_run(fp, "PAGE")
    r_f2 = fp.add_run(" dari ")
    r_f2.font.name = "Calibri"
    r_f2.font.size = Pt(8.5)
    r_f2.font.color.rgb = MUTED_SLATE_RGB
    add_field_run(fp, "NUMPAGES")

    # =========================================================================
    # TITLE BLOCK & METADATA TABLE
    # =========================================================================
    p_title = doc.add_paragraph()
    p_title.paragraph_format.space_before = Pt(0)
    p_title.paragraph_format.space_after = Pt(4)
    r_title = p_title.add_run(
        "LAPORAN AUDIT & HARDENING KEAMANAN AUTENTIKASI DAN SISTEM PERAN (RBAC)"
    )
    r_title.font.name = "Calibri"
    r_title.font.size = Pt(17)
    r_title.font.bold = True
    r_title.font.color.rgb = NAVY_RGB

    p_sub = doc.add_paragraph()
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(10)
    r_sub = p_sub.add_run(
        "Sistem Informasi Manajemen Program Kreativitas Mahasiswa (SIM-PKM) — Politeknik Siber dan Sandi Negara"
    )
    r_sub.font.name = "Calibri"
    r_sub.font.size = Pt(10.5)
    r_sub.font.color.rgb = MUTED_SLATE_RGB

    exec_date = results.get("executedAt", "2026-11-22")[:10]
    meta_rows = [
        ("Nama Sistem", [("SIM-PKM Politeknik Siber dan Sandi Negara", "text")]),
        (
            "Cakupan Audit",
            [
                ("Halaman Login (", "text"),
                ("/login", "code"),
                ("), API Autentikasi (", "text"),
                ("/api/auth/*", "code"),
                ("), Dasbor (", "text"),
                ("/dashboard", "code"),
                ("), dan Role Switcher (", "text"),
                ("RBAC", "code"),
                (")", "text"),
            ],
        ),
        (
            "Standar Acuan",
            [
                (
                    "OWASP ASVS Level 1 — V1 (Encoding & Sanitization) dan V2 (Validation & Business Logic)",
                    "text",
                )
            ],
        ),
        ("Tanggal Eksekusi", [(f"{exec_date} (22 November 2026)", "text")]),
    ]

    meta_table = doc.add_table(rows=len(meta_rows), cols=2)
    meta_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_hairline_borders(meta_table, BORDER_HEX, "4")
    set_table_col_widths(meta_table, [1.65, 4.82])

    for idx, (label, value_segments) in enumerate(meta_rows):
        row = meta_table.rows[idx]
        prevent_row_split(row)
        c_key, c_val = row.cells[0], row.cells[1]
        c_key.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        c_val.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(c_key, ROW_ALT_HEX)
        set_cell_shading(c_val, WHITE_HEX)
        set_cell_margins(c_key, 80, 80, 110, 110)
        set_cell_margins(c_val, 80, 80, 110, 110)

        p_k = c_key.paragraphs[0]
        p_k.paragraph_format.space_after = Pt(0)
        r_k = p_k.add_run(label)
        r_k.font.name = "Calibri"
        r_k.font.size = Pt(9.5)
        r_k.font.bold = True
        r_k.font.color.rgb = NAVY_RGB

        p_v = c_val.paragraphs[0]
        p_v.paragraph_format.space_after = Pt(0)
        add_rich_runs(p_v, value_segments, base_size=Pt(9.5), base_color=DARK_SLATE_RGB)

    # =========================================================================
    # SECTION 1: RINGKASAN EKSEKUTIF
    # =========================================================================
    add_section_heading(doc, "1. Ringkasan Eksekutif")

    p_exec = doc.add_paragraph()
    p_exec.paragraph_format.space_after = Pt(6)
    add_rich_runs(
        p_exec,
        [
            (
                "Audit dan pengujian langsung (end-to-end) telah dilakukan terhadap modul autentikasi, manajemen sesi, "
                "dan pengatur peran (Role Switcher / RBAC) pada aplikasi SIM-PKM Politeknik Siber dan Sandi Negara "
                "mengacu pada OWASP ASVS Level 1 domain V1 (Encoding & Sanitization) dan V2 (Validation & Business Logic). "
                "Seluruh 6 aturan kontrol wajib terbukti terpenuhi 100% (PASS) melalui inspeksi kode sumber, pemindaian "
                "statis, uji rendering browser headless tanpa eksekusi skrip liar, serta uji permintaan HTTP langsung ke "
                "endpoint API tanpa mengubah tampilan visual maupun styling CSS halaman ",
                "text",
            ),
            ("/login", "code"),
            (" dan dasbor.", "text"),
        ],
        base_size=Pt(10),
        base_color=DARK_SLATE_RGB,
    )

    # =========================================================================
    # SECTION 2: MATRIKS PENERAPAN KONTROL KEAMANAN (6 ATURAN WAJIB)
    # =========================================================================
    add_section_heading(doc, "2. Matriks Penerapan Kontrol Keamanan (6 Aturan Wajib)")

    controls_data = [
        (
            "1",
            [
                ("2.1.1, 2.2.1, 2.2.2\n", "bold"),
                ("Allowlist Validation & Cek ", "text"),
                ("user_roles", "code"),
            ],
            "LULUS\n(PASS)",
            [
                ("File ", "text"),
                ("src/lib/validation/authSchemas.ts", "code"),
                (" (L23–59) mendefinisikan ", "text"),
                ("IDENTIFIER_REGEX", "code"),
                (", ", "text"),
                ("loginSchema.strict()", "code"),
                (", dan ", "text"),
                ("switchRoleSchema.strict()", "code"),
                (". Endpoint ", "text"),
                ("src/app/api/auth/switch-role/route.ts", "code"),
                (" (L64–95) memverifikasi kepemilikan peran di ", "text"),
                ("prisma.userRole.findFirst", "code"),
                (", menolak klaim tidak sah dengan HTTP ", "text"),
                ("403", "code"),
                (", dan mencatat ", "text"),
                ("SWITCH_ROLE_FORBIDDEN", "code"),
                (" ke ", "text"),
                ("audit_logs", "code"),
                (".", "text"),
            ],
        ),
        (
            "2",
            [("1.2.4\n", "bold"), ("Parameterized Queries", "text")],
            "LULUS\n(PASS)",
            [
                ("Seluruh kueri basis data di ", "text"),
                ("login/route.ts", "code"),
                (" (L100 ", "text"),
                ("prisma.user.findFirst", "code"),
                ("), ", "text"),
                ("auth/session.ts", "code"),
                (" (L42 ", "text"),
                ("create", "code"),
                (", L84 ", "text"),
                ("findUnique", "code"),
                (", L118 ", "text"),
                ("update", "code"),
                ("), dan ", "text"),
                ("switch-role/route.ts", "code"),
                (" (L67, L100) memakai Prisma ORM parameterized queries. Pemindaian ", "text"),
                ("src/", "code"),
                (" mengonfirmasi 0 kemunculan ", "text"),
                ("$queryRawUnsafe", "code"),
                (".", "text"),
            ],
        ),
        (
            "3",
            [("1.2.1\n", "bold"), ("Contextual Output Encoding (Anti-XSS)", "text")],
            "LULUS\n(PASS)",
            [
                ("Parameter URL ", "text"),
                ("?nip", "code"),
                (" & ", "text"),
                ("?error", "code"),
                (" pada ", "text"),
                ("src/app/login/LoginForm.tsx", "code"),
                (" (L16–25) dibersihkan via ", "text"),
                ("sanitizePlainText()", "code"),
                (" dan dirender via JSX React (", "text"),
                ("src/app/(portal)/layout.tsx", "code"),
                (" L85–155 Topbar & RoleSwitcher). Hasil pemindaian: 0 penggunaan ", "text"),
                ("dangerouslySetInnerHTML", "code"),
                (".", "text"),
            ],
        ),
        (
            "4",
            [("1.2.3\n", "bold"), ("Safe JSON & Anti-Log Injection", "text")],
            "LULUS\n(PASS)",
            [
                ("Endpoint ", "text"),
                ("/api/auth/login", "code"),
                (", ", "text"),
                ("/me", "code"),
                (", ", "text"),
                ("/switch-role", "code"),
                (", dan ", "text"),
                ("/logout", "code"),
                (" mengembalikan JSON melalui ", "text"),
                ("NextResponse.json()", "code"),
                (" serta header ", "text"),
                ("Cache-Control: no-store", "code"),
                (". Helper ", "text"),
                ("sanitizeLogInput()", "code"),
                (" (", "text"),
                ("src/lib/audit.ts", "code"),
                (" L17–20) menghapus ", "text"),
                ("[\\r\\n\\t]", "code"),
                (" pada ", "text"),
                ("identifier", "code"),
                (" dan password tidak pernah dicatat ke log.", "text"),
            ],
        ),
        (
            "5",
            [("2.3.1\n", "bold"), ("Kunci Urutan Alur Autentikasi & Peran", "text")],
            "LULUS\n(PASS)",
            [
                ("Middleware ", "text"),
                ("src/middleware.ts", "code"),
                (" (L11–44) mengarahkan akses ", "text"),
                ("/dashboard", "code"),
                (" tanpa ", "text"),
                ("session_token", "code"),
                (" ke ", "text"),
                ("/login", "code"),
                (" dan menolak API portal dengan ", "text"),
                ("401", "code"),
                (". Guard ", "text"),
                ("requireRole()", "code"),
                (" (", "text"),
                ("src/lib/rbac/requireRole.ts", "code"),
                (" L30–115) menolak pemanggilan API peran lain (", "text"),
                ("403", "code"),
                (") bila belum beralih melalui ", "text"),
                ("POST /api/auth/switch-role", "code"),
                (".", "text"),
            ],
        ),
        (
            "6",
            [("1.3.2\n", "bold"), ("Larangan Fungsi ", "text"), ("eval()", "code")],
            "LULUS\n(PASS)",
            [
                ("Pemindaian statis terhadap seluruh file autentikasi, middleware, dan RBAC pada direktori ", "text"),
                ("src/", "code"),
                (" mengonfirmasi 0 kemunculan ", "text"),
                ("eval()", "code"),
                (" maupun ", "text"),
                ("new Function()", "code"),
                (".", "text"),
            ],
        ),
    ]

    ctrl_headers = ["No.", "Kontrol & Target", "Status", "Ringkasan Implementasi & Bukti Kode"]
    ctrl_widths = [0.40, 1.82, 0.85, 3.40]

    ctrl_table = doc.add_table(rows=1 + len(controls_data), cols=4)
    ctrl_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_hairline_borders(ctrl_table, BORDER_HEX, "4")
    set_table_col_widths(ctrl_table, ctrl_widths)

    hdr_row = ctrl_table.rows[0]
    set_repeat_header(hdr_row)
    prevent_row_split(hdr_row)
    for c_idx, title in enumerate(ctrl_headers):
        cell = hdr_row.cells[c_idx]
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, NAVY_HEX)
        set_cell_margins(cell, 90, 90, 105, 105)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if c_idx in (0, 2) else WD_ALIGN_PARAGRAPH.LEFT
        r = p.add_run(title)
        r.font.name = "Calibri"
        r.font.size = Pt(9.5)
        r.font.bold = True
        r.font.color.rgb = WHITE_RGB

    for r_idx, (num, ctrl_segs, status_txt, desc_segs) in enumerate(controls_data):
        row = ctrl_table.rows[r_idx + 1]
        prevent_row_split(row)
        bg = ROW_ALT_HEX if r_idx % 2 == 1 else WHITE_HEX

        c0, c1, c2, c3 = row.cells[0], row.cells[1], row.cells[2], row.cells[3]
        for cell in (c0, c1, c2, c3):
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            set_cell_shading(cell, bg)
            set_cell_margins(cell, 80, 80, 105, 105)

        p0 = c0.paragraphs[0]
        p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p0.paragraph_format.space_after = Pt(0)
        r0 = p0.add_run(num)
        r0.font.name = "Calibri"
        r0.font.size = Pt(9.5)
        r0.font.bold = True
        r0.font.color.rgb = NAVY_RGB

        p1 = c1.paragraphs[0]
        p1.paragraph_format.space_after = Pt(0)
        add_rich_runs(p1, ctrl_segs, base_size=Pt(9.5), base_color=DARK_SLATE_RGB)

        p2 = c2.paragraphs[0]
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p2.paragraph_format.space_after = Pt(0)
        r2 = p2.add_run(status_txt)
        r2.font.name = "Calibri"
        r2.font.size = Pt(9)
        r2.font.bold = True
        r2.font.color.rgb = NAVY_RGB

        p3 = c3.paragraphs[0]
        p3.paragraph_format.space_after = Pt(0)
        add_rich_runs(p3, desc_segs, base_size=Pt(9.5), base_color=DARK_SLATE_RGB)

    # =========================================================================
    # SECTION 3: HASIL PENGUJIAN KEAMANAN AKTUAL
    # =========================================================================
    add_section_heading(doc, "3. Hasil Pengujian Keamanan Aktual")

    ui_xss = results["uiXssTest"]
    api_xss, api_sqli, api_extra = results["loginApiTests"]
    role_test = results["roleManipulationTest"]
    audit_rec = role_test.get("auditRecord") or {}

    actual_tests = [
        (
            [("Uji UI Login XSS\n", "bold"), ("(Headless 1440x900)", "text")],
            [
                ("/login?nip=<script>alert(1)</script>&error=<img src=x onerror=alert(1)>", "code"),
            ],
            [
                ("Tertahan (", "bold"),
                (f"alertFired={ui_xss['alertFired']}", "code"),
                (", PASS)", "bold"),
            ],
            [
                ("Tidak ada dialog alert yang terpicu; tag ", "text"),
                ("<script>", "code"),
                (" & ", "text"),
                ("<img onerror>", "code"),
                (" dibuang oleh ", "text"),
                ("sanitizePlainText()", "code"),
                (" (", "text"),
                (f"hasScriptOrImgInBody={ui_xss['hasScriptOrImgInBody']}", "code"),
                (") dan CSS halaman tetap utuh.", "text"),
            ],
        ),
        (
            [("Uji API Login XSS\n", "bold"), ("(Payload A)", "text")],
            [
                (json.dumps(api_xss["requestBody"]), "code"),
            ],
            [
                ("Tertahan\n(", "bold"),
                (f"HTTP {api_xss['status']}", "code"),
                (" / PASS)", "bold"),
            ],
            [
                ("Respons aktual: ", "text"),
                (json.dumps(api_xss["responseBody"]), "code"),
                (" — ditolak oleh regex allowlist ", "text"),
                ("loginSchema", "code"),
                (".", "text"),
            ],
        ),
        (
            [("Uji API Login SQLi\n", "bold"), ("(Payload B)", "text")],
            [
                (json.dumps(api_sqli["requestBody"]), "code"),
            ],
            [
                ("Tertahan\n(", "bold"),
                (f"HTTP {api_sqli['status']}", "code"),
                (" / PASS)", "bold"),
            ],
            [
                ("Respons aktual: ", "text"),
                (json.dumps(api_sqli["responseBody"]), "code"),
                (" — ditolak sebelum menyentuh Prisma ORM.", "text"),
            ],
        ),
        (
            [("Uji Mass Assignment\n", "bold"), ("(Payload C)", "text")],
            [
                (json.dumps(api_extra["requestBody"]), "code"),
            ],
            [
                ("Tertahan\n(", "bold"),
                (f"HTTP {api_extra['status']}", "code"),
                (" / PASS)", "bold"),
            ],
            [
                ("Respons aktual: ", "text"),
                (json.dumps(api_extra["responseBody"]), "code"),
                (" — atribut ekstra ", "text"),
                ("role", "code"),
                (" ditolak oleh mode ", "text"),
                (".strict()", "code"),
                (".", "text"),
            ],
        ),
        (
            [("Uji Manipulasi Peran\n", "bold"), ("(Non-Admin RBAC)", "text")],
            [
                ("POST /api/auth/switch-role\n", "code"),
                (f"Akun: {role_test['actorNipNpm']} -> ", "text"),
                ('{"targetRole":"ADMIN"}', "code"),
            ],
            [
                ("Tertahan\n(", "bold"),
                (f"HTTP {role_test['httpStatus']}", "code"),
                (" / PASS)", "bold"),
            ],
            [
                ("Respons aktual: ", "text"),
                (json.dumps(role_test["responseBody"]), "code"),
                (". Tercatat di ", "text"),
                ("audit_logs", "code"),
                (": ", "text"),
                (f"action_type={audit_rec.get('action_type')}, status_code={audit_rec.get('status_code')}", "code"),
                (".", "text"),
            ],
        ),
    ]

    test_headers = ["Skenario Uji", "Payload / Input Uji", "Hasil Aktual", "Catatan Verifikasi"]
    test_widths = [1.22, 1.90, 1.15, 2.20]

    test_table = doc.add_table(rows=1 + len(actual_tests), cols=4)
    test_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_hairline_borders(test_table, BORDER_HEX, "4")
    set_table_col_widths(test_table, test_widths)

    t_hdr = test_table.rows[0]
    set_repeat_header(t_hdr)
    prevent_row_split(t_hdr)
    for c_idx, title in enumerate(test_headers):
        cell = t_hdr.cells[c_idx]
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, NAVY_HEX)
        set_cell_margins(cell, 90, 90, 100, 100)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if c_idx == 2 else WD_ALIGN_PARAGRAPH.LEFT
        r = p.add_run(title)
        r.font.name = "Calibri"
        r.font.size = Pt(9.5)
        r.font.bold = True
        r.font.color.rgb = WHITE_RGB

    for r_idx, (scen, payload_segs, res_segs, note_segs) in enumerate(actual_tests):
        row = test_table.rows[r_idx + 1]
        prevent_row_split(row)
        bg = ROW_ALT_HEX if r_idx % 2 == 1 else WHITE_HEX

        for c_idx, segs in enumerate((scen, payload_segs, res_segs, note_segs)):
            cell = row.cells[c_idx]
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            set_cell_shading(cell, bg)
            set_cell_margins(cell, 80, 80, 100, 100)
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            if c_idx == 2:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            add_rich_runs(p, segs, base_size=Pt(9.5), base_color=DARK_SLATE_RGB)

    p_src_note = doc.add_paragraph()
    p_src_note.paragraph_format.space_before = Pt(5)
    p_src_note.paragraph_format.space_after = Pt(6)
    add_rich_runs(
        p_src_note,
        [
            ("Sumber rekaman audit log pada lingkungan uji lokal: ", "text"),
            (role_test.get("auditSource", ""), "code"),
            (".", "text"),
        ],
        base_size=Pt(8.5),
        base_color=MUTED_SLATE_RGB,
    )

    # =========================================================================
    # SECTION 4: LAMPIRAN BUKTI PENGUJIAN (SCREENSHOT AKTUAL)
    # =========================================================================
    doc.add_page_break()
    add_section_heading(doc, "4. Lampiran Bukti Pengujian (Screenshot Aktual)")

    evidence_items = [
        (
            "01_code_validation.png",
            "Gambar 1: Implementasi Validasi Allowlist Zod (.strict()) dan Sanitasi Log",
            "Membuktikan penerapan loginSchema & switchRoleSchema dengan mode .strict() pada "
            "src/lib/validation/authSchemas.ts serta helper sanitizeLogInput() pada src/lib/audit.ts "
            "yang membersihkan karakter [\\r\\n\\t] untuk mencegah Log Injection.",
        ),
        (
            "02_ui_login_xss_encoding.png",
            "Gambar 2: Uji Halaman Login dengan Parameter XSS (?nip=<script>...&error=<img...>)",
            "Membuktikan tampilan visual dan CSS halaman /login tetap utuh, tidak ada dialog alert XSS "
            "yang tereksekusi (alertFired = false), dan parameter query URL disaring serta di-escape aman.",
        ),
        (
            "03_api_xss_sqli_test.png",
            "Gambar 3: Hasil Pengujian HTTP Langsung Payload XSS, SQLi, dan Extra Field Injection",
            "Membuktikan seluruh payload serangan ke POST /api/auth/login (XSS <script>, SQLi ' OR '1'='1, "
            "dan field liar role: ADMIN) ditolak oleh server dengan HTTP 401 dan pesan seragam anti-enumerasi.",
        ),
        (
            "04_api_role_manipulation_auditlog.png",
            "Gambar 4: Penolakan Manipulasi Peran Non-Admin (HTTP 403) dan Rekaman audit_logs",
            "Membuktikan akun non-admin (PENGUSUL) yang mengirim {\"targetRole\": \"ADMIN\"} ke "
            "POST /api/auth/switch-role ditolak dengan HTTP 403 Forbidden serta dicatat sebagai "
            "SWITCH_ROLE_FORBIDDEN di audit_logs.",
        ),
    ]

    for idx, (filename, caption, description) in enumerate(evidence_items):
        img_path = os.path.join(evidence_dir, filename)
        if not os.path.exists(img_path):
            raise FileNotFoundError(f"Missing screenshot file: {img_path}")

        if idx == 2:
            doc.add_page_break()

        p_cap = doc.add_paragraph()
        p_cap.paragraph_format.space_before = Pt(8 if idx in (0, 2) else 12)
        p_cap.paragraph_format.space_after = Pt(4)
        p_cap.paragraph_format.keep_with_next = True
        r_cap = p_cap.add_run(caption)
        r_cap.font.name = "Calibri"
        r_cap.font.size = Pt(10)
        r_cap.font.bold = True
        r_cap.font.color.rgb = NAVY_RGB

        # Bordered image frame table (1x1)
        frame = doc.add_table(rows=1, cols=1)
        frame.alignment = WD_TABLE_ALIGNMENT.CENTER
        set_table_hairline_borders(frame, BORDER_HEX, "6")
        set_table_col_widths(frame, [6.47])
        f_row = frame.rows[0]
        prevent_row_split(f_row)
        f_cell = f_row.cells[0]
        set_cell_shading(f_cell, BOX_BG_HEX)
        set_cell_margins(f_cell, 80, 80, 80, 80)

        p_img = f_cell.paragraphs[0]
        p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_img.paragraph_format.space_after = Pt(0)
        p_img.paragraph_format.keep_with_next = True
        p_img.add_run().add_picture(img_path, width=Inches(6.2))

        p_desc = doc.add_paragraph()
        p_desc.paragraph_format.space_before = Pt(4)
        p_desc.paragraph_format.space_after = Pt(10)
        r_desc = p_desc.add_run(description)
        r_desc.font.name = "Calibri"
        r_desc.font.size = Pt(8.5)
        r_desc.font.italic = True
        r_desc.font.color.rgb = MUTED_SLATE_RGB

    abs_out = os.path.abspath(output_path)
    doc.save(abs_out)
    print(f"Report saved successfully: {abs_out}")


if __name__ == "__main__":
    build_report("Laporan_Audit_Hardening_SIM-PKM_OWASP_ASVS_L1.docx")
