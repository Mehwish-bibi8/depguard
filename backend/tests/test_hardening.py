import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import pytest
from app import notifier, parsers, reports, service


def test_requirements_duplicates_are_merged_by_normalised_name():
    r = parsers.parse_dependencies("Pillow==9.0.0\npillow==9.0.0\ntyping_extensions==4.0.0\ntyping-extensions==4.0.0\n")
    assert [d.name for d in r.dependencies] == ["Pillow", "typing_extensions"]


def test_csv_cells_cannot_start_a_formula():
    assert reports._csv_safe("=HYPERLINK(1)") == "'=HYPERLINK(1)"
    assert reports._csv_safe("+1") == "'+1"
    assert reports._csv_safe("requests") == "requests"
    assert reports._csv_safe(None) == ""


def test_alert_settings_are_validated():
    with pytest.raises(ValueError):
        notifier._validate("discordWebhook", "http://127.0.0.1:8000/steal")
    with pytest.raises(ValueError):
        notifier._validate("threshold", "Urgent")
    with pytest.raises(ValueError):
        notifier._validate("port", "99999")
    with pytest.raises(ValueError):
        notifier._validate("smtpHost", "smtp.gmail.com/evil")
    assert notifier._validate("discordWebhook", "https://discord.com/api/webhooks/123/abc-DEF_1")
    assert notifier._validate("port", "587") == "587"
    assert notifier._validate("recipients", [" a@b.com ", ""]) == ["a@b.com"]


def test_dashboard_counts_pillow_and_pillow_once(monkeypatch):
    def vuln(pkg, n):
        return {"id": f"CVE-{n}", "package": pkg, "ecosystem": "PyPI", "severity": "High", "status": "Open"}
    monkeypatch.setattr(service, "list_projects", lambda: [])
    monkeypatch.setattr(service, "all_vulnerabilities", lambda: [vuln("Pillow", 1), vuln("pillow", 2), vuln("Django", 3)])
    monkeypatch.setattr(service, "trend", lambda: [])
    monkeypatch.setattr(service, "alerts_list", lambda limit=200: [])
    top = service.dashboard("x")["top"]
    assert top[0] == {"name": "Pillow", "issues": 2} and len(top) == 2
