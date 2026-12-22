"""Turns a dependency file into a scored vulnerability report using OSV.dev."""
import time
import uuid

from . import cvss
from .osv import OSVClient
from .parsers import ECOSYSTEMS, ParseResult, parse_dependencies
from .versions import compare, normalize_name

SEVERITY_ORDER = ["Safe", "Low", "Medium", "High", "Critical"]
_DB_SEVERITY = {"CRITICAL": "Critical", "HIGH": "High", "MODERATE": "Medium", "MEDIUM": "Medium", "LOW": "Low"}
_SCORE_FOR_SEVERITY = {"Critical": 9.5, "High": 7.5, "Medium": 5.0, "Low": 2.5}


def severity_rank(name: str) -> int:
    return SEVERITY_ORDER.index(name) if name in SEVERITY_ORDER else 0


def _extract_severity(vuln: dict) -> tuple[str, float | None]:
    best_score = None
    for entry in vuln.get("severity", []) or []:
        score = cvss.base_score(entry.get("score", ""))
        if score is not None and (best_score is None or score > best_score):
            best_score = score
    if best_score is not None:
        return cvss.severity_from_score(best_score), best_score
    label = str((vuln.get("database_specific") or {}).get("severity", "")).upper()
    if label in _DB_SEVERITY:
        return _DB_SEVERITY[label], None
    for aff in vuln.get("affected", []) or []:
        label = str((aff.get("database_specific") or {}).get("severity", "")).upper()
        if label in _DB_SEVERITY:
            return _DB_SEVERITY[label], None
    return "Medium", None  # OSV gave no rating; be cautious but not alarmist


def _affected_for(vuln: dict, osv_eco: str, name: str) -> list[dict]:
    want = normalize_name(osv_eco, name)
    return [
        a for a in vuln.get("affected", []) or []
        if (a.get("package") or {}).get("ecosystem", "").split(":")[0] == osv_eco
        and normalize_name(osv_eco, (a.get("package") or {}).get("name", "")) == want
    ]


def _fixed_version(vuln: dict, osv_eco: str, name: str, installed: str) -> str | None:
    candidates = []
    for aff in _affected_for(vuln, osv_eco, name):
        for rng in aff.get("ranges", []) or []:
            for event in rng.get("events", []) or []:
                fixed = event.get("fixed")
                if fixed and compare(osv_eco, fixed, installed) > 0:
                    candidates.append(fixed)
    if not candidates:
        return None
    best = candidates[0]
    for c in candidates[1:]:
        if compare(osv_eco, c, best) < 0:
            best = c
    return best


def _affected_text(vuln: dict, osv_eco: str, name: str) -> str:
    parts = []
    for aff in _affected_for(vuln, osv_eco, name):
        for rng in aff.get("ranges", []) or []:
            intro, fixed = None, None
            for event in rng.get("events", []) or []:
                intro = event.get("introduced", intro)
                fixed = event.get("fixed", fixed)
                if "fixed" in event:
                    parts.append(
                        f"< {fixed}" if intro in (None, "0") else f"{intro} to < {fixed}"
                    )
                    intro = fixed = None
            if intro is not None:
                parts.append("all versions" if intro == "0" else f">= {intro}")
    return ", ".join(dict.fromkeys(parts)) or "See advisory"


def _display_id(vuln: dict) -> str:
    ids = [vuln["id"], *(vuln.get("aliases") or [])]
    for prefix in ("CVE-", "GHSA-", "PYSEC-"):
        for i in ids:
            if i.startswith(prefix):
                return i
    return vuln["id"]


def _group_vulns(vulns: list[dict]) -> list[list[dict]]:
    """Merge records that describe the same issue (via aliases)."""
    groups: list[tuple[set[str], list[dict]]] = []
    for v in vulns:
        keys = {v["id"], *(v.get("aliases") or [])}
        merged_keys, merged = set(keys), [v]
        rest = []
        for gkeys, gitems in groups:
            if gkeys & keys:
                merged_keys |= gkeys
                merged.extend(gitems)
            else:
                rest.append((gkeys, gitems))
        groups = rest + [(merged_keys, merged)]
    return [g[1] for g in groups]


