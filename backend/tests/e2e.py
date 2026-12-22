import json, os, sys, httpx
PASSWORD = os.environ["DEPGUARD_ADMIN_PASSWORD"]  # start the server with the same variable
B = "http://127.0.0.1:8000"
c = httpx.Client(base_url=B, timeout=30)
def ok(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name, extra); 
    if not cond: sys.exit(1)

r = c.post("/api/auth/login", json={"email": "admin@depguard.dev", "password": "wrong"})
ok("bad login rejected", r.status_code == 401, r.json())
r = c.post("/api/auth/login", json={"email": "admin@depguard.dev", "password": PASSWORD})
ok("login", r.status_code == 200)
H = {"Authorization": "Bearer " + r.json()["token"]}
ok("no token rejected", c.get("/api/projects").status_code == 401)

# quick scan, python
r = c.post("/api/scan", headers=H, data={"ecosystem": "Python", "content": "requests==2.19.0\npyyaml==3.13\nflask==3.0.2\nnumpy\n"})
d = r.json(); ok("quick scan python", r.status_code == 200, d["counts"])
pk = {p["name"]: p for p in d["packages"]}
ok("duplicates merged (1 vuln for requests)", pk["requests"]["count"] == 1, pk["requests"]["cves"][0]["id"])
ok("requests: CVE id, High, fix 2.20.0", pk["requests"]["cves"][0]["id"] == "CVE-2018-18074" and pk["requests"]["severity"] == "High" and pk["requests"]["fixedVersion"] == "2.20.0", pk["requests"]["cves"][0]["cvss"])
ok("pyyaml critical 9.8", pk["pyyaml"]["severity"] == "Critical" and pk["pyyaml"]["cves"][0]["cvss"] == 9.8)
ok("safe package", pk["flask"]["status"] == "Safe")
ok("unpinned warning", any("numpy" in w for w in d["warnings"]), d["warnings"])

# validation errors
r = c.post("/api/scan", headers=H, data={"ecosystem": "Python", "content": "   "}); ok("empty rejected", r.status_code == 422, r.json())
r = c.post("/api/scan", headers=H, data={"ecosystem": "Node", "content": "{bad json"}); ok("bad json 422", r.status_code == 422, r.json())

# node
pkg = json.dumps({"dependencies": {"lodash": "^4.17.15", "react": "19.0.0"}})
r = c.post("/api/scan", headers=H, data={"ecosystem": "Python", "content": pkg})
d = r.json(); ok("auto-detect node + estimated severity", d["ecosystem"] == "Node", d["warnings"])
lod = next(p for p in d["packages"] if p["name"] == "lodash")
ok("lodash 2 vulns, fix 4.17.21", lod["count"] == 2 and lod["fixedVersion"] == "4.17.21", lod["fixedVersion"])

# configure alerts (console) + create projects
r = c.put("/api/alert-settings", headers=H, json={"console": True, "threshold": "High", "discordWebhook": "https://discord.com/api/webhooks/0/invalid-test-token", "discord": True})
ok("alert settings saved & secret masked", r.json()["discordWebhookSet"] and r.json()["discordWebhook"] == "")
r = c.post("/api/projects", headers=H, data={"name": "Student Portal API", "ecosystem": "Python", "schedule": "Daily"}, files={"file": ("requirements.txt", b"requests==2.19.0\npyyaml==3.13\nflask==3.0.2\n")})
ok("create project", r.status_code == 201, r.json()["vulnerable"]); P = r.json(); pid = P["id"]
ok("project score & severity", P["severity"] == "Critical" and P["score"] == 100 - 20 - 10, P["score"])
r = c.post("/api/projects", headers=H, data={"name": "Blog Backend", "ecosystem": "Node", "schedule": "Global"}, files={"file": ("package.json", pkg.encode())})
ok("create node project", r.status_code == 201); pid2 = r.json()["id"]
al = c.get("/api/alerts", headers=H).json()
ok("alerts logged (console sent, discord failed)", {a["channel"] for a in al} == {"Console", "Discord"} and any(a["status"] == "Failed" for a in al), [(a["package"], a["channel"], a["status"]) for a in al][:6])

