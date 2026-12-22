// All communication with the DepGuard backend lives in this one file.
// The backend speaks its own JSON; the small "adapt*" functions below reshape
// it into what the pages expect, so pages stay simple.
const DEFAULT_URL = "http://localhost:8000"
export const getBaseUrl = () =>
  (localStorage.getItem("depguard-api-url") || DEFAULT_URL).replace(/\/$/, "")
export const BASE_URL = DEFAULT_URL

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

const getToken = () => localStorage.getItem("depguard-token")

async function request(path, options = {}) {
  const headers = { ...options.headers }
  const isForm = options.body instanceof FormData
  if (options.body !== undefined && !isForm)
    headers["Content-Type"] = "application/json"
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`
  let response
  try {
    response = await fetch(`${getBaseUrl()}${path}`, { ...options, headers })
  } catch {
    throw new ApiError(
      `Cannot reach the DepGuard server at ${getBaseUrl()}. Is the backend running?`,
      0,
    )
  }
  if (response.status === 401 && !path.startsWith("/api/auth/")) {
    localStorage.removeItem("depguard-token")
    localStorage.removeItem("depguard-user")
    window.location.assign("/login")
    throw new ApiError("Session expired. Please sign in again.", 401)
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      if (typeof body.detail === "string") message = body.detail
      else if (Array.isArray(body.detail))
        message = body.detail.map((d) => d.msg).join(", ")
    } catch {
      /* keep default */
    }
    throw new ApiError(message, response.status)
  }
  return response.json()
}
const send = (method, body) => ({ method, body: JSON.stringify(body) })

export const severityColors = {
  Critical: "#EF4444",
  High: "#F97316",
  Medium: "#EAB308",
  Low: "#3B82F6",
  Safe: "#22C55E",
}

// ---------- adapters (backend -> UI shape) ----------
const adaptVuln = (v) => ({
  id: v.id,
  key: v.key,
  severity: v.severity,
  cvss: v.cvss,
  cvssEstimated: v.cvssEstimated,
  summary: v.summary,
  fixed: v.fixedVersion,
  published: v.published,
  status: v.status,
  affected: v.affected,
  references: v.references,
  package: v.package,
  version: v.version,
  project: v.project,
  projectId: v.projectId,
})
const adaptDependency = (p, index) => ({
  id: `${p.name}@${p.version}-${index}`,
  package: p.name,
  version: p.version,
  ecosystem: p.ecosystem,
  status: p.status,
  severity: p.severity,
  fixed: p.fixedVersion,
  note: p.note,
  vulnerabilities: p.cves.map(adaptVuln),
})
const adaptAlert = (a) => ({
  id: a.id,
  time: a.time,
  project: a.project,
  package: a.package,
  severity: a.severity,
  channel: a.channel,
  delivery: a.status,
  read: a.read,
  title: `${a.severity} vulnerability detected`,
  detail:
    `${a.vulnId || "Advisory"} found in ${a.package}` +
    (a.status === "Failed" && a.detail ? ` · delivery failed: ${a.detail}` : ""),
})
const adaptScanResult = (r) => ({
  ...r,
  dependencies: r.packages.map(adaptDependency),
})
const MASK = "••••••••••••"
const adaptAlertSettings = (s) => ({
  threshold: s.threshold,
  console: s.console,
  email: {
    enabled: s.email,
    host: s.smtpHost,
    port: s.port,
    sender: s.sender,
    password: s.smtpPasswordSet ? MASK : "",
    recipients: s.recipients,
  },
  telegram: {
    enabled: s.telegram,
    token: s.telegramTokenSet ? MASK : "",
    chatId: s.telegramChatId,
  },
  discord: { enabled: s.discord, webhook: s.discordWebhookSet ? MASK : "" },
})
const secret = (v) => (!v || /^•+$/.test(v) ? "" : v) // masked value = keep stored secret

// ---------- auth ----------
export const loginUser = (credentials) =>
  request("/api/auth/login", send("POST", credentials))
export const signupUser = (values) =>
  request("/api/auth/signup", send("POST", values))

// ---------- dashboard ----------
export const getDashboard = async () => {
  const d = await request("/api/dashboard/summary")
  return {
    stats: d.stats,
    severityData: d.severity.map((s) => ({ ...s, color: severityColors[s.name] })),
    trendData: d.trend.map((t) => ({ day: t.day, found: t.issues, resolved: t.fixed })),
    libraryData: d.top,
    projects: d.projectsAtRisk,
    alerts: d.recentAlerts.map(adaptAlert),
  }
}

// ---------- projects ----------
const SCHEDULE_MAP = {
  "Global schedule": "Global",
  "Every hour": "Every hour",
  "Every 6 hours": "Every 6 hours",
  "Manual only": "Disabled",
}
const toBackendSchedule = (label = "") =>
  SCHEDULE_MAP[label] ||
  (label.startsWith("Daily") ? "Daily" : label.startsWith("Weekly") ? "Weekly" : label || "Global")

export const getProjects = () => request("/api/projects")
export const createProject = (values) => {
  const form = new FormData()
  form.append("name", values.name)
  form.append("ecosystem", values.ecosystem || "Python")
  form.append("schedule", toBackendSchedule(values.schedule))
  if (values.file) form.append("file", values.file)
  else form.append("content", values.content || "")
  return request("/api/projects", { method: "POST", body: form })
}
export const getProject = async (id) => {
  const [p, history, fixed] = await Promise.all([
    request(`/api/projects/${id}`),
    request(`/api/projects/${id}/history`),
    request(`/api/projects/${id}/fixed-file`),
  ])
  return {
    ...p,
    dependencies: p.packages.map(adaptDependency),
    history: history.map((h, i) => ({
      id: i,
      date: h.date,
      issues: h.issues,
      change: h.difference,
      duration: h.duration,
      status: "Completed",
    })),
    fixedManifest: fixed,
  }
}
export const deleteProject = (id) =>
  request(`/api/projects/${id}`, { method: "DELETE" })
export const scanProject = async (id) => {
  const r = await request(`/api/projects/${id}/scan`, { method: "POST" })
  return { ...adaptScanResult(r), project: r.project }
}
export const runScan = scanProject
export const updateProject = (id, { name, schedule }) =>
  request(`/api/projects/${id}`, send("PATCH", { name, schedule: toBackendSchedule(schedule) }))
export const runOneOffScan = async (values) => {
  const form = new FormData()
  form.append("ecosystem", values.ecosystem || "Python")
  if (values.file) form.append("file", values.file)
  else form.append("content", values.content || "")
  return adaptScanResult(await request("/api/scan", { method: "POST", body: form }))
}

// ---------- vulnerabilities ----------
export const getVulnerabilities = async () =>
  (await request("/api/vulnerabilities")).map(adaptVuln)
export const updateVulnerability = (key, status) =>
  request(`/api/vulnerabilities/${encodeURIComponent(key)}`, send("PATCH", { status }))

// ---------- alerts ----------
export const getAlerts = async () => (await request("/api/alerts")).map(adaptAlert)
export const markAlertsRead = () => request("/api/alerts/mark-read", { method: "POST" })
export const getAlertSettings = async () =>
  adaptAlertSettings(await request("/api/alert-settings"))
export const saveAlertSettings = async (s) =>
  adaptAlertSettings(
    await request(
      "/api/alert-settings",
      send("PUT", {
        threshold: s.threshold,
        console: s.console,
        email: s.email.enabled,
        smtpHost: s.email.host,
        port: String(s.email.port || ""),
        sender: s.email.sender,
        smtpPassword: secret(s.email.password),
        recipients: s.email.recipients,
        telegram: s.telegram.enabled,
        telegramToken: secret(s.telegram.token),
        telegramChatId: s.telegram.chatId,
        discord: s.discord.enabled,
        discordWebhook: secret(s.discord.webhook),
      }),
    ),
  )
export const testAlertChannel = (channel) =>
  request("/api/alert-settings/test", send("POST", { channel: channel.toLowerCase() }))

// ---------- scheduler ----------
const toUiFrequency = (v) => (v === "Global" ? "Inherit global" : v)
const toApiFrequency = (v) => (v === "Inherit global" ? "Global" : v)
const adaptSchedule = (s) => ({
  enabled: s.enabled,
  frequency: s.frequency,
  time: s.time,
  cron: s.cron,
  lastRun: s.lastRun,
  lastRunSummary: s.lastRunSummary,
  nextRun: s.nextRunAt || (s.enabled ? "Not scheduled" : "Paused"),
  countdown: s.nextRun,
  overrides: s.projects.map((p) => ({
    projectId: p.id,
    project: p.name,
    enabled: p.schedule !== "Disabled",
    frequency: toUiFrequency(p.schedule === "Disabled" ? "Global" : p.schedule),
  })),
  history: s.history.map((h, i) => ({
    id: i,
    time: h.time,
    status: h.status === "Success" ? "Completed" : h.status,
    duration: h.duration,
    projects: h.projects,
    trigger: h.trigger,
  })),
})
export const getSchedule = async () => adaptSchedule(await request("/api/schedule"))
export const saveSchedule = async (c) =>
  adaptSchedule(
    await request(
      "/api/schedule",
      send("PUT", {
        enabled: c.enabled,
        frequency: c.frequency,
        time: c.time,
        cron: c.cron,
        overrides: Object.fromEntries(
          c.overrides.map((o) => [
            o.projectId,
            o.enabled ? toApiFrequency(o.frequency) : "Disabled",
          ]),
        ),
      }),
    ),
  )
export const runScheduleNow = () => request("/api/schedule/run-now", { method: "POST" })

// ---------- reports ----------
const RANGE_DAYS = { "Last 7 days": 7, "Last 30 days": 30, "Last 90 days": 90, "This year": 365 }
const adaptReport = (r) => ({
  id: r.id,
  name: r.name,
  format: r.format,
  created: r.date,
  size: r.size,
  range: `Generated ${r.date}`,
})
export const getReports = async () => (await request("/api/reports")).map(adaptReport)
export const generateReport = async ({ project, range, format }) => {
  let projectId = "all"
  if (project && project !== "All projects") {
    const match = (await getProjects()).find((p) => p.name === project)
    if (match) projectId = match.id
  }
  return adaptReport(
    await request(
      "/api/reports",
      send("POST", { project: projectId, format, days: RANGE_DAYS[range] || 30 }),
    ),
  )
}
export async function downloadReportFile(report) {
  const response = await fetch(`${getBaseUrl()}/api/reports/${report.id}/download`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  })
  if (!response.ok) throw new ApiError("Download failed.", response.status)
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement("a")
  a.href = url
  a.download = `${report.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.${report.format.toLowerCase()}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- misc ----------
export const checkHealth = async (url = getBaseUrl()) => {
  const r = await fetch(`${url}/api/health`)
  return r.ok
}
