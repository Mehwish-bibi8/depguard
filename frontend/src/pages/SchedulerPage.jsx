import { useState } from "react"
import {
  CalendarClock,
  CheckCircle2,
  Clock3,
  Play,
  Save,
  TimerReset,
} from "lucide-react"
import { Card, PageSkeleton, StatePanel } from "../components/UI"
import { useApp } from "../context/AppContext"
import { getSchedule, runScheduleNow, saveSchedule } from "../services/api"
import { useResource } from "../utils/useResource"

export default function SchedulerPage() {
  const resource = useResource(getSchedule)
  const [draft, setDraft] = useState(null)
  const { toast } = useApp()
  if (resource.loading) return <PageSkeleton />
  if (resource.error)
    return (
      <StatePanel
        type="error"
        title="Scheduler unavailable"
        message={resource.error}
        onRetry={resource.retry}
      />
    )
  if (!resource.data)
    return (
      <StatePanel
        title="No schedule configured"
        message="Enable automated scans to begin building run history."
      />
    )
  const config = draft || resource.data
  const change = (key, value) => setDraft({ ...config, [key]: value })
  const save = async () => {
    try {
      resource.setData(await saveSchedule(config))
      setDraft(null)
      toast("Scan schedule saved")
    } catch (e) {
      toast(e.message, "error")
    }
  }
  const runNow = async () => {
    try {
      const r = await runScheduleNow()
      toast(`Scanning ${r.projects} project${r.projects === 1 ? "" : "s"} now…`)
      setTimeout(resource.retry, 4000)
      setTimeout(resource.retry, 10000)
    } catch (e) {
      toast(e.message, "error")
    }
  }
  const toggleOverride = (projectId) =>
    change(
      "overrides",
      config.overrides.map((item) =>
        item.projectId === projectId
          ? { ...item, enabled: !item.enabled }
          : item,
      ),
    )
  const updateOverride = (projectId, frequency) =>
    change(
      "overrides",
      config.overrides.map((item) =>
        item.projectId === projectId ? { ...item, frequency } : item,
      ),
    )

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="page-heading">Scan scheduler</h2>
          <p className="page-subtitle">
            Automate recurring security checks across your projects.
          </p>
        </div>
        <button className="btn-primary" onClick={runNow}>
          <Play size={16} /> Run now
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Summary icon={Clock3} label="Last run" value={config.lastRun} />
        <Summary icon={CalendarClock} label="Next run" value={config.nextRun} />
        <Summary icon={TimerReset} label="Countdown" value={config.countdown} />
      </div>
      <Card>
        <div className="flex items-center justify-between border-b border-theme pb-5">
          <div>
            <h3 className="font-semibold">Global scan schedule</h3>
            <p className="mt-1 text-xs text-muted">
              Default schedule for projects without an override.
            </p>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => change("enabled", e.target.checked)}
            />
            <span />
          </label>
        </div>
        <div
          className={`mt-5 grid gap-4 md:grid-cols-3 ${
            !config.enabled ? "pointer-events-none opacity-40" : ""
          }`}
        >
          <label className="field-label">
            Frequency
            <select
              className="input"
              value={config.frequency}
              onChange={(e) => change("frequency", e.target.value)}
            >
              <option>Every hour</option>
              <option>Every 6 hours</option>
              <option>Daily</option>
              <option>Weekly</option>
              <option>Custom cron</option>
            </select>
          </label>
          {config.frequency === "Custom cron" ? (
            <label className="field-label md:col-span-2">
              Cron expression
              <input
                className="input font-mono"
                value={config.cron}
                onChange={(e) => change("cron", e.target.value)}
              />
            </label>
          ) : (
            <>
              <label className="field-label">
                Run time
                <input
                  className="input"
                  type="time"
                  value={config.time}
                  onChange={(e) => change("time", e.target.value)}
                />
              </label>
              <p className="self-end pb-3 text-xs text-muted">
                Times use the server&apos;s local timezone.
              </p>
            </>
          )}
        </div>
        <div className="mt-5 flex justify-end">
          <button className="btn-primary" onClick={save}>
            <Save size={16} /> Save schedule
          </button>
        </div>
      </Card>
      <Card className="!p-0 overflow-hidden">
        <div className="p-5">
          <h3 className="font-semibold">Per-project overrides</h3>
          <p className="mt-1 text-xs text-muted">
            Pause a project or give it a more frequent security check.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Override frequency</th>
                <th>Included</th>
              </tr>
            </thead>
            <tbody>
              {config.overrides.map((item) => (
                <tr key={item.projectId}>
                  <td>
                    <b>{item.project}</b>
                  </td>
                  <td>
                    <select
                      className="select !min-w-44"
                      value={item.frequency}
                      onChange={(e) =>
                        updateOverride(item.projectId, e.target.value)
                      }
                    >
                      <option>Inherit global</option>
                      <option>Every hour</option>
                      <option>Every 6 hours</option>
                      <option>Daily</option>
                      <option>Weekly</option>
                    </select>
                  </td>
                  <td>
                    <label className="switch">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={() => toggleOverride(item.projectId)}
                      />
                      <span />
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="!p-0 overflow-hidden">
        <div className="p-5">
          <h3 className="font-semibold">Run history</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Status</th>
                <th>Duration</th>
                <th>Projects scanned</th>
              </tr>
            </thead>
            <tbody>
              {config.history.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-xs text-muted">
                    No runs yet. Press “Run now” or wait for the next scheduled time.
                  </td>
                </tr>
              )}
              {config.history.map((run) => (
                <tr key={run.id}>
                  <td>{run.time}</td>
                  <td>
                    <span
                      className={`delivery ${
                        run.status === "Completed" ? "sent" : "failed"
                      }`}
                    >
                      <CheckCircle2 size={12} />
                      {run.status}
                    </span>
                  </td>
                  <td>{run.duration}</td>
                  <td>{run.projects}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

function Summary({ icon: Icon, label, value }) {
  return (
    <Card className="flex items-center gap-4">
      <span className="stat-icon tone-cyan">
        <Icon size={18} />
      </span>
      <div>
        <p className="text-xs text-muted">{label}</p>
        <b className="mt-1 block">{value}</b>
      </div>
    </Card>
  )
}
