"""A tiny stand-in for api.osv.dev used only for offline testing."""
from fastapi import FastAPI, HTTPException

app = FastAPI()

VULNS = {
    "GHSA-x84v-xcm2-53pg": {
        "id": "GHSA-x84v-xcm2-53pg", "aliases": ["CVE-2018-18074"], "published": "2018-10-30T16:49:41Z",
        "summary": "Insecure authentication header handling in requests",
        "severity": [{"type": "CVSS_V3", "score": "CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N"}],
        "affected": [{"package": {"ecosystem": "PyPI", "name": "requests"},
                      "ranges": [{"type": "ECOSYSTEM", "events": [{"introduced": "0"}, {"fixed": "2.20.0"}]}]}],
        "references": [{"type": "ADVISORY", "url": "https://nvd.nist.gov/vuln/detail/CVE-2018-18074"}],
    },
    "PYSEC-2018-28": {  # duplicate of the one above, must be merged
        "id": "PYSEC-2018-28", "aliases": ["CVE-2018-18074", "GHSA-x84v-xcm2-53pg"], "published": "2018-10-30T00:00:00Z",
        "details": "The Requests package sends an HTTP Authorization header to an http URI upon receiving a same-hostname https-to-http redirect.",
        "affected": [{"package": {"ecosystem": "PyPI", "name": "requests"},
                      "ranges": [{"type": "ECOSYSTEM", "events": [{"introduced": "0"}, {"fixed": "2.20.0"}]}]}],
    },
    "GHSA-8q59-q68h-6hv4": {
        "id": "GHSA-8q59-q68h-6hv4", "aliases": ["CVE-2017-18342"], "published": "2019-02-21T00:00:00Z",
        "summary": "Arbitrary code execution in PyYAML",
        "severity": [{"type": "CVSS_V3", "score": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"}],
        "affected": [{"package": {"ecosystem": "PyPI", "name": "PyYAML"},
                      "ranges": [{"type": "ECOSYSTEM", "events": [{"introduced": "0"}, {"fixed": "4.1"}]}]}],
    },
    "GHSA-p6mc-m468-83gw": {
        "id": "GHSA-p6mc-m468-83gw", "aliases": ["CVE-2020-8203"], "published": "2020-07-15T00:00:00Z",
        "summary": "Prototype Pollution in lodash",
        "database_specific": {"severity": "HIGH"},
        "affected": [{"package": {"ecosystem": "npm", "name": "lodash"},
                      "ranges": [{"type": "SEMVER", "events": [{"introduced": "0"}, {"fixed": "4.17.19"}]}]}],
    },
    "GHSA-29mw-wpgm-hmr9": {
        "id": "GHSA-29mw-wpgm-hmr9", "aliases": ["CVE-2020-28500"], "published": "2021-02-15T00:00:00Z",
        "summary": "Regular Expression Denial of Service (ReDoS) in lodash",
        "database_specific": {"severity": "MODERATE"},
        "affected": [{"package": {"ecosystem": "npm", "name": "lodash"},
                      "ranges": [{"type": "SEMVER", "events": [{"introduced": "0"}, {"fixed": "4.17.21"}]}]}],
    },
}
HITS = {
    ("PyPI", "requests", "2.19.0"): ["GHSA-x84v-xcm2-53pg", "PYSEC-2018-28"],
    ("PyPI", "pyyaml", "3.13"): ["GHSA-8q59-q68h-6hv4"],
    ("npm", "lodash", "4.17.15"): ["GHSA-p6mc-m468-83gw", "GHSA-29mw-wpgm-hmr9"],
}
CALLS = {"batch": 0, "vuln": 0}


@app.post("/v1/querybatch")
def batch(body: dict):
    CALLS["batch"] += 1
    out = []
    for q in body["queries"]:
        key = (q["package"]["ecosystem"], q["package"]["name"].lower(), q["version"])
        out.append({"vulns": [{"id": i, "modified": "2024-01-01T00:00:00Z"} for i in HITS.get(key, [])]})
    return {"results": out}


@app.get("/v1/vulns/{vid}")
def vuln(vid: str):
    CALLS["vuln"] += 1
    if vid not in VULNS:
        raise HTTPException(404)
    return VULNS[vid]


@app.get("/calls")
def calls():
    return CALLS
