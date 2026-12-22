"""Version comparison helpers for PyPI and npm style versions."""
import re

from packaging.version import InvalidVersion, Version

_SEMVER = re.compile(r"^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?")


def _npm_key(value: str):
    m = _SEMVER.match(value.strip())
    if not m:
        return None
    major, minor, patch, pre = m.groups()
    # a release (no prerelease) sorts after its prereleases
    return (int(major), int(minor or 0), int(patch or 0), 1 if pre is None else 0, pre or "")


def compare(ecosystem: str, a: str, b: str) -> int:
    """Return -1, 0 or 1 comparing version a with version b."""
    if ecosystem == "PyPI":
        try:
            va, vb = Version(a), Version(b)
            return (va > vb) - (va < vb)
        except InvalidVersion:
            pass
    else:
        ka, kb = _npm_key(a), _npm_key(b)
        if ka and kb:
            return (ka > kb) - (ka < kb)
    return (a > b) - (a < b)


def normalize_name(ecosystem: str, name: str) -> str:
    if ecosystem == "PyPI":
        return re.sub(r"[-_.]+", "-", name).lower()
    return name.lower()
