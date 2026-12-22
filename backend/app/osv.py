"""Client for the public OSV.dev vulnerability database (https://osv.dev)."""
import asyncio
import json
from datetime import timedelta

import httpx

from . import db
from .config import OSV_BASE_URL, OSV_CACHE_HOURS, OSV_TIMEOUT_SECONDS


class OSVError(RuntimeError):
    """Raised when OSV.dev cannot be reached or returns an unusable answer."""


class OSVClient:
    def __init__(self, base_url: str = OSV_BASE_URL):
        self.base_url = base_url.rstrip("/")
        self._client: httpx.AsyncClient | None = None

    async def __aenter__(self):
        self._client = httpx.AsyncClient(timeout=OSV_TIMEOUT_SECONDS)
        return self

    async def __aexit__(self, *exc):
        if self._client:
            await self._client.aclose()

    async def _request(self, method: str, path: str, **kwargs):
        last: Exception | None = None
        for attempt in range(3):
            try:
                resp = await self._client.request(method, f"{self.base_url}{path}", **kwargs)
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise OSVError(f"OSV.dev answered with HTTP {resp.status_code}")
                resp.raise_for_status()
                return resp.json()
            except (httpx.HTTPError, OSVError, json.JSONDecodeError) as exc:
                last = exc
                await asyncio.sleep(0.6 * (attempt + 1))
        raise OSVError(
            "Could not reach the OSV.dev vulnerability database. "
            "Check your internet connection and try again."
        ) from last

    async def query_batch(self, packages: list[tuple[str, str, str]]) -> list[list[str]]:
        """packages: [(osv_ecosystem, name, version)] -> list of OSV ids per package."""
        results: list[list[str]] = []
        for start in range(0, len(packages), 500):
            chunk = packages[start : start + 500]
            body = {
                "queries": [
                    {"package": {"name": name, "ecosystem": eco}, "version": version}
                    for eco, name, version in chunk
                ]
            }
            data = await self._request("POST", "/v1/querybatch", json=body)
            answers = data.get("results", [])
            if len(answers) != len(chunk):
                raise OSVError("OSV.dev returned an unexpected response.")
            for answer in answers:
                results.append([v["id"] for v in answer.get("vulns", [])])
        return results

    async def get_vuln(self, vuln_id: str) -> dict:
        cutoff = db.iso(db.utcnow() - timedelta(hours=OSV_CACHE_HOURS))
        with db.connect() as conn:
            row = conn.execute(
                "SELECT json FROM vuln_cache WHERE vuln_id=? AND fetched_at>=?", (vuln_id, cutoff)
            ).fetchone()
        if row:
            return json.loads(row["json"])
        data = await self._request("GET", f"/v1/vulns/{vuln_id}")
        with db.connect() as conn:
            conn.execute(
                "INSERT INTO vuln_cache(vuln_id,json,fetched_at) VALUES(?,?,?) "
                "ON CONFLICT(vuln_id) DO UPDATE SET json=excluded.json, fetched_at=excluded.fetched_at",
                (vuln_id, json.dumps(data), db.iso()),
            )
        return data

    async def get_many(self, ids: list[str], concurrency: int = 8) -> dict[str, dict]:
        sem = asyncio.Semaphore(concurrency)

        async def one(vid: str):
            async with sem:
                return vid, await self.get_vuln(vid)

        pairs = await asyncio.gather(*(one(v) for v in dict.fromkeys(ids)))
        return dict(pairs)
