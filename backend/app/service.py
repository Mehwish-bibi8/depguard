"""Business logic: projects, scans, vulnerabilities, dashboard numbers."""
import json
import uuid
from datetime import timedelta

from . import db, notifier
from .parsers import ParseError, build_fixed_content, parse_dependencies
from .scanner import SEVERITY_ORDER, scan_parsed, severity_rank
from .util import relative, score_for
from .versions import normalize_name

SCHEDULE_CHOICES = ["Global", "Every hour", "Every 6 hours", "Daily", "Weekly", "Disabled"]


# ---------- helpers ----------
def _latest_scan(conn, project_id: str):
    return conn.execute(
        "SELECT * FROM scans WHERE project_id=? ORDER BY id DESC LIMIT 1", (project_id,)
    ).fetchone()


def _statuses(conn, project_id: str) -> dict[tuple[str, str], str]:
    rows = conn.execute(
        "SELECT vuln_id, package, status FROM vuln_status WHERE project_id=?", (project_id,)
    ).fetchall()
    return {(r["vuln_id"], r["package"]): r["status"] for r in rows}


def vuln_key(project_id: str, vuln_id: str, package: str) -> str:
    return f"{project_id}~{vuln_id}~{package}"


def _apply_statuses(packages: list[dict], statuses: dict, project_id: str, project_name: str) -> list[dict]:
    for p in packages:
        for v in p["cves"]:
            v["status"] = statuses.get((v["id"], p["name"]), "Open")
            v["ecosystem"] = p.get("ecosystem")
            v["project"] = project_name
            v["projectId"] = project_id
            v["key"] = vuln_key(project_id, v["id"], p["name"])
        open_cves = [v for v in p["cves"] if v["status"] == "Open"]
        # severity shown for a package reflects only issues still open
        p["count"] = len(open_cves)
        if p["cves"]:
            top = max((v["severity"] for v in open_cves), key=severity_rank, default="Safe")
            p["severity"] = top
            p["status"] = "Vulnerable" if open_cves else "Safe"
    return packages


def project_summary(conn, row) -> dict:
    scan = _latest_scan(conn, row["id"])
    base = {
        "id": row["id"], "name": row["name"], "ecosystem": row["ecosystem"],
        "schedule": row["schedule"] if row["schedule"] != "Global" else "Global schedule",
        "scheduleValue": row["schedule"],
        "createdAt": row["created_at"],
    }
    if not scan:
        return {**base, "dependencies": 0, "vulnerable": 0, "severity": "Safe",
                "lastScan": "Not scanned", "score": 100, "issues": 0}
    result = json.loads(scan["result_json"])
    packages = _apply_statuses(result["packages"], _statuses(conn, row["id"]), row["id"], row["name"])
    open_by_sev = {s: 0 for s in SEVERITY_ORDER}
    for p in packages:
        for v in p["cves"]:
            if v["status"] == "Open":
                open_by_sev[v["severity"]] += 1
    vulnerable = sum(1 for p in packages if p["status"] == "Vulnerable")
    top = max((p["severity"] for p in packages if p["status"] == "Vulnerable"), key=severity_rank, default="Safe")
    return {**base, "dependencies": len(packages), "vulnerable": vulnerable, "severity": top,
            "lastScan": relative(scan["created_at"]), "lastScanAt": scan["created_at"],
            "score": score_for(open_by_sev), "issues": sum(open_by_sev.values())}


def list_projects() -> list[dict]:
    with db.connect() as conn:
        rows = conn.execute("SELECT * FROM projects ORDER BY created_at DESC").fetchall()
        return [project_summary(conn, r) for r in rows]


def get_project(project_id: str) -> dict | None:
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id=?", (project_id,)).fetchone()
        if not row:
            return None
        summary = project_summary(conn, row)
        scan = _latest_scan(conn, project_id)
        packages, warnings = [], []
        if scan:
            result = json.loads(scan["result_json"])
            packages = _apply_statuses(result["packages"], _statuses(conn, project_id), project_id, row["name"])
            warnings = result.get("warnings", [])
    return {**summary, "packages": packages, "warnings": warnings, "filename": row["filename"]}


