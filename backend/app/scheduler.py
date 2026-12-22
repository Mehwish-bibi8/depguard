"""Automatic scans using APScheduler."""
import logging
import time

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from . import db, service
from .util import countdown, stamp

log = logging.getLogger("depguard.scheduler")
scheduler = AsyncIOScheduler()

FREQUENCIES = ["Every hour", "Every 6 hours", "Daily", "Weekly", "Custom cron"]
DEFAULTS = {"enabled": True, "frequency": "Daily", "time": "02:00", "cron": "0 2 * * *"}


def load() -> dict:
    return {**DEFAULTS, **(db.get_setting("schedule", {}) or {})}


def _trigger(frequency: str, hhmm: str, cron: str):
    try:
        hour, minute = (int(x) for x in hhmm.split(":"))
    except Exception:
        hour, minute = 2, 0
    if frequency == "Every hour":
        return CronTrigger(minute=minute)
    if frequency == "Every 6 hours":
        return CronTrigger(hour="*/6", minute=minute)
    if frequency == "Weekly":
        return CronTrigger(day_of_week="mon", hour=hour, minute=minute)
    if frequency == "Custom cron":
        return CronTrigger.from_crontab(cron)
    return CronTrigger(hour=hour, minute=minute)


def validate(cfg: dict) -> None:
    if cfg.get("frequency") not in FREQUENCIES:
        raise ValueError("Unknown frequency.")
    _trigger(cfg["frequency"], cfg.get("time", "02:00"), cfg.get("cron", "0 2 * * *"))


async def run_projects(project_ids: list[str], trigger: str) -> dict:
    started = time.perf_counter()
    failed = 0
    for pid in project_ids:
        try:
            await service.scan_project(pid, trigger=trigger)
        except Exception as exc:
            failed += 1
            log.error("Scheduled scan failed for %s: %s", pid, exc)
    status = "Success" if not failed else ("Failed" if failed == len(project_ids) else "Partial")
    with db.connect() as conn:
        conn.execute(
            "INSERT INTO schedule_runs(started_at,status,duration,projects,trigger) VALUES(?,?,?,?,?)",
            (db.iso(), status, round(time.perf_counter() - started, 1), len(project_ids), trigger),
        )
    return {"status": status, "projects": len(project_ids)}


def _ids_for(frequency: str | None) -> list[str]:
    with db.connect() as conn:
        rows = conn.execute("SELECT id, schedule FROM projects").fetchall()
    if frequency is None:  # global schedule
        return [r["id"] for r in rows if r["schedule"] == "Global"]
    return [r["id"] for r in rows if r["schedule"] == frequency]


async def _job(frequency: str | None):
    ids = _ids_for(frequency)
    if ids:
        await run_projects(ids, "schedule")


def rebuild() -> None:
    """(Re)create scheduler jobs from saved settings and per-project schedules."""
    for job in scheduler.get_jobs():
        job.remove()
    cfg = load()
    if cfg["enabled"]:
        scheduler.add_job(_job, _trigger(cfg["frequency"], cfg["time"], cfg["cron"]),
                          args=[None], id="global", replace_existing=True, coalesce=True, max_instances=1)
        for freq in ("Every hour", "Every 6 hours", "Daily", "Weekly"):
            if _ids_for(freq):
                scheduler.add_job(_job, _trigger(freq, cfg["time"], cfg["cron"]), args=[freq],
                                  id=f"override:{freq}", replace_existing=True, coalesce=True, max_instances=1)


def start() -> None:
    if not scheduler.running:
        scheduler.start()
    rebuild()


def next_run():
    times = [j.next_run_time for j in scheduler.get_jobs() if j.next_run_time]
    return min(times) if times else None


def status() -> dict:
    cfg = load()
    nxt = next_run()
    with db.connect() as conn:
        runs = conn.execute("SELECT * FROM schedule_runs ORDER BY id DESC LIMIT 15").fetchall()
        projects = conn.execute("SELECT id, name, schedule FROM projects ORDER BY name").fetchall()
    last = runs[0] if runs else None
    return {
        **cfg,
        "nextRun": countdown(nxt) if cfg["enabled"] else "Paused",
        "nextRunAt": nxt.astimezone().strftime("%b %d, %H:%M") if nxt and cfg["enabled"] else None,
        "lastRun": stamp(last["started_at"]) if last else "Never",
        "lastRunSummary": (f"{last['projects']} project(s) scanned · {last['status']}" if last else "No scheduled runs yet"),
        "history": [{
            "time": stamp(r["started_at"]), "status": r["status"],
            "duration": f"{r['duration']:.0f}s" if r["duration"] >= 10 else f"{r['duration']:.1f}s",
            "projects": r["projects"], "trigger": r["trigger"],
        } for r in runs],
        "projects": [{"id": p["id"], "name": p["name"], "schedule": p["schedule"]} for p in projects],
        "frequencies": FREQUENCIES,
    }
