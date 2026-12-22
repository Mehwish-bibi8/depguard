import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  Clock3,
  FolderKanban,
  Package,
  Plus,
  Radar,
  ShieldAlert,
} from "lucide-react"
import { getDashboard } from "../services/api"
import { Badge, Card, PageSkeleton, StatePanel } from "../components/UI"
import StatCard from "../components/StatCard"
import ScoreGauge from "../components/ScoreGauge"
import { useApp } from "../context/AppContext"

const tooltipStyle = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  color: "var(--text)",
  fontSize: 12,
}

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()
  const { toast } = useApp()
  const load = async () => {
    setLoading(true)
    setError("")
    try {
      setData(await getDashboard())
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  if (loading) return <PageSkeleton />
  if (error)
    return (
      <StatePanel
        type="error"
        title="Dashboard unavailable"
        message={error}
        onRetry={load}
      />
    )
  if (!data)
    return (
      <StatePanel
        title="No security data yet"
        message="Add your first project to start monitoring dependencies."
      />
    )

  const totalIssues = data.severityData.reduce((n, x) => n + x.value, 0)
  const stats = [
    [
      FolderKanban,
      "Total projects",
      data.stats.projects,
      "Monitored workspaces",
      "cyan",
    ],
    [
      Package,
      "Dependencies",
      data.stats.dependencies,
      `Across ${data.stats.projects} project${data.stats.projects === 1 ? "" : "s"}`,
      "blue",
    ],
    [
      AlertTriangle,
      "Vulnerable",
      data.stats.vulnerable,
      data.stats.dependencies
        ? `${((data.stats.vulnerable / data.stats.dependencies) * 100).toFixed(1)}% of total`
        : "No data yet",
      "orange",
    ],
    [
      ShieldAlert,
      "Critical issues",
      data.stats.critical,
      data.stats.critical ? "Needs attention" : "None open",
      "red",
    ],
    [
      Clock3,
      "Last scan",
      data.stats.lastScan,
      data.stats.lastScanProject || "No scans yet",
      "green",
    ],
    [
      CalendarClock,
      "Next scan",
      data.stats.nextScan,
      "Automatic schedule",
      "purple",
    ],
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="page-heading">Security overview</h2>
          <p className="page-subtitle">
            Monitor dependency risk across your entire workspace.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className="btn-secondary"
            onClick={() => navigate("/projects?add=true")}
          >
            <Plus size={16} /> Add project
          </button>
          <button
            className="btn-primary"
            onClick={() => navigate("/scan")}
          >
            <Radar size={16} /> Scan a project
          </button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {stats.map(([icon, label, value, detail, tone]) => (
          <StatCard
            key={label}
            icon={icon}
            label={label}
            value={value}
            detail={detail}
            tone={tone}
          />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[.8fr_1.5fr]">
        <Card>
          <SectionTitle
            title="Issues by severity"
            subtitle={`${totalIssues} open vulnerabilit${totalIssues === 1 ? "y" : "ies"}`}
          />
          <div className="relative h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.severityData}
                  innerRadius={66}
                  outerRadius={91}
                  paddingAngle={4}
                  dataKey="value"
                  stroke="none"
                >
                  {data.severityData.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold">{totalIssues}</span>
              <span className="text-xs text-muted">open issues</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {data.severityData.map((item) => (
              <div
                className="flex items-center justify-between rounded-lg bg-soft px-3 py-2 text-xs"
                key={item.name}
              >
                <span className="flex items-center gap-2">
                  <i
                    className="h-2 w-2 rounded-full"
                    style={{ background: item.color }}
                  />
                  {item.name}
                </span>
                <b>{item.value}</b>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle
            title="Vulnerability trend"
            subtitle="Issues found and resolved · Last 30 days"
            action="View report"
            onAction={() => navigate("/reports")}
          />
          <div className="mt-6 h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.trendData} margin={{ left: -18, right: 8 }}>
                <defs>
                  <linearGradient id="found" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22D3EE" stopOpacity=".3" />
                    <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="var(--border)"
                  strokeDasharray="4 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="day"
                  tick={{ fill: "var(--muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "var(--muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="found"
                  stroke="#22D3EE"
                  fill="url(#found)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  stroke="#22C55E"
                  fill="transparent"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-5 text-xs text-muted">
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-5 bg-cyan-400" />
              Found
            </span>
            <span className="flex items-center gap-2">
              <i className="h-0.5 w-5 bg-green-500" />
              Resolved
            </span>
          </div>
        </Card>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
        <Card>
          <SectionTitle
            title="Projects at risk"
            subtitle="Prioritized by current security score"
            action="All projects"
            onAction={() => navigate("/projects")}
          />
          <div className="mt-4 overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Risk</th>
                  <th>Issues</th>
                  <th>Score</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.projects.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-muted">
                      No projects at risk. Add a project to start monitoring.
                    </td>
                  </tr>
                )}
                {data.projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="package-icon">
                          <Boxes size={16} />
                        </span>
                        <div>
                          <b>{project.name}</b>
                          <p>
                            {project.ecosystem} · {project.dependencies}{" "}
                            packages
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge severity={project.severity}>
                        {project.severity}
                      </Badge>
                    </td>
                    <td className="font-mono">{project.vulnerable}</td>
                    <td>
                      <ScoreGauge score={project.score} />
                    </td>
                    <td>
                      <button
                        onClick={() => navigate(`/projects/${project.id}`)}
                        className="icon-btn"
                      >
                        <ArrowRight size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <SectionTitle
            title="Recent alerts"
            subtitle="Latest security activity"
            action="View all"
            onAction={() => navigate("/alerts")}
          />
          <div className="mt-4 divide-y divide-theme">
            {data.alerts.length === 0 && (
              <p className="py-6 text-center text-xs text-muted">
                No alerts yet. They appear when a scan finds new vulnerabilities.
              </p>
            )}
            {data.alerts.slice(0, 4).map((alert) => (
              <button
                key={alert.id}
                className="alert-row"
                onClick={() => navigate("/alerts")}
              >
                <span
                  className={`alert-indicator severity-bg-${alert.severity.toLowerCase()}`}
                >
                  <AlertTriangle size={16} />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <b className="block truncate text-sm">{alert.title}</b>
                  <span className="block truncate text-xs text-muted">
                    {alert.detail}
                  </span>
                </span>
                <span className="whitespace-nowrap text-[11px] text-muted">
                  {alert.time}
                </span>
              </button>
            ))}
          </div>
        </Card>
      </div>
      <Card>
        <SectionTitle
          title="Most vulnerable libraries"
          subtitle="Packages with the highest number of known issues"
        />
        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data.libraryData}
              layout="vertical"
              margin={{ left: 20, right: 20 }}
            >
              <CartesianGrid
                stroke="var(--border)"
                horizontal={false}
                strokeDasharray="4 4"
              />
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={86}
                tick={{
                  fill: "var(--muted)",
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar
                dataKey="issues"
                fill="#22D3EE"
                radius={[0, 6, 6, 0]}
                barSize={18}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  )
}

function SectionTitle({ title, subtitle, action, onAction }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 text-xs text-muted">{subtitle}</p>
      </div>
      {action && (
        <button
          onClick={onAction}
          className="text-xs font-semibold text-cyan-500 hover:text-cyan-400"
        >
          {action} →
        </button>
      )}
    </div>
  )
}
