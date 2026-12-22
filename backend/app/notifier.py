"""Sends vulnerability alerts through Console, Email, Telegram and Discord."""
import asyncio
import logging
import re
import smtplib
import ssl
from email.message import EmailMessage

import httpx

from . import db

log = logging.getLogger("depguard.alerts")

DEFAULT_SETTINGS = {
    "email": False,
    "telegram": False,
    "discord": False,
    "console": True,
    "threshold": "High",
    "smtpHost": "",
    "port": "587",
    "smtpUser": "",
    "smtpPassword": "",
    "sender": "",
    "recipients": [],
    "telegramToken": "",
    "telegramChatId": "",
    "discordWebhook": "",
}
SECRET_FIELDS = ("smtpPassword", "telegramToken", "discordWebhook")
CHANNELS = ("Email", "Telegram", "Discord", "Console")


def load_settings() -> dict:
    return {**DEFAULT_SETTINGS, **(db.get_setting("alert_settings", {}) or {})}


def public_settings(settings: dict | None = None) -> dict:
    s = dict(settings or load_settings())
    for key in SECRET_FIELDS:
        s[f"{key}Set"] = bool(s.get(key))
        s[key] = ""
    return s


_DISCORD_WEBHOOK = re.compile(r"^https://(?:(?:canary|ptb)\.)?discord(?:app)?\.com/api/webhooks/[\w/-]+$")
_HOSTNAME = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$")
_BOOL_FIELDS = ("email", "telegram", "discord", "console")


def _validate(key: str, value):
    """Reject values that cannot work or could point the server at unexpected places."""
    if key in _BOOL_FIELDS:
        return bool(value)
    if key == "threshold":
        if value not in SEVERITY_ORDER:
            raise ValueError("Threshold must be Low, Medium, High or Critical.")
    elif key == "port":
        if not str(value).isdigit() or not 1 <= int(value) <= 65535:
            raise ValueError("SMTP port must be a number between 1 and 65535.")
        return str(int(value))
    elif key == "smtpHost":
        if value and not _HOSTNAME.match(str(value).strip()):
            raise ValueError("SMTP host must be a host name such as smtp.gmail.com.")
        return str(value).strip()
    elif key == "discordWebhook":
        if value and not _DISCORD_WEBHOOK.match(str(value).strip()):
            raise ValueError("That does not look like a Discord webhook URL (https://discord.com/api/webhooks/...).")
        return str(value).strip()
    elif key == "recipients":
        if not isinstance(value, list):
            raise ValueError("Recipients must be a list of email addresses.")
        return [r.strip() for r in value if isinstance(r, str) and r.strip()]
    return value


def save_settings(incoming: dict) -> dict:
    current = load_settings()
    merged = dict(current)
    for key in DEFAULT_SETTINGS:
        if key not in incoming:
            continue
        value = incoming[key]
        if key in SECRET_FIELDS and not value:
            continue  # blank means "keep the stored secret"
        merged[key] = _validate(key, value)
    db.set_setting("alert_settings", merged)
    return public_settings(merged)


