"""DepGuard API - Vulnerable Dependency Alert Bot."""
import asyncio
import logging
import secrets
import time
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from . import db, notifier, reports, scheduler, service
from .config import ALLOW_SIGNUP, CORS_ORIGINS, SEED_EMAIL, SEED_NAME, SEED_PASSWORD
from .osv import OSVError
from .parsers import ParseError
from .scanner import scan_content
from .security import create_token, current_user, hash_password, public_user, verify_password

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
MAX_UPLOAD = 1_000_000  # 1 MB is far more than any dependency file
_background_tasks: set[asyncio.Task] = set()  # keeps run-now tasks alive until they finish


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    with db.connect() as conn:
        if not conn.execute("SELECT 1 FROM users LIMIT 1").fetchone():
            password = SEED_PASSWORD or secrets.token_urlsafe(9)
            conn.execute(
                "INSERT INTO users(name,email,password_hash,role,created_at) VALUES(?,?,?,?,?)",
                (SEED_NAME, SEED_EMAIL, hash_password(password), "Security Admin", db.iso()),
            )
            if SEED_PASSWORD:
                print(f"\n>>> First start: created login {SEED_EMAIL} (password from DEPGUARD_ADMIN_PASSWORD)\n", flush=True)
            else:
                print(f"\n>>> First start: created login {SEED_EMAIL}\n>>> Generated password (shown once): {password}\n", flush=True)
    scheduler.start()
    yield
    scheduler.scheduler.shutdown(wait=False)


app = FastAPI(title="DepGuard API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(ParseError)
async def parse_error_handler(_: Request, exc: ParseError):
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.exception_handler(OSVError)
async def osv_error_handler(_: Request, exc: OSVError):
    return JSONResponse(status_code=502, content={"detail": str(exc)})


# ---------------- auth ----------------
_failures: dict[str, list[float]] = {}


class LoginBody(BaseModel):
    email: str
    password: str


class SignupBody(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=8, max_length=128)


@app.get("/api/health")
def health():
    return {"status": "ok", "time": db.iso()}


@app.post("/api/auth/login")
def login(body: LoginBody):
    email = body.email.strip().lower()
    recent = [t for t in _failures.get(email, []) if time.time() - t < 300]
    if len(recent) >= 8:
        raise HTTPException(429, "Too many failed attempts. Try again in a few minutes.")
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not row or not verify_password(body.password, row["password_hash"]):
        _failures[email] = recent + [time.time()]
        raise HTTPException(401, "Incorrect email or password.")
    _failures.pop(email, None)
    return {"token": create_token(row["id"]), "user": public_user(dict(row))}


@app.post("/api/auth/signup")
def signup(body: SignupBody):
    if not ALLOW_SIGNUP:
        raise HTTPException(403, "Sign-up is disabled on this server.")
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(422, "Enter a valid email address.")
    with db.connect() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
            raise HTTPException(409, "An account with this email already exists.")
        cur = conn.execute(
            "INSERT INTO users(name,email,password_hash,role,created_at) VALUES(?,?,?,?,?)",
            (body.name.strip(), email, hash_password(body.password), "Security Analyst", db.iso()),
        )
        row = conn.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
    return {"token": create_token(row["id"]), "user": public_user(dict(row))}


@app.get("/api/auth/me")
def me(user: dict = Depends(current_user)):
    return public_user(user)


# ---------------- helpers ----------------
async def read_dependency_input(file: UploadFile | None, content: str | None) -> tuple[str, str | None]:
    if file is not None and file.filename:
        raw = await file.read(MAX_UPLOAD + 1)
        if len(raw) > MAX_UPLOAD:
            raise HTTPException(413, "File is too large (limit 1 MB).")
        return raw.decode("utf-8", errors="replace"), file.filename
    if content and content.strip():
        if len(content.encode("utf-8", errors="ignore")) > MAX_UPLOAD:
            raise HTTPException(413, "Pasted content is too large (limit 1 MB).")
        return content, None
    raise HTTPException(422, "Upload a dependency file or paste its contents.")


# ---------------- dashboard ----------------
@app.get("/api/dashboard/summary")
def dashboard_summary(_: dict = Depends(current_user)):
    nxt = scheduler.status()["nextRun"] if scheduler.load()["enabled"] else "Paused"
    return service.dashboard(nxt)


# ---------------- projects ----------------
@app.get("/api/projects")
def projects(_: dict = Depends(current_user)):
    return service.list_projects()


@app.post("/api/projects", status_code=201)
async def create_project(
    name: str = Form(...), ecosystem: str = Form("Python"), schedule: str = Form("Global"),
    content: str | None = Form(None), file: UploadFile | None = File(None),
    _: dict = Depends(current_user),
):
    if not name.strip():
        raise HTTPException(422, "Project name is required.")
    text, filename = await read_dependency_input(file, content)
    created = service.create_project(name, ecosystem, text, filename, schedule)
    try:
        await service.scan_project(created["id"], trigger="initial")
    except OSVError:
        pass  # project is saved; the user can press Rescan once the network is back
    scheduler.rebuild()
    return service.get_project(created["id"])


@app.get("/api/projects/{project_id}")
def project(project_id: str, _: dict = Depends(current_user)):
    p = service.get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found.")
    return p


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str, _: dict = Depends(current_user)):
    if not service.delete_project(project_id):
        raise HTTPException(404, "Project not found.")
    scheduler.rebuild()
    return {"ok": True}


