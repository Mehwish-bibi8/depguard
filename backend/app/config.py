"""Central configuration for the DepGuard backend."""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("DEPGUARD_DATA_DIR", BASE_DIR / "data"))
REPORTS_DIR = DATA_DIR / "reports"
DB_PATH = DATA_DIR / "depguard.db"

DATA_DIR.mkdir(parents=True, exist_ok=True)
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

OSV_BASE_URL = os.getenv("OSV_BASE_URL", "https://api.osv.dev")
OSV_CACHE_HOURS = int(os.getenv("OSV_CACHE_HOURS", "24"))
OSV_TIMEOUT_SECONDS = float(os.getenv("OSV_TIMEOUT_SECONDS", "20"))

# Comma separated list of origins allowed to call the API from a browser.
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "DEPGUARD_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:3000",
    ).split(",")
    if o.strip()
]

TOKEN_TTL_HOURS = int(os.getenv("DEPGUARD_TOKEN_TTL_HOURS", "24"))

# Set DEPGUARD_ALLOW_SIGNUP=false to stop new accounts being created from the login page.
ALLOW_SIGNUP = os.getenv("DEPGUARD_ALLOW_SIGNUP", "true").strip().lower() != "false"

# Admin account created on first start (change the password after first login).
SEED_EMAIL = os.getenv("DEPGUARD_ADMIN_EMAIL", "admin@depguard.dev")
# If DEPGUARD_ADMIN_PASSWORD is not set, a random password is generated on first start
# and printed once in the backend window.
SEED_PASSWORD = os.getenv("DEPGUARD_ADMIN_PASSWORD")
SEED_NAME = os.getenv("DEPGUARD_ADMIN_NAME", "Mehwish Bibi")


def _load_secret() -> str:
    env = os.getenv("DEPGUARD_SECRET")
    if env:
        return env
    path = DATA_DIR / "secret.key"
    if path.exists():
        return path.read_text().strip()
    value = secrets.token_hex(32)
    path.write_text(value)
    return value


SECRET_KEY = _load_secret()