def _send_email(s: dict, subject: str, body: str) -> None:
    if not (s["smtpHost"] and s["sender"] and s["recipients"]):
        raise RuntimeError("Email is not configured (SMTP host, sender and recipients are required).")
    password = s["smtpPassword"] or ""
    if s["smtpHost"].lower().endswith(("gmail.com", "googlemail.com")):
        password = password.replace(" ", "")  # Google shows app passwords with spaces
        if not password:
            raise RuntimeError("App password is missing. Paste your 16-letter Google App Password.")
    msg = EmailMessage()
    msg["Subject"], msg["From"], msg["To"] = subject, s["sender"], ", ".join(s["recipients"])
    msg.set_content(body)
    port = int(s["port"] or 587)
    server = None
    try:
        if port == 465:
            server = smtplib.SMTP_SSL(s["smtpHost"], port, timeout=20, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(s["smtpHost"], port, timeout=20)
            server.ehlo()
            if port != 25:
                server.starttls(context=ssl.create_default_context())
                server.ehlo()
        username = s["smtpUser"] or s["sender"]  # most providers use the address as login
        if username and password:
            server.login(username, password)
        server.send_message(msg)
    finally:
        # Closing must never hide the real error (e.g. a rejected password).
        if server is not None:
            try:
                server.quit()
            except Exception:
                try:
                    server.close()
                except Exception:
                    pass


def explain_email_error(exc: Exception) -> str:
    """Turn technical SMTP errors into messages a person can act on."""
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return ("Gmail rejected the login. Use the 16-letter Google App Password (not your normal password), "
                "and make sure Sender is the same Gmail account that created it.")
    if isinstance(exc, (TimeoutError, OSError)) and not isinstance(exc, smtplib.SMTPException):
        return ("Cannot reach the mail server (timeout). Your network may block port 587. "
                "Try a mobile hotspot, or port 465.")
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "The recipient address was refused by the mail server. Check the spelling."
    if isinstance(exc, smtplib.SMTPServerDisconnected):
        return "The mail server closed the connection. Check the password and try again."
    return str(exc)[:200]


async def send(channel: str, subject: str, body: str, settings: dict | None = None) -> tuple[bool, str]:
    s = settings or load_settings()
    try:
        if channel == "Console":
            log.warning("ALERT | %s | %s", subject, body.replace("\n", " | "))
            print(f"\n[DepGuard ALERT] {subject}\n{body}\n", flush=True)
        elif channel == "Email":
            await asyncio.to_thread(_send_email, s, subject, body)
        elif channel == "Telegram":
            if not (s["telegramToken"] and s["telegramChatId"]):
                raise RuntimeError("Telegram bot token and chat ID are required.")
            async with httpx.AsyncClient(timeout=15) as c:
                r = await c.post(
                    f"https://api.telegram.org/bot{s['telegramToken']}/sendMessage",
                    json={"chat_id": s["telegramChatId"], "text": f"{subject}\n\n{body}"[:4000]},
                )
                if r.status_code != 200:
                    raise RuntimeError(f"Telegram rejected the message (HTTP {r.status_code}).")
        elif channel == "Discord":
            if not s["discordWebhook"]:
                raise RuntimeError("Discord webhook URL is required.")
            async with httpx.AsyncClient(timeout=15) as c:
                r = await c.post(s["discordWebhook"], json={"content": f"**{subject}**\n{body}"[:1900]})
                if r.status_code not in (200, 204):
                    raise RuntimeError(f"Discord rejected the message (HTTP {r.status_code}).")
        else:
            raise RuntimeError(f"Unknown channel '{channel}'.")
        return True, "Delivered"
    except Exception as exc:  # report the reason to the UI instead of crashing a scan
        return False, explain_email_error(exc) if channel == "Email" else str(exc)[:200]


def enabled_channels(s: dict) -> list[str]:
    return [c for c in CHANNELS if s.get(c.lower())]


SEVERITY_ORDER = ["Low", "Medium", "High", "Critical"]


def meets_threshold(severity: str, threshold: str) -> bool:
    if severity not in SEVERITY_ORDER:
        return False
    return SEVERITY_ORDER.index(severity) >= SEVERITY_ORDER.index(threshold if threshold in SEVERITY_ORDER else "High")


async def dispatch_new_findings(project_name: str, new_vulns: list[dict]) -> int:
    """Send one digest per channel for a project and log one alert row per package."""
    s = load_settings()
    relevant = [v for v in new_vulns if meets_threshold(v["severity"], s["threshold"]) and v.get("status", "Open") == "Open"]
    channels = enabled_channels(s)
    if not relevant or not channels:
        return 0
    relevant.sort(key=lambda v: SEVERITY_ORDER.index(v["severity"]), reverse=True)
    lines = [
        f"- [{v['severity'].upper()}] {v['package']} {v['version']}: {v['id']}"
        + (f" (fix: upgrade to {v['fixedVersion']})" if v.get("fixedVersion") else "")
        for v in relevant[:15]
    ]
    if len(relevant) > 15:
        lines.append(f"...and {len(relevant) - 15} more")
    subject = f"DepGuard: {len(relevant)} new vulnerabilit{'y' if len(relevant) == 1 else 'ies'} in {project_name}"
    body = f"Project: {project_name}\n" + "\n".join(lines)

    by_pkg: dict[str, dict] = {}
    for v in relevant:
        cur = by_pkg.get(v["package"])
        if not cur or SEVERITY_ORDER.index(v["severity"]) > SEVERITY_ORDER.index(cur["severity"]):
            by_pkg[v["package"]] = v
    for channel in channels:
        ok, detail = await send(channel, subject, body, s)
        with db.connect() as conn:
            for v in by_pkg.values():
                conn.execute(
                    "INSERT INTO alerts(created_at,project,package,vuln_id,severity,channel,status,detail,is_read) "
                    "VALUES(?,?,?,?,?,?,?,?,0)",
                    (db.iso(), project_name, v["package"], v["id"], v["severity"], channel,
                     "Sent" if ok else "Failed", detail),
                )
    return len(relevant)