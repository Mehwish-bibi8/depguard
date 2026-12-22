"""Create two demo projects (one Python, one Node) in a running DepGuard backend.

Usage:  python seed_demo.py [email] [password]
(or set DEPGUARD_ADMIN_PASSWORD; if neither is given you are asked for the password)
"""
import getpass
import os
import sys
from pathlib import Path

import httpx

BASE = "http://localhost:8000"
email = sys.argv[1] if len(sys.argv) > 1 else "admin@depguard.dev"
password = sys.argv[2] if len(sys.argv) > 2 else (os.getenv("DEPGUARD_ADMIN_PASSWORD") or getpass.getpass("Admin password: "))
samples = Path(__file__).resolve().parent.parent / "samples"

with httpx.Client(base_url=BASE, timeout=120) as c:
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    r.raise_for_status()
    headers = {"Authorization": "Bearer " + r.json()["token"]}
    for name, eco, filename in [
        ("Student Portal API", "Python", "requirements.txt"),
        ("Blog Backend", "Node", "package.json"),
    ]:
        data = {"name": name, "ecosystem": eco, "schedule": "Daily"}
        files = {"file": (filename, (samples / filename).read_bytes())}
        r = c.post("/api/projects", headers=headers, data=data, files=files)
        r.raise_for_status()
        p = r.json()
        print(f"{name}: {p['dependencies']} packages, {p['vulnerable']} vulnerable, score {p['score']}")