# rescan produces no duplicate alerts
n_before = len(al); c.post(f"/api/projects/{pid}/scan", headers=H)
ok("rescan no new alerts", len(c.get("/api/alerts", headers=H).json()) == n_before)

# vulnerabilities & status
vs = c.get("/api/vulnerabilities", headers=H).json(); ok("vuln list", len(vs) == 4, [v["id"] for v in vs])
key = next(v["key"] for v in vs if v["package"] == "requests")
r = c.patch(f"/api/vulnerabilities/{key}", headers=H, json={"status": "Ignored"}); ok("ignore vuln", r.json()["status"] == "Ignored")
P2 = c.get(f"/api/projects/{pid}", headers=H).json()
ok("ignored vuln drops from score", P2["score"] == 100 - 20 and P2["vulnerable"] == 1, P2["score"])
d = c.get("/api/dashboard/summary", headers=H).json()
ok("dashboard", d["stats"]["projects"] == 2 and d["stats"]["critical"] == 1, d["stats"])
print("   trend tail:", d["trend"][-2:], " severity:", d["severity"])

# fixed file
f = c.get(f"/api/projects/{pid}/fixed-file", headers=H).json(); print(f["content"])
ok("fixed file", "requests==2.20.0" in f["content"] and "PyYAML" not in f["content"] or "pyyaml==4.1" in f["content"], f["changes"])
f2 = c.get(f"/api/projects/{pid2}/fixed-file", headers=H).json(); ok("fixed package.json", json.loads(f2["content"])["dependencies"]["lodash"] == "^4.17.21", f2["content"])
ok("history", len(c.get(f"/api/projects/{pid}/history", headers=H).json()) == 2)

# schedule
r = c.put("/api/schedule", headers=H, json={"enabled": True, "frequency": "Every 6 hours", "time": "03:30"}); s = r.json()
ok("schedule saved + next run", s["frequency"] == "Every 6 hours" and s["nextRunAt"], (s["nextRun"], s["nextRunAt"]))
ok("bad cron rejected", c.put("/api/schedule", headers=H, json={"frequency": "Custom cron", "cron": "nonsense"}).status_code == 422)
c.put("/api/schedule", headers=H, json={"frequency": "Daily", "time": "02:00"})
ok("run now", c.post("/api/schedule/run-now", headers=H).status_code == 200)
import time; time.sleep(2.5)
s = c.get("/api/schedule", headers=H).json(); ok("run history recorded", s["history"] and s["history"][0]["status"] == "Success", s["history"][:1])

# reports
for fmt in ("PDF", "HTML", "CSV"):
    r = c.post("/api/reports", headers=H, json={"project": pid, "format": fmt, "days": 30}); ok(f"report {fmt}", r.status_code == 201, r.json()["size"])
    dl = c.get(f"/api/reports/{r.json()['id']}/download", headers=H); ok(f"download {fmt}", dl.status_code == 200 and len(dl.content) > 200)
    if fmt == "PDF": ok("pdf header", dl.content[:4] == b"%PDF")
ok("test alert console", c.post("/api/alert-settings/test", headers=H, json={"channel": "console"}).status_code == 200)
ok("test alert discord fails w/ message", c.post("/api/alert-settings/test", headers=H, json={"channel": "discord"}).status_code == 400)
ok("signup", c.post("/api/auth/signup", json={"name": "Test User", "email": "t@x.com", "password": "password123"}).status_code == 200)
ok("delete project", c.delete(f"/api/projects/{pid2}", headers=H).status_code == 200 and c.get(f"/api/projects/{pid2}", headers=H).status_code == 404)
print("ALL PASSED")
