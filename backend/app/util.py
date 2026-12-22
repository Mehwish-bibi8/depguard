from datetime import datetime, timezone

from . import db


def relative(ts: str | None) -> str:
    if not ts:
        return "Not scanned"
    delta = db.utcnow() - db.parse_iso(ts)
    s = int(delta.total_seconds())
    if s < 60:
        return "Just now"
    if s < 3600:
        return f"{s // 60} min ago"
    if s < 86400:
        h = s // 3600
        return f"{h} hour{'s' if h != 1 else ''} ago"
    if s < 172800:
        return "Yesterday"
    if s < 86400 * 30:
        return f"{s // 86400} days ago"
    return db.parse_iso(ts).strftime("%b %d, %Y")


def countdown(target: datetime | None) -> str:
    if not target:
        return "Not scheduled"
    s = int((target - db.utcnow()).total_seconds())
    if s <= 0:
        return "Any moment"
    h, rem = divmod(s, 3600)
    m = rem // 60
    if h >= 24:
        return f"{h // 24}d {h % 24}h"
    return f"{h}h {m}m" if h else f"{m}m"


def stamp(ts: str) -> str:
    dt = db.parse_iso(ts).astimezone()
    today = datetime.now(timezone.utc).astimezone().date()
    if dt.date() == today:
        return f"Today, {dt:%H:%M}"
    if (today - dt.date()).days == 1:
        return f"Yesterday, {dt:%H:%M}"
    return f"{dt:%b %d, %H:%M}"


def score_for(counts_by_severity: dict[str, int]) -> int:
    """Security score 0-100. Each open issue removes points by severity."""
    penalty = (
        counts_by_severity.get("Critical", 0) * 20
        + counts_by_severity.get("High", 0) * 10
        + counts_by_severity.get("Medium", 0) * 4
        + counts_by_severity.get("Low", 0) * 1
    )
    return max(0, 100 - penalty)
