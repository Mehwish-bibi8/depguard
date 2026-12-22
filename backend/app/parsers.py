"""Parse dependency files (requirements.txt, package.json, package-lock.json)."""
import json
import re
from dataclasses import dataclass, field

ECOSYSTEMS = {"Python": "PyPI", "Node": "npm"}


class ParseError(ValueError):
    pass


@dataclass
class Dependency:
    name: str
    version: str
    pinned: bool = True
    line: int | None = None
    note: str | None = None


@dataclass
class ParseResult:
    ecosystem: str  # "Python" or "Node"
    dependencies: list[Dependency] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


_REQ_LINE = re.compile(
    r"^(?P<name>[A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?P<spec>(?:[=!<>~]=?=?|===)\s*[^;#\s,]+(?:\s*,\s*[=!<>~]=?=?\s*[^;#\s,]+)*)?"
)
_SPEC_PART = re.compile(r"(===|==|~=|>=|<=|!=|<|>)\s*([A-Za-z0-9.*+!_-]+)")


def detect_ecosystem(content: str, filename: str | None = None) -> str:
    name = (filename or "").lower()
    if name.endswith(".json") or content.lstrip().startswith("{"):
        return "Node"
    return "Python"


def parse_requirements(content: str) -> ParseResult:
    result = ParseResult("Python")
    seen: set[str] = set()
    for number, raw in enumerate(content.splitlines(), start=1):
        line = raw.split(" #")[0].strip() if " #" in raw else raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("-") or "://" in line or line.startswith("."):
            result.warnings.append(f"Line {number}: skipped option or URL '{line[:40]}'")
            continue
        m = _REQ_LINE.match(line)
        if not m:
            result.warnings.append(f"Line {number}: could not understand '{line[:40]}'")
            continue
        name = m.group("name")
        spec = m.group("spec") or ""
        parts = _SPEC_PART.findall(spec)
        exact = next((v for op, v in parts if op in ("==", "===") and "*" not in v), None)
        if exact:
            dep = Dependency(name, exact, True, number)
        else:
            lower = next((v for op, v in parts if op in (">=", "~=", ">")), None)
            if lower:
                dep = Dependency(
                    name, lower, False, number,
                    f"Version not pinned ({spec.strip()}); scanned lowest allowed version {lower}",
                )
            else:
                result.warnings.append(
                    f"Line {number}: '{name}' has no version, so it was skipped. Pin it with =="
                )
                continue
        key = re.sub(r"[-_.]+", "-", name).lower()
        if key in seen:
            continue
        seen.add(key)
        result.dependencies.append(dep)
    return result


_NPM_VERSION = re.compile(r"(\d+)(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(-[0-9A-Za-z.-]+)?")


def _clean_npm_version(spec: str) -> tuple[str | None, bool]:
    spec = spec.strip()
    if not spec or spec in ("*", "latest", "next") or "://" in spec or spec.startswith(("git", "file:", "link:", "workspace:", "npm:")):
        return None, False
    m = _NPM_VERSION.search(spec)
    if not m:
        return None, False
    major, minor, patch, pre = m.groups()
    minor = "0" if minor is None or minor in "xX*" else minor
    patch = "0" if patch is None or patch in "xX*" else patch
    version = f"{major}.{minor}.{patch}{pre or ''}"
    exact = bool(re.fullmatch(r"v?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?", spec))
    return version, exact


def parse_package_json(content: str) -> ParseResult:
    try:
        data = json.loads(content)
    except json.JSONDecodeError as exc:
        raise ParseError(f"This is not valid JSON ({exc.msg} at line {exc.lineno}).") from exc
    if not isinstance(data, dict):
        raise ParseError("package.json must contain a JSON object.")
    result = ParseResult("Node")

    # package-lock.json gives exact installed versions, including transitive ones.
    if "lockfileVersion" in data:
        seen: dict[str, str] = {}
        for path, info in (data.get("packages") or {}).items():
            if not path or "node_modules/" not in path or not isinstance(info, dict):
                continue
            name = path.split("node_modules/")[-1]
            if info.get("version") and not info.get("link"):
                seen[f"{name}@{info['version']}"] = name
        if not seen:  # lockfile v1
            def walk(deps):
                for name, info in (deps or {}).items():
                    if isinstance(info, dict) and info.get("version"):
                        seen[f"{name}@{info['version']}"] = name
                        walk(info.get("dependencies"))
            walk(data.get("dependencies"))
        for key, name in sorted(seen.items()):
            result.dependencies.append(Dependency(name, key.rsplit("@", 1)[1], True))
        result.warnings.append("package-lock.json detected: all installed (including nested) packages were scanned.")
        return result

    found = False
    seen_names: set[str] = set()
    for section in ("dependencies", "devDependencies", "optionalDependencies"):
        block = data.get(section)
        if not isinstance(block, dict):
            continue
        found = True
        for name, spec in block.items():
            if name in seen_names:
                continue
            seen_names.add(name)
            version, exact = _clean_npm_version(str(spec))
            if not version:
                result.warnings.append(f"'{name}' ({spec}) has no resolvable version, so it was skipped.")
                continue
            note = None if exact else f"Range '{spec}'; scanned {version} (lowest matching)"
            result.dependencies.append(Dependency(name, version, exact, None, note))
    if not found:
        raise ParseError("No 'dependencies' or 'devDependencies' found in this package.json.")
    return result


def parse_dependencies(content: str, ecosystem: str | None = None, filename: str | None = None) -> ParseResult:
    content = content or ""
    if not content.strip():
        raise ParseError("The dependency file is empty.")
    detected = detect_ecosystem(content, filename)
    chosen = ecosystem if ecosystem in ECOSYSTEMS else detected
    warnings = []
    if chosen != detected:
        warnings.append(f"The file looks like a {detected} file, so it was scanned as {detected}.")
        chosen = detected
    result = parse_package_json(content) if chosen == "Node" else parse_requirements(content)
    result.warnings = warnings + result.warnings
    if not result.dependencies:
        raise ParseError(
            "No scannable dependencies were found. Use lines like 'requests==2.31.0' (Python) "
            "or a package.json with a dependencies block (Node)."
        )
    return result


def build_fixed_content(content: str, ecosystem: str, fixes: dict[str, str]) -> str:
    """Return the dependency file with vulnerable versions replaced by fixed ones."""
    fixes = {k.lower(): v for k, v in fixes.items()}
    if ecosystem == "Node":
        data = json.loads(content)
        if "lockfileVersion" in data:
            return content
        for section in ("dependencies", "devDependencies", "optionalDependencies"):
            for name in list((data.get(section) or {}).keys()):
                if name.lower() in fixes:
                    data[section][name] = f"^{fixes[name.lower()]}"
        return json.dumps(data, indent=2) + "\n"
    out = []
    for raw in content.splitlines():
        m = _REQ_LINE.match(raw.strip())
        if m and m.group("name").lower().replace("_", "-") in {k.replace("_", "-") for k in fixes}:
            key = next(k for k in fixes if k.replace("_", "-") == m.group("name").lower().replace("_", "-"))
            out.append(f"{m.group('name')}=={fixes[key]}")
        else:
            out.append(raw)
    return "\n".join(out) + "\n"
