import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import pytest
from app import cvss, parsers, versions
from app.scanner import _group_vulns, _fixed_version


def test_cvss_reference_scores():
    assert cvss.base_score("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H") == 9.8
    assert cvss.base_score("CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N") == 6.1
    assert cvss.base_score("CVSS:4.0/AV:N") is None
    assert cvss.severity_from_score(9.8) == "Critical" and cvss.severity_from_score(7.5) == "High"


def test_requirements_parser():
    r = parsers.parse_dependencies("requests==2.19.0\nflask>=1.0\n# note\n-r x.txt\nnumpy\n")
    names = {d.name: d for d in r.dependencies}
    assert names["requests"].pinned and not names["flask"].pinned and "numpy" not in names
    assert len(r.warnings) == 2


def test_package_json_and_lockfile():
    r = parsers.parse_dependencies('{"dependencies":{"lodash":"^4.17.15"},"devDependencies":{"vite":"6.1.0"}}')
    assert {d.name: d.version for d in r.dependencies} == {"lodash": "4.17.15", "vite": "6.1.0"}
    lock = '{"lockfileVersion":3,"packages":{"":{},"node_modules/a":{"version":"1.0.0"},"node_modules/a/node_modules/b":{"version":"2.0.0"}}}'
    assert {d.name for d in parsers.parse_dependencies(lock).dependencies} == {"a", "b"}


def test_bad_input():
    for bad in ("", "   ", "{oops", "!!! nothing useful"):
        with pytest.raises(parsers.ParseError):
            parsers.parse_dependencies(bad, "Python" if not bad.startswith("{") else "Node")


def test_version_compare():
    assert versions.compare("PyPI", "2.20.0", "2.19.0") == 1
    assert versions.compare("npm", "4.17.21", "4.17.9") == 1
    assert versions.compare("npm", "1.0.0", "1.0.0-beta") == 1


def test_alias_grouping_and_fix_selection():
    a = {"id": "GHSA-1", "aliases": ["CVE-1"]}
    b = {"id": "PYSEC-1", "aliases": ["CVE-1"]}
    c = {"id": "GHSA-2", "aliases": []}
    assert sorted(len(g) for g in _group_vulns([a, b, c])) == [1, 2]
    vuln = {"affected": [{"package": {"ecosystem": "PyPI", "name": "Django"}, "ranges": [{"events": [
        {"introduced": "0"}, {"fixed": "2.2.10"}, {"introduced": "3.0"}, {"fixed": "3.0.3"}]}]}]}
    assert _fixed_version(vuln, "PyPI", "django", "2.2.0") == "2.2.10"
    assert _fixed_version(vuln, "PyPI", "django", "3.0.1") == "3.0.3"
    assert _fixed_version(vuln, "PyPI", "django", "9.0") is None
