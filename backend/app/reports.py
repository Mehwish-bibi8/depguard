"""Generate security reports as HTML, CSV or PDF."""
import csv
import html
import io
from datetime import datetime

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from . import db, service
from .config import REPORTS_DIR

SEV_COLORS = {"Critical": "#EF4444", "High": "#F97316", "Medium": "#EAB308", "Low": "#3B82F6", "Safe": "#22C55E"}


def collect(project_id: str | None) -> dict:
    if project_id and project_id != "all":
        p = service.get_project(project_id)
        if not p:
            raise KeyError(project_id)
        projects = [p]
    else:
        projects = [service.get_project(x["id"]) for x in service.list_projects()]
    rows = []
    for p in projects:
        for pkg in p["packages"]:
            for v in pkg["cves"]:
                rows.append({**v, "project": p["name"]})
    counts = {s: sum(1 for r in rows if r["severity"] == s and r["status"] == "Open") for s in ("Critical", "High", "Medium", "Low")}
    return {
        "title": projects[0]["name"] if len(projects) == 1 else "All projects",
        "projects": projects, "rows": rows, "counts": counts,
        "dependencies": sum(p["dependencies"] for p in projects),
        "generated": datetime.now().strftime("%B %d, %Y %H:%M"),
    }


def make_html(d: dict, days: int) -> bytes:
    e = html.escape
    cards = "".join(
        f'<div class="card"><b style="color:{SEV_COLORS[s]}">{n}</b><span>{s}</span></div>' for s, n in d["counts"].items()
    )
    body = "".join(
        f"<tr><td>{e(r['project'])}</td><td class='m'>{e(r['package'])} {e(r['version'])}</td><td class='m'>{e(r['id'])}</td>"
        f"<td><span class='b' style='background:{SEV_COLORS[r['severity']]}22;color:{SEV_COLORS[r['severity']]}'>{r['severity']}</span></td>"
        f"<td>{r['cvss'] if r.get('cvss') is not None else '-'}</td><td class='m'>{e(r['fixedVersion'] or 'No fix yet')}</td><td>{r['status']}</td></tr>"
        for r in d["rows"]
    ) or "<tr><td colspan='7'>No vulnerabilities found. Great job!</td></tr>"
    total = sum(d["counts"].values())
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>DepGuard report - {e(d['title'])}</title>
<style>body{{font-family:Inter,Arial,sans-serif;background:#0B1220;color:#E5E7EB;margin:0;padding:40px}}
.wrap{{max-width:1000px;margin:auto}}h1{{margin:0}}.sub{{color:#94A3B8;margin:6px 0 28px}}
.cards{{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px}}
.card{{background:#111A2E;border:1px solid #1F2A44;border-radius:12px;padding:18px}}.card b{{font-size:30px;display:block}}.card span{{color:#94A3B8}}
table{{width:100%;border-collapse:collapse;background:#111A2E;border-radius:12px;overflow:hidden}}th,td{{padding:11px 14px;text-align:left;border-bottom:1px solid #1F2A44;font-size:13px}}
th{{color:#94A3B8;font-size:11px;text-transform:uppercase}}.m{{font-family:'JetBrains Mono',monospace}}.b{{padding:3px 9px;border-radius:99px;font-weight:600;font-size:12px}}
.sum{{background:#111A2E;border-left:4px solid #22D3EE;padding:16px 20px;border-radius:8px;margin-bottom:24px}}</style></head><body><div class="wrap">
<h1>DepGuard Security Report</h1><div class="sub">{e(d['title'])} · Generated {d['generated']} · Based on the latest scan of each project</div>
<div class="sum"><b>Executive summary:</b> {len(d['projects'])} project(s) and {d['dependencies']} dependencies were analysed against the OSV.dev database.
{total} open vulnerabilit{'y' if total == 1 else 'ies'} need attention.</div>
<div class="cards">{cards}</div><table><thead><tr><th>Project</th><th>Package</th><th>ID</th><th>Severity</th><th>CVSS</th><th>Fix</th><th>Status</th></tr></thead><tbody>{body}</tbody></table>
</div></body></html>""".encode()


def _csv_safe(value) -> str:
    """Stop spreadsheet programs from running text that starts like a formula."""
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def make_csv(d: dict) -> bytes:
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Project", "Package", "Installed version", "Vulnerability ID", "Severity", "CVSS", "Fixed version", "Status", "Published", "Summary"])
    for r in d["rows"]:
        w.writerow([_csv_safe(x) for x in (r["project"], r["package"], r["version"], r["id"], r["severity"], r.get("cvss") or "", r["fixedVersion"] or "", r["status"], r["published"], r["summary"])])
    return out.getvalue().encode("utf-8-sig")


def make_pdf(d: dict, days: int) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    st = getSampleStyleSheet()
    small = st["BodyText"].clone("small", fontSize=8, leading=10)
    story = [Paragraph("DepGuard Security Report", st["Title"]),
             Paragraph(f"{html.escape(d['title'])} &nbsp;|&nbsp; Generated {d['generated']} &nbsp;|&nbsp; Based on the latest scan of each project", st["BodyText"]), Spacer(1, 8)]
    total = sum(d["counts"].values())
    story.append(Paragraph(
        f"<b>Executive summary.</b> {len(d['projects'])} project(s) and {d['dependencies']} dependencies were analysed against OSV.dev. "
        f"{total} open vulnerabilit{'y' if total == 1 else 'ies'} found: " + ", ".join(f"{n} {s}" for s, n in d["counts"].items()) + ".", st["BodyText"]))
    story.append(Spacer(1, 10))
    data = [["Project", "Package", "ID", "Severity", "CVSS", "Fix", "Status"]]
    for r in d["rows"]:
        data.append([Paragraph(html.escape(r["project"]), small), Paragraph(html.escape(f"{r['package']} {r['version']}"), small),
                     Paragraph(html.escape(r["id"]), small), r["severity"], str(r["cvss"]) if r.get("cvss") is not None else "-",
                     Paragraph(html.escape(r["fixedVersion"] or "No fix yet"), small), r["status"]])
    if len(data) == 1:
        data.append(["No vulnerabilities found.", "", "", "", "", "", ""])
    table = Table(data, repeatRows=1, colWidths=[32 * mm, 34 * mm, 38 * mm, 18 * mm, 12 * mm, 24 * mm, 20 * mm])
    style = [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1220")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
             ("FONTSIZE", (0, 0), (-1, -1), 8), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
             ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")])]
    for i, r in enumerate(d["rows"], start=1):
        style.append(("TEXTCOLOR", (3, i), (3, i), colors.HexColor(SEV_COLORS[r["severity"]])))
    table.setStyle(TableStyle(style))
    story.append(table)
    doc.build(story)
    return buf.getvalue()


def generate(project_id: str | None, fmt: str, days: int) -> dict:
    fmt = fmt.upper()
    if fmt not in ("PDF", "HTML", "CSV"):
        raise ValueError("Format must be PDF, HTML or CSV.")
    d = collect(project_id)
    payload = {"PDF": lambda: make_pdf(d, days), "HTML": lambda: make_html(d, days), "CSV": lambda: make_csv(d)}[fmt]()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    safe = "".join(c if c.isalnum() else "-" for c in d["title"]).strip("-").lower() or "report"
    filename = f"{safe}-{stamp}.{fmt.lower()}"
    (REPORTS_DIR / filename).write_bytes(payload)
    name = f"{d['title']} - Security Report"
    with db.connect() as conn:
        cur = conn.execute("INSERT INTO reports(name,format,created_at,size,filename) VALUES(?,?,?,?,?)",
                           (name, fmt, db.iso(), len(payload), filename))
    return get(cur.lastrowid)


def _row(r) -> dict:
    size = r["size"]
    return {"id": r["id"], "name": r["name"], "format": r["format"],
            "date": db.parse_iso(r["created_at"]).astimezone().strftime("%b %d, %Y"),
            "size": f"{size / 1024:.0f} KB" if size < 1024 * 1024 else f"{size / 1024 / 1024:.1f} MB"}


def get(report_id: int) -> dict | None:
    with db.connect() as conn:
        r = conn.execute("SELECT * FROM reports WHERE id=?", (report_id,)).fetchone()
    return _row(r) if r else None


def list_reports() -> list[dict]:
    with db.connect() as conn:
        return [_row(r) for r in conn.execute("SELECT * FROM reports ORDER BY id DESC").fetchall()]


def file_for(report_id: int):
    with db.connect() as conn:
        r = conn.execute("SELECT * FROM reports WHERE id=?", (report_id,)).fetchone()
    if not r:
        return None
    path = REPORTS_DIR / r["filename"]
    return (path, r["filename"]) if path.exists() else None