def create_project(name: str, ecosystem: str, content: str, filename: str | None, schedule: str) -> dict:
    parsed = parse_dependencies(content, ecosystem, filename)  # validates before saving
    if schedule not in SCHEDULE_CHOICES:
        schedule = "Global"
    project_id = "p" + uuid.uuid4().hex[:8]
    with db.connect() as conn:
        conn.execute(
            "INSERT INTO projects(id,name,ecosystem,filename,content,schedule,created_at) VALUES(?,?,?,?,?,?,?)",
            (project_id, name.strip(), parsed.ecosystem, filename, content, schedule, db.iso()),
        )
    return {"id": project_id, "parsed": parsed}


def delete_project(project_id: str) -> bool:
    with db.connect() as conn:
        cur = conn.execute("DELETE FROM projects WHERE id=?", (project_id,))
        conn.execute("DELETE FROM vuln_status WHERE project_id=?", (project_id,))
        return cur.rowcount > 0


# ---------- scanning ----------
async def scan_project(project_id: str, trigger: str = "manual") -> dict:
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id=?", (project_id,)).fetchone()
        if not row:
            raise KeyError(project_id)
        earlier = conn.execute("SELECT result_json FROM scans WHERE project_id=?", (project_id,)).fetchall()
    parsed = parse_dependencies(row["content"], row["ecosystem"], row["filename"])
    result = await scan_parsed(parsed)

    with db.connect() as conn:
        conn.execute(
            "INSERT INTO scans(project_id,created_at,duration,trigger,result_json) VALUES(?,?,?,?,?)",
            (project_id, db.iso(), result["durationSeconds"], trigger, json.dumps(result)),
        )
        statuses = _statuses(conn, project_id)

    # A finding is "new" only if no earlier scan of this project ever contained it.
    old_keys = set()
    for scan_row in earlier:
        for p in json.loads(scan_row["result_json"])["packages"]:
            old_keys.update((v["id"], p["name"]) for v in p["cves"])
    new_vulns = []
    for p in result["packages"]:
        for v in p["cves"]:
            if (v["id"], p["name"]) not in old_keys and statuses.get((v["id"], p["name"]), "Open") == "Open":
                new_vulns.append(v)
    alerts_sent = await notifier.dispatch_new_findings(row["name"], new_vulns)

    result["packages"] = _apply_statuses(result["packages"], statuses, project_id, row["name"])
    result["newFindings"] = len(new_vulns)
    result["alertsDispatched"] = alerts_sent
    return result


def project_history(project_id: str) -> list[dict]:
    with db.connect() as conn:
        rows = conn.execute(
            "SELECT id, created_at, duration, result_json FROM scans WHERE project_id=? ORDER BY id DESC LIMIT 30",
            (project_id,),
        ).fetchall()
    out = []
    counts = []
    for r in rows:
        res = json.loads(r["result_json"])
        counts.append(sum(len(p["cves"]) for p in res["packages"]))
    for i, r in enumerate(rows):
        prev = counts[i + 1] if i + 1 < len(rows) else counts[i]
        out.append({
            "date": db.parse_iso(r["created_at"]).astimezone().strftime("%b %d, %H:%M"),
            "issues": counts[i],
            "difference": counts[i] - prev if i + 1 < len(rows) else 0,
            "duration": f"{r['duration']:.1f}s",
        })
    return out


# ---------- vulnerabilities ----------
def all_vulnerabilities() -> list[dict]:
    out = []
    with db.connect() as conn:
        for row in conn.execute("SELECT * FROM projects").fetchall():
            scan = _latest_scan(conn, row["id"])
            if not scan:
                continue
            pkgs = _apply_statuses(json.loads(scan["result_json"])["packages"], _statuses(conn, row["id"]), row["id"], row["name"])
            for p in pkgs:
                out.extend(p["cves"])
    out.sort(key=lambda v: (-severity_rank(v["severity"]), -(v.get("cvss") or 0)))
    return out


def find_vulnerability(key: str) -> dict | None:
    return next((v for v in all_vulnerabilities() if v["key"] == key), None)


def set_vulnerability_status(key: str, status: str) -> dict | None:
    vuln = find_vulnerability(key)
    if not vuln:
        return None
    with db.connect() as conn:
        conn.execute(
            "INSERT INTO vuln_status(project_id,vuln_id,package,status,updated_at) VALUES(?,?,?,?,?) "
            "ON CONFLICT(project_id,vuln_id,package) DO UPDATE SET status=excluded.status, updated_at=excluded.updated_at",
            (vuln["projectId"], vuln["id"], vuln["package"], status, db.iso()),
        )
    vuln["status"] = status
    return vuln