def _build_vuln(group: list[dict], osv_eco: str, name: str, version: str) -> dict:
    # Pick the most severe record in the group as the source of truth.
    rated = [(v, *_extract_severity(v)) for v in group]
    primary, severity, score = max(
        rated, key=lambda t: (severity_rank(t[1]), t[2] or 0)
    )
    all_ids = [i for v in group for i in [v["id"], *(v.get("aliases") or [])]]
    display = next((i for i in all_ids if i.startswith("CVE-")), None) or _display_id(primary)
    fixes = [f for v in group if (f := _fixed_version(v, osv_eco, name, version))]
    fixed = min(fixes, key=lambda f: _cmp_key(osv_eco, f)) if fixes else None
    summary = primary.get("summary") or (primary.get("details") or "").strip().split("\n")[0][:240]
    published = min((v.get("published") or "9999") for v in group)[:10]
    refs = [f"https://osv.dev/vulnerability/{primary['id']}"]
    for v in group:
        for r in v.get("references", []) or []:
            if r.get("url") and r["url"] not in refs and len(refs) < 6:
                refs.append(r["url"])
    return {
        "id": display,
        "osvId": primary["id"],
        "package": name,
        "version": version,
        "severity": severity,
        "cvss": score if score is not None else _SCORE_FOR_SEVERITY.get(severity),
        "cvssEstimated": score is None,
        "published": published,
        "status": "Open",
        "fixedVersion": fixed,
        "summary": summary or "No description provided.",
        "affected": _affected_text(primary, osv_eco, name),
        "references": refs,
    }


def _cmp_key(eco, version):
    from functools import cmp_to_key
    return cmp_to_key(lambda a, b: compare(eco, a, b))(version)


def _highest_fix(eco: str, vulns: list[dict]) -> str | None:
    fixes = [v["fixedVersion"] for v in vulns if v["fixedVersion"]]
    if not fixes:
        return None
    best = fixes[0]
    for f in fixes[1:]:
        if compare(eco, f, best) > 0:
            best = f
    return best


async def scan_parsed(parsed: ParseResult) -> dict:
    started = time.perf_counter()
    osv_eco = ECOSYSTEMS[parsed.ecosystem]
    deps = parsed.dependencies
    async with OSVClient() as osv:
        hits = await osv.query_batch([(osv_eco, d.name, d.version) for d in deps])
        details = await osv.get_many([vid for ids in hits for vid in ids])

    packages, counts = [], {"Critical": 0, "High": 0, "Medium": 0, "Low": 0, "Safe": 0}
    for dep, ids in zip(deps, hits):
        records = [details[i] for i in ids if i in details and not details[i].get("withdrawn")]
        vulns = [
            _build_vuln(group, osv_eco, dep.name, dep.version)
            for group in _group_vulns(records)
        ]
        vulns.sort(key=lambda v: severity_rank(v["severity"]), reverse=True)
        top = vulns[0]["severity"] if vulns else "Safe"
        counts[top] += 1
        packages.append({
            "name": dep.name,
            "version": dep.version,
            "ecosystem": parsed.ecosystem,
            "status": "Vulnerable" if vulns else "Safe",
            "severity": top,
            "count": len(vulns),
            "fixedVersion": _highest_fix(osv_eco, vulns),
            "pinned": dep.pinned,
            "note": dep.note,
            "cves": vulns,
        })
    packages.sort(key=lambda p: (-severity_rank(p["severity"]), p["name"].lower()))
    return {
        "id": f"scan-{uuid.uuid4().hex[:8]}",
        "ecosystem": parsed.ecosystem,
        "scanned": len(packages),
        "duration": f"{time.perf_counter() - started:.1f}s",
        "durationSeconds": round(time.perf_counter() - started, 2),
        "counts": counts,
        "warnings": parsed.warnings,
        "packages": packages,
    }


async def scan_content(content: str, ecosystem: str | None, filename: str | None = None) -> dict:
    return await scan_parsed(parse_dependencies(content, ecosystem, filename))
