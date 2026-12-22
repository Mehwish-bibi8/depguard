# DepGuard

**Vulnerable Dependency Alert Bot.** DepGuard watches your projects, checks their libraries against [OSV.dev](https://osv.dev) on a schedule, and alerts you with a severity level when a library has a new known vulnerability.

Ethical Hacking Product Expo, Project #29 (DevSecOps and Supply Chain).
Built by **Mehwish Bibi**, Jinnah University for Women. Instructor: Mr. Farrukh Feroze.

![DepGuard dashboard](docs/dashboard.png)

## Features

- **Reads dependency files:** `requirements.txt`, `package.json` and `package-lock.json` (up to 1 MB), by upload or paste.
- **Checks OSV.dev:** looks up every package and version and merges duplicate advisories into one CVE.
- **Severity and CVSS:** every finding is rated Critical, High, Medium or Low, with a CVSS score and the version to upgrade to.
- **Alerts only on new findings:** after a project's first scan, later scans alert only for vulnerabilities that were never reported for that project before.
- **Four alert channels:** console, email (SMTP), Telegram and Discord, with a minimum-severity setting.
- **Automatic scans:** a global schedule (hourly, every 6 hours, daily, weekly or custom cron) plus a schedule per project, with a next-scan countdown.
- **Dashboard:** totals, severity chart, trend chart, projects at risk, recent alerts and the most vulnerable libraries.
- **Project security score:** 100 minus points for every open issue (Critical 20, High 10, Medium 4, Low 1).
- **Fix workflow:** download a fixed dependency file, and mark findings as Ignored or Fixed.
- **Reports:** PDF, HTML and CSV.
- **Quick scan:** check a file immediately without saving a project.
- **Sign-in:** password hashing with PBKDF2 and signed session tokens.
- **Privacy by design:** only package names and versions are sent to OSV.dev. Your source code never leaves your machine.

## Screenshots

### Dashboard
Risk overview of the whole workspace: totals, severity breakdown, 30-day trend, projects at risk and the most vulnerable libraries.

![Dashboard](docs/dashboard.png)

![Projects at risk and recent alerts](docs/dashboard-risk.png)

### Projects
Every monitored project with its dependency count, vulnerable packages and security score. *Data Science (Fixed)* uses the upgrade versions suggested by DepGuard and scores 100.

![Projects](docs/projects.png)

### Project details
Open a project to see every dependency with its installed version, status, highest severity, number of issues and the version to upgrade to. **Fix all vulnerable** downloads a corrected dependency file.

![Project details](docs/project-detail.png)

### Vulnerability intelligence
All known issues across projects, with CVE or OSV ID, package, severity, CVSS score, publish date and status.

![Vulnerabilities](docs/vulnerabilities.png)

### Alerts
Each alert is logged once per channel, so a finding sent to the console and to email appears as two rows.

![Alerts](docs/alerts.png)

### Scheduler
A global schedule with per-project overrides, the last run and a countdown to the next scan.

![Scheduler](docs/scheduler.png)

### Reports
Audit-ready summary with an overall security score and a recommended fix for every priority package. Export as PDF, HTML or CSV.

![Report](docs/report.png)

### Quick scan and sign-in

![Quick scan](docs/scan.png)

![Sign in](docs/login.png)

## How it works

```
Dependency file -> parse packages -> query OSV.dev -> compare with earlier scans
                                                            |
                      Scheduler repeats  <-  alert (console, email, Telegram, Discord) with severity
```

1. The backend extracts package names and versions from the file.
2. It asks OSV.dev for known vulnerabilities.
3. It compares the answer with every earlier scan of that project.
4. A vulnerability never seen before creates an alert with its CVE ID, package and severity.
5. The scheduler runs the same steps again at the configured time.

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Tailwind CSS 4, Recharts, Lucide icons, Vite |
| Backend | Python, FastAPI, Uvicorn, httpx |
| Scheduler | APScheduler |
| Storage | SQLite |
| Reports | ReportLab |

## Project structure

```
backend/app/    main.py (API) | parsers.py | osv.py | scanner.py | cvss.py | notifier.py
                scheduler.py | reports.py | service.py | db.py | security.py
backend/tests/  unit tests, a fake OSV server and an end-to-end test
frontend/src/   pages/ components/ services/api.js context/
samples/        demo dependency files with intentionally outdated versions
docs/           screenshots used in this README
```

## Getting started (Windows)

Requirements: **Python 3.10 or newer** and **Node.js 18 or newer**.

1. Double-click `setup.bat` (first time only, needs internet).
2. Run `start_backend.bat` and keep the window open.
3. Run `start_frontend.bat` in a second window.
4. Open <http://localhost:5173>.
5. Sign in with `admin@depguard.dev` and the password printed in the backend window on first start, or create your own account.

Manual commands:

```bash
cd backend
python -m venv .venv && .venv\Scripts\activate     # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000

cd frontend
npm install
npm run dev
```

Settings such as the admin password are explained in `.env.example`. If you forget your password, stop the backend and run `python reset_password.py` in the `backend` folder.

## Try it

- **Projects > Add project:** upload `samples/requirements.txt` or `samples/package.json`. They contain intentionally outdated versions, so DepGuard finds real vulnerabilities for a demo.
- Or run `python seed_demo.py` from the `backend` folder to create two demo projects.
- **Scan:** check a file without creating a project.

## Alerts

Open **Alerts > Channel settings**.

- **Console:** on by default, printed in the backend window.
- **Email:** for Gmail use host `smtp.gmail.com`, port `587`, your address as sender, and a Google App Password. Add recipients and press **Send test email**. `python smtp_check.py` tests the login step by step.
- **Telegram:** create a bot with @BotFather, then enter the token and chat ID.
- **Discord:** create a webhook in Server settings > Integrations and paste its URL.

## Scheduler

Choose a global schedule on the **Scheduler** page, or give a project its own. Scheduled scans run while the backend is running. **Run now** scans all projects immediately.

## Tests

```bash
cd backend
pip install pytest
python -m pytest tests/test_units.py tests/test_hardening.py -q
```

The end-to-end test runs against a fake OSV server. Start it with `python -m uvicorn tests.fake_osv:app --port 9000`, then start the API with `OSV_BASE_URL=http://127.0.0.1:9000` and `DEPGUARD_ADMIN_PASSWORD` set, and run `python tests/e2e.py`.

## Good to know

- DepGuard checks **known** vulnerabilities from OSV.dev, so scans need internet access.
- Version ranges such as `flask>=1.0` are scanned at their lowest allowed version. Pinned versions (`==`) give the most exact result.
- All signed-in users share one workspace. Set `DEPGUARD_ALLOW_SIGNUP=false` to stop new sign-ups.
- Data is stored in `backend/data/`, including the SQLite database and saved alert settings. Keep this folder private and out of version control (it is already in `.gitignore`).

## Roadmap

More ecosystems (Java, Go), a CI check that fails a build on Critical findings, and per-user workspaces.

## License

Add a license of your choice (for example MIT) before publishing.
