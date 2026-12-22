import { useEffect, useState } from "react"
import {
  Database,
  ExternalLink,
  Moon,
  Save,
  Sun,
  Trash2,
  UserRound,
} from "lucide-react"
import { Card, PageSkeleton } from "../components/UI"
import { useApp } from "../context/AppContext"
import { BASE_URL, checkHealth } from "../services/api"

export default function SettingsPage() {
  const [loading, setLoading] = useState(true)
  const [apiUrl, setApiUrl] = useState(
    () => localStorage.getItem("depguard-api-url") || BASE_URL,
  )
  const [online, setOnline] = useState(null)
  const { theme, setTheme, user, toast } = useApp()
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350)
    return () => clearTimeout(timer)
  }, [])
  if (loading) return <PageSkeleton />
  const save = async (e) => {
    e.preventDefault()
    localStorage.setItem("depguard-api-url", apiUrl.replace(/\/$/, ""))
    toast("Settings saved")
  }
  const testConnection = async () => {
    try {
      const ok = await checkHealth(apiUrl.replace(/\/$/, ""))
      setOnline(ok)
      toast(ok ? "Backend is reachable" : "Backend answered with an error", ok ? "success" : "error")
    } catch {
      setOnline(false)
      toast("Cannot reach the backend at that address", "error")
    }
  }
  const clear = () => {
    if (
      !confirm(
        "Reset theme and API address on this device? Your login session will remain active.",
      )
    )
      return
    const token = localStorage.getItem("depguard-token")
    localStorage.clear()
    if (token) localStorage.setItem("depguard-token", token)
    setApiUrl(BASE_URL)
    setTheme("dark")
    toast("Local application data cleared")
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="page-heading">Workspace settings</h2>
          <p className="page-subtitle">
            Your profile, appearance and backend connection.
          </p>
        </div>
        <button className="btn-primary">
          <Save size={16} /> Save settings
        </button>
      </div>
      <Card>
        <SectionHeading
          icon={UserRound}
          title="Profile"
          description="Personal information displayed in this workspace."
        />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="field-label">
            Full name
            <input className="input" value={user?.name || ""} readOnly />
          </label>
          <label className="field-label">
            Email address
            <input className="input" value={user?.email || ""} readOnly />
          </label>
          <label className="field-label sm:col-span-2">
            Role
            <input className="input" value={user?.role || ""} readOnly />
          </label>
        </div>
      </Card>
      <Card>
        <SectionHeading
          icon={theme === "dark" ? Moon : Sun}
          title="Appearance"
          description="Theme preference is saved automatically on this device."
        />
        <div className="mt-5 grid max-w-md grid-cols-2 rounded-xl bg-soft p-1">
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`theme-choice ${theme === "dark" ? "active" : ""}`}
          >
            <Moon size={16} /> Dark
          </button>
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`theme-choice ${theme === "light" ? "active" : ""}`}
          >
            <Sun size={16} /> Light
          </button>
        </div>
      </Card>
      <Card>
        <SectionHeading
          icon={Database}
          title="API and vulnerability source"
          description="Connect DepGuard to your backend service."
        />
        <div className="mt-5 grid gap-4 md:grid-cols-[1fr_300px]">
          <label className="field-label">
            API base URL
            <input
              className="input font-mono"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
            />
            <span className="mt-2 flex items-center gap-3 text-xs text-muted">
              <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={testConnection}>
                Test connection
              </button>
              {online === null ? "Not tested yet" : online ? "Reachable" : "Not reachable"}
            </span>
          </label>
          <div className="rounded-xl border border-theme bg-soft p-4">
            <div className="flex items-center justify-between">
              <b className="text-sm">OSV.dev</b>
              <span className="status-dot-label active">
                <i />
                Active
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Open-source vulnerability intelligence from Google’s Open Source
              Vulnerabilities database.
            </p>
            <a
              href="https://osv.dev"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-cyan-500"
            >
              View data source <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </Card>
      <Card className="!border-red-500/25">
        <SectionHeading
          icon={Trash2}
          title="Danger zone"
          description="Reset preferences stored in this browser."
          danger
        />
        <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl bg-red-500/[.05] p-4 sm:flex-row sm:items-center">
          <div>
            <b className="text-sm">Reset local preferences</b>
            <p className="mt-1 text-xs text-muted">
              Resets the theme and API address saved on this device. Projects and scans on the server are not touched.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary !border-red-500/30 !text-red-400"
            onClick={clear}
          >
            <Trash2 size={15} /> Reset
          </button>
        </div>
      </Card>
    </form>
  )
}

function SectionHeading({ icon: Icon, title, description, danger }) {
  return (
    <div className="flex gap-3">
      <span
        className={`channel-icon ${
          danger ? "!bg-red-500/10 !text-red-400" : ""
        }`}
      >
        <Icon size={19} />
      </span>
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
    </div>
  )
}