@app.post("/api/projects/{project_id}/scan")
async def scan_project(project_id: str, _: dict = Depends(current_user)):
    try:
        result = await service.scan_project(project_id, trigger="manual")
    except KeyError:
        raise HTTPException(404, "Project not found.")
    return {**result, "project": service.get_project(project_id)}


class ProjectPatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    schedule: str | None = None


@app.patch("/api/projects/{project_id}")
def update_project(project_id: str, body: ProjectPatch, _: dict = Depends(current_user)):
    if body.schedule is not None and body.schedule not in service.SCHEDULE_CHOICES:
        raise HTTPException(422, "Unknown schedule.")
    if body.name is not None and not body.name.strip():
        raise HTTPException(422, "Project name cannot be empty.")
    with db.connect() as conn:
        row = conn.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Project not found.")
        if body.name is not None:
            conn.execute("UPDATE projects SET name=? WHERE id=?", (body.name.strip(), project_id))
        if body.schedule is not None:
            conn.execute("UPDATE projects SET schedule=? WHERE id=?", (body.schedule, project_id))
    scheduler.rebuild()
    return service.get_project(project_id)


@app.get("/api/projects/{project_id}/history")
def project_history(project_id: str, _: dict = Depends(current_user)):
    return service.project_history(project_id)


@app.get("/api/projects/{project_id}/fixed-file")
def fixed_file(project_id: str, _: dict = Depends(current_user)):
    result = service.fixed_file(project_id)
    if not result:
        raise HTTPException(404, "Project not found.")
    return result


@app.post("/api/scan")
async def quick_scan(
    ecosystem: str = Form("Python"), content: str | None = Form(None),
    file: UploadFile | None = File(None), _: dict = Depends(current_user),
):
    text, filename = await read_dependency_input(file, content)
    return await scan_content(text, ecosystem, filename)


# ---------------- vulnerabilities ----------------
@app.get("/api/vulnerabilities")
def vulnerabilities(severity: str | None = None, project: str | None = None,
                    status: str | None = None, _: dict = Depends(current_user)):
    rows = service.all_vulnerabilities()
    if severity:
        rows = [v for v in rows if v["severity"] == severity]
    if project:
        rows = [v for v in rows if v["projectId"] == project or v["project"] == project]
    if status:
        rows = [v for v in rows if v["status"] == status]
    return rows


