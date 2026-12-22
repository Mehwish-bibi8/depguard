"""Step-by-step Gmail login check. Shows EXACTLY where email sending fails.

Run:  python smtp_check.py
(The App Password is typed hidden, it is never saved or printed.)
"""
import getpass
import smtplib
import socket
import ssl

HOST = "smtp.gmail.com"

print("=== DepGuard Gmail check ===")
sender = input("Sender Gmail address: ").strip()
password = getpass.getpass("16-letter App Password (typing stays hidden, press Enter): ").replace(" ", "")
print(f"\nPassword length: {len(password)} (a Google App Password must be exactly 16 letters)")
if len(password) != 16 or not password.isalpha():
    print("WARNING: this does not look like an App Password. Copy it again from Google.")

context = ssl.create_default_context()
logged_in = False
for port in (587, 465):
    step = "connecting"
    print(f"\n--- Trying port {port} ---")
    server = None
    try:
        if port == 465:
            server = smtplib.SMTP_SSL(HOST, port, timeout=20, context=context)
            print("1. Connected securely .......... OK")
        else:
            server = smtplib.SMTP(HOST, port, timeout=20)
            print("1. Connected to Gmail .......... OK")
            step = "starting secure mode (TLS)"
            server.ehlo()
            server.starttls(context=context)
            server.ehlo()
            print("2. Secure mode (TLS) ........... OK")
        step = "logging in"
        server.login(sender, password)
        print("3. Login ....................... OK  <-- Gmail ACCEPTED the password")
        logged_in = True
        break
    except smtplib.SMTPAuthenticationError as exc:
        print(f"3. Login ....................... REJECTED (code {exc.smtp_code})")
        print("   Gmail says the sender + App Password do not match.")
        break
    except smtplib.SMTPServerDisconnected:
        print(f"Failed while {step}: Gmail closed the connection.")
        if step == "logging in":
            print("   Gmail does this when it does not accept the password.")
    except (socket.timeout, TimeoutError):
        print(f"Failed while {step}: timed out. Your network is probably blocking port {port}.")
    except Exception as exc:
        print(f"Failed while {step}: {type(exc).__name__}: {exc}")
    finally:
        if server is not None:
            try:
                server.quit()
            except Exception:
                pass

print("\n=== RESULT ===")
if logged_in:
    print("SUCCESS. Gmail accepts this sender and password. In DepGuard use exactly these values.")
else:
    print("FAILED. Read the lines above to see the step that failed, and send them to your helper.")