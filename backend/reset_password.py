"""Set a new password for a DepGuard user (use this if you forgot the password).

Usage (from the backend folder, with the virtual environment active):
    python reset_password.py                 -> asks for the email and new password
    python reset_password.py me@example.com  -> asks only for the new password

Stop the backend first, run this, then start the backend again.
"""
import getpass
import sys

from app import db
from app.security import hash_password

db.init_db()
with db.connect() as conn:
    users = [r["email"] for r in conn.execute("SELECT email FROM users ORDER BY id")]
    print("Accounts in this database:", ", ".join(users) or "none")
    email = (sys.argv[1] if len(sys.argv) > 1 else input("Email to reset: ")).strip().lower()
    if email not in [u.lower() for u in users]:
        sys.exit(f"No account with the email {email}.")
    password = getpass.getpass("New password (at least 8 characters): ")
    if len(password) < 8:
        sys.exit("Password is too short.")
    if password != getpass.getpass("Type it again: "):
        sys.exit("The two passwords do not match.")
    conn.execute("UPDATE users SET password_hash=? WHERE lower(email)=?", (hash_password(password), email))
print("Done. Start the backend and sign in with the new password.")