# ---------- fixed dependency file ----------
def fixed_file(project_id: str) -> dict | None:
    project = get_project(project_id)
    if not project:
        return None
    with db.connect() as conn:
        row = conn.execute("SELECT content, ecosystem FROM projects WHERE id=?", (project_id,)).fetchone()
    fixes = {p["name"]: p["fixedVersion"] for p in project["packages"] if p["status"] == "Vulnerable" and p["fixedVersion"]}
    content = build_fixed_content(row["content"], row["ecosystem"], fixes)
    return {
        "filename": "requirements-fixed.txt" if row["ecosystem"] == "Python" else "package-fixed.json",
        "content": content,
        "changes": len(fixes),
    }


# ---------- dashboard ----------
def alerts_list(limit: int = 200) -> list[dict]:
    from .util import relative as rel
    with db.connect() as conn:
        rows = conn.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [{
        "id": r["id"], "time": rel(r["created_at"]), "createdAt": r["created_at"], "project": r["project"],
        "package": r["package"], "vulnId": r["vuln_id"], "severity": r["severity"], "channel": r["channel"],
        "status": r["status"], "detail": r["detail"], "read": bool(r["is_read"]),
    } for r in rows]


def dashboard(next_scan: str, last_scan_label: str | None = None) -> dict:
    projects = list_projects()
    vulns = [v for v in all_vulnerabilities() if v["status"] == "Open"]
    severity = [{"name": s, "value": sum(1 for v in vulns if v["severity"] == s)} for s in ("Critical", "High", "Medium", "Low")]
    per_pkg: dict[str, int] = {}
    shown: dict[str, str] = {}
    for v in vulns:
        # "Pillow" and "pillow" are the same library, so count them together
        key = normalize_name(v.get("ecosystem") or "PyPI", v["package"])
        per_pkg[key] = per_pkg.get(key, 0) + 1
        shown.setdefault(key, v["package"])
    top = sorted(({"name": shown[k], "issues": n} for k, n in per_pkg.items()), key=lambda x: -x["issues"])[:5]
    scanned = [p for p in projects if p.get("lastScanAt")]
    last = max(scanned, key=lambda p: p["lastScanAt"]) if scanned else None
    return {
        "stats": {
            "projects": len(projects),
            "dependencies": sum(p["dependencies"] for p in projects),
            "vulnerable": sum(p["vulnerable"] for p in projects),
            "critical": sum(1 for v in vulns if v["severity"] == "Critical"),
            "lastScan": last["lastScan"] if last else "Never",
            "lastScanProject": last["name"] if last else "",
            "nextScan": next_scan,
        },
        "severity": severity,
        "trend": trend(),
        "top": top,
        "recentAlerts": alerts_list(4),
        "projectsAtRisk": sorted((p for p in projects if p["issues"] > 0), key=lambda p: p["score"])[:4],
    }


def trend(days: int = 30) -> list[dict]:
    """Open issues per day, rebuilt from real scan history (latest scan per project per day)."""
    today = db.utcnow().date()
    start = today - timedelta(days=days - 1)
    with db.connect() as conn:
        rows = conn.execute("SELECT project_id, created_at, result_json FROM scans ORDER BY id").fetchall()
    per_project: dict[str, dict] = {}
    for r in rows:
        day = db.parse_iso(r["created_at"]).date()
        total = sum(len(p["cves"]) for p in json.loads(r["result_json"])["packages"])
        per_project.setdefault(r["project_id"], {})[day] = total
    out, previous_total = [], 0
    for i in range(days):
        day = start + timedelta(days=i)
        total = 0
        for series in per_project.values():
            known = [d for d in series if d <= day]
            if known:
                total += series[max(known)]
        out.append({"day": f"{day:%b %d}", "issues": total, "fixed": max(0, previous_total - total)})
        previous_total = total
    if days <= 15:
        return out
    # Long ranges show one point per two days; fixed counts of both days are added up.
    newest_first, merged = out[::-1], []
    for i in range(0, len(newest_first), 2):
        pair = newest_first[i:i + 2]
        merged.append({"day": pair[0]["day"], "issues": pair[0]["issues"], "fixed": sum(p["fixed"] for p in pair)})
    return merged[::-1]