@app.get("/api/vulnerabilities/{key:path}")
def vulnerability(key: str, _: dict = Depends(current_user)):
    v = service.find_vulnerability(key)
    if not v:
        raise HTTPException(404, "Vulnerability not found.")
    return v


class StatusBody(BaseModel):
    status: str


@app.patch("/api/vulnerabilities/{key:path}")
def update_vulnerability(key: str, body: StatusBody, _: dict = Depends(current_user)):
    if body.status not in ("Open", "Ignored", "Fixed"):
        raise HTTPException(422, "Status must be Open, Ignored or Fixed.")
    v = service.set_vulnerability_status(key, body.status)
    if not v:
        raise HTTPException(404, "Vulnerability not found.")
    return v


# ---------------- alerts ----------------
@app.get("/api/alerts")
def alerts(_: dict = Depends(current_user)):
    return service.alerts_list()


@app.post("/api/alerts/mark-read")
def mark_read(_: dict = Depends(current_user)):
    with db.connect() as conn:
        conn.execute("UPDATE alerts SET is_read=1")
    return {"ok": True}


@app.get("/api/alert-settings")
def get_alert_settings(_: dict = Depends(current_user)):
    return notifier.public_settings()


@app.put("/api/alert-settings")
def put_alert_settings(body: dict, _: dict = Depends(current_user)):
    try:
        return notifier.save_settings(body)
    except ValueError as exc:
        raise HTTPException(422, str(exc))


class TestBody(BaseModel):
    channel: str


@app.post("/api/alert-settings/test")
async def test_alert(body: TestBody, _: dict = Depends(current_user)):
    channel = body.channel.capitalize()
    ok, detail = await notifier.send(
        channel, "DepGuard test alert",
        "This is a test message from DepGuard. If you can read it, this channel works.",
    )
    if not ok:
        raise HTTPException(400, detail)
    return {"ok": True, "detail": detail}


# ---------------- scheduler ----------------
@app.get("/api/schedule")
def get_schedule(_: dict = Depends(current_user)):
    return scheduler.status()


@app.put("/api/schedule")
def put_schedule(body: dict, _: dict = Depends(current_user)):
    cfg = {**scheduler.load(), **{k: body[k] for k in ("enabled", "frequency", "time", "cron") if k in body}}
    try:
        scheduler.validate(cfg)
    except Exception as exc:
        raise HTTPException(422, f"Invalid schedule: {exc}")
    db.set_setting("schedule", cfg)
    for pid, value in (body.get("overrides") or {}).items():
        if value in service.SCHEDULE_CHOICES:
            with db.connect() as conn:
                conn.execute("UPDATE projects SET schedule=? WHERE id=?", (value, pid))
    scheduler.rebuild()
    return scheduler.status()


@app.post("/api/schedule/run-now")
async def run_now(_: dict = Depends(current_user)):
    ids = [p["id"] for p in service.list_projects()]
    if not ids:
        raise HTTPException(400, "Add a project first.")
    task = asyncio.create_task(scheduler.run_projects(ids, "manual"))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return {"ok": True, "projects": len(ids)}


# ---------------- reports ----------------
class ReportBody(BaseModel):
    project: str | None = "all"
    format: str = "PDF"
    days: int = 30


@app.get("/api/reports")
def list_reports(_: dict = Depends(current_user)):
    return reports.list_reports()


@app.post("/api/reports", status_code=201)
def generate_report(body: ReportBody, _: dict = Depends(current_user)):
    try:
        return reports.generate(body.project, body.format, body.days)
    except KeyError:
        raise HTTPException(404, "Project not found.")
    except ValueError as exc:
        raise HTTPException(422, str(exc))


@app.get("/api/reports/{report_id}/download")
def download_report(report_id: int, _: dict = Depends(current_user)):
    found = reports.file_for(report_id)
    if not found:
        raise HTTPException(404, "Report file not found.")
    path, name = found
    return FileResponse(path, filename=name)
