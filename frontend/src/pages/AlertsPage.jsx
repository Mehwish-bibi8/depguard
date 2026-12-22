import { useMemo, useState } from "react"
import {
  Check,
  Mail,
  MessageCircle,
  Save,
  Send,
  Terminal,
  TestTube2,
  X,
} from "lucide-react"
import { Badge, Card, PageSkeleton, StatePanel } from "../components/UI"
import { useApp } from "../context/AppContext"
import {
  getAlerts,
  getAlertSettings,
  markAlertsRead,
  saveAlertSettings,
  testAlertChannel,
} from "../services/api"
import { useResource } from "../utils/useResource"

const channels = [
  {
    key: "email",
    name: "Email",
    icon: Mail,
    description: "SMTP delivery to one or more recipients",
  },
  {
    key: "telegram",
    name: "Telegram",
    icon: Send,
    description: "Instant alerts through a Telegram bot",
  },
  {
    key: "discord",
    name: "Discord",
    icon: MessageCircle,
    description: "Webhook messages to your security channel",
  },
]

export default function AlertsPage() {
  const alertsResource = useResource(getAlerts)
  const settingsResource = useResource(getAlertSettings)
  const [severity, setSeverity] = useState("All")
  const [channel, setChannel] = useState("All")
  const [delivery, setDelivery] = useState("All")
  const [settings, setSettings] = useState(null)
  const [recipient, setRecipient] = useState("")
  const { toast } = useApp()

  const config = settings || settingsResource.data
  const rows = useMemo(
    () =>
      (alertsResource.data || []).filter(
        (item) =>
          (severity === "All" || item.severity === severity) &&
          (channel === "All" || item.channel === channel) &&
          (delivery === "All" || item.delivery === delivery),
      ),
    [alertsResource.data, severity, channel, delivery],
  )

  if (alertsResource.loading || settingsResource.loading)
    return <PageSkeleton />
  if (alertsResource.error || settingsResource.error)
    return (
      <StatePanel
        type="error"
        title="Alerts unavailable"
        message={alertsResource.error || settingsResource.error}
        onRetry={() => {
          alertsResource.retry()
          settingsResource.retry()
        }}
      />
    )
  const change = (path, value) => {
    const next = structuredClone(config)
    if (path.length === 1) next[path[0]] = value
    else next[path[0]][path[1]] = value
    setSettings(next)
  }
  const save = async () => {
    try {
      const saved = await saveAlertSettings(config)
      settingsResource.setData(saved)
      setSettings(null)
      toast("Alert channel settings saved")
    } catch (e) {
      toast(e.message, "error")
    }
  }
  const test = async (name) => {
    try {
      // Save first so the test uses what is currently typed in the form.
      const saved = await saveAlertSettings(config)
      settingsResource.setData(saved)
      setSettings(null)
      await testAlertChannel(name)
      toast(`Test ${name.toLowerCase()} sent successfully`)
      alertsResource.retry()
    } catch (e) {
      toast(`${name} test failed: ${e.message}`, "error")
    }
  }
  const addRecipient = (e) => {
    if ((e.key === "Enter" || e.key === ",") && recipient.trim()) {
      e.preventDefault()
      if (!config.email.recipients.includes(recipient.trim()))
        change(["email", "recipients"], [
          ...config.email.recipients,
          recipient.trim(),
        ])
      setRecipient("")
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="page-heading">Alert center</h2>
          <p className="page-subtitle">
            Track every notification and configure delivery channels.
          </p>
        </div>
        <button
          className="btn-secondary"
          onClick={async () => {
            try {
              await markAlertsRead()
              alertsResource.setData(
                alertsResource.data.map((item) => ({ ...item, read: true })),
              )
              toast("All alerts marked as read")
            } catch (e) {
              toast(e.message, "error")
            }
          }}
        >
          <Check size={16} /> Mark all read
        </button>
      </div>
      <Card className="!p-3">
        <div className="flex flex-wrap gap-3">
          <select
            className="select"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            <option>All</option>
            <option>Critical</option>
            <option>High</option>
            <option>Medium</option>
            <option>Low</option>
          </select>
          <select
            className="select"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          >
            <option>All</option>
            <option>Email</option>
            <option>Telegram</option>
            <option>Discord</option>
            <option>Console</option>
          </select>
          <select
            className="select"
            value={delivery}
            onChange={(e) => setDelivery(e.target.value)}
          >
            <option>All</option>
            <option>Sent</option>
            <option>Failed</option>
          </select>
          <span className="ml-auto self-center text-xs text-muted">
            {rows.length} delivery events
          </span>
        </div>
      </Card>
      {!rows.length ? (
        <StatePanel
          title="No alert events"
          message="No delivery events match these filters."
        />
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Project</th>
                  <th>Package</th>
                  <th>Severity</th>
                  <th>Channel</th>
                  <th>Delivery</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td>{item.time}</td>
                    <td>
                      <b>{item.project}</b>
                    </td>
                    <td className="font-mono">{item.package}</td>
                    <td>
                      <Badge severity={item.severity}>{item.severity}</Badge>
                    </td>
                    <td>
                      <span className="channel-label">
                        {item.channel === "Email" ? (
                          <Mail size={14} />
                        ) : item.channel === "Telegram" ? (
                          <Send size={14} />
                        ) : item.channel === "Discord" ? (
                          <MessageCircle size={14} />
                        ) : (
                          <Terminal size={14} />
                        )}
                        {item.channel}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`delivery ${item.delivery.toLowerCase()}`}
                      >
                        {item.delivery}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div>
        <h3 className="text-lg font-semibold">Alert channel settings</h3>
        <p className="mt-1 text-sm text-muted">
          Credentials are sent only to your configured backend and are masked in
          this demo.
        </p>
      </div>
      <div className="space-y-4">
        {channels.map(({ key, name, icon: Icon, description }) => (
          <Card key={key}>
            <div className="flex items-start justify-between gap-4">
              <div className="flex gap-3">
                <span className="channel-icon">
                  <Icon size={19} />
                </span>
                <div>
                  <h4 className="font-semibold">{name}</h4>
                  <p className="mt-1 text-xs text-muted">{description}</p>
                </div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={config[key].enabled}
                  onChange={(e) => change([key, "enabled"], e.target.checked)}
                />
                <span />
              </label>
            </div>
            {config[key].enabled && (
              <div className="mt-5 border-t border-theme pt-5">
                {key === "email" && (
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="field-label">
                      SMTP host
                      <input
                        className="input"
                        value={config.email.host}
                        onChange={(e) =>
                          change(["email", "host"], e.target.value)
                        }
                      />
                    </label>
                    <label className="field-label">
                      Port
                      <input
                        className="input"
                        value={config.email.port}
                        onChange={(e) =>
                          change(["email", "port"], e.target.value)
                        }
                      />
                    </label>
                    <label className="field-label">
                      Sender email
                      <input
                        type="email"
                        className="input"
                        value={config.email.sender}
                        onChange={(e) =>
                          change(["email", "sender"], e.target.value)
                        }
                      />
                    </label>
                    <label className="field-label">
                      App password
                      <input
                        type="password"
                        className="input"
                        value={config.email.password}
                        placeholder="Enter app password"
                        onChange={(e) =>
                          change(["email", "password"], e.target.value)
                        }
                      />
                    </label>
                    <div className="md:col-span-2">
                      <label className="field-label">Recipients</label>
                      <div className="tags-input">
                        {config.email.recipients.map((email) => (
                          <span key={email}>
                            {email}
                            <button
                              onClick={() =>
                                change(
                                  ["email", "recipients"],
                                  config.email.recipients.filter(
                                    (item) => item !== email,
                                  ),
                                )
                              }
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                        <input
                          value={recipient}
                          onChange={(e) => setRecipient(e.target.value)}
                          onKeyDown={addRecipient}
                          placeholder="Type email and press Enter"
                        />
                      </div>
                    </div>
                  </div>
                )}
                {key === "telegram" && (
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="field-label">
                      Bot token
                      <input
                        type="password"
                        className="input"
                        value={config.telegram.token}
                        onChange={(e) =>
                          change(["telegram", "token"], e.target.value)
                        }
                      />
                    </label>
                    <label className="field-label">
                      Chat ID
                      <input
                        className="input"
                        value={config.telegram.chatId}
                        onChange={(e) =>
                          change(["telegram", "chatId"], e.target.value)
                        }
                      />
                    </label>
                  </div>
                )}
                {key === "discord" && (
                  <label className="field-label">
                    Webhook URL
                    <input
                      className="input"
                      value={config.discord.webhook}
                      placeholder="https://discord.com/api/webhooks/…"
                      onChange={(e) =>
                        change(["discord", "webhook"], e.target.value)
                      }
                    />
                  </label>
                )}
                <button
                  className="btn-secondary mt-4"
                  onClick={() => test(name)}
                >
                  <TestTube2 size={15} /> Send test{" "}
                  {key === "email" ? "email" : "message"}
                </button>
              </div>
            )}
          </Card>
        ))}
      </div>
      <Card>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="field-label">
            Minimum severity threshold
            <select
              className="input"
              value={config.threshold}
              onChange={(e) => change(["threshold"], e.target.value)}
            >
              <option>Critical</option>
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
            <span className="mt-2 block text-xs font-normal text-muted">
              Only send alerts at this severity or above.
            </span>
          </label>
          <div className="flex items-center justify-between rounded-xl bg-soft p-4">
            <div>
              <b className="text-sm">Console alerts</b>
              <p className="mt-1 text-xs text-muted">
                Write all matching alerts to server logs.
              </p>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={config.console}
                onChange={(e) => change(["console"], e.target.checked)}
              />
              <span />
            </label>
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <button className="btn-primary" onClick={save}>
            <Save size={16} /> Save channel settings
          </button>
        </div>
      </Card>
    </div>
  )
}
