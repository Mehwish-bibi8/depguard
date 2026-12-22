import { useState } from "react"
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts"
import { Download, FileBarChart, FileText, WandSparkles } from "lucide-react"
import { Badge, Card, PageSkeleton, StatePanel } from "../components/UI"
import { useApp } from "../context/AppContext"
import {
  downloadReportFile,
  generateReport,
  getProjects,
  getReports,
  getVulnerabilities,
  severityColors,
} from "../services/api"
import { useResource } from "../utils/useResource"

export default function ReportsPage() {
  const reportsResource = useResource(getReports)
  const projectsResource = useResource(getProjects)
  const vulnResource = useResource(getVulnerabilities)
  const [generating, setGenerating] = useState(false)
  const [project, setProject] = useState("All projects")
  const [range, setRange] = useState("Last 30 days")
  const [format, setFormat] = useState("PDF")
  const { toast } = useApp()
  if (reportsResource.loading || projectsResource.loading || vulnResource.loading)
    return <PageSkeleton />
  if (reportsResource.error || projectsResource.error || vulnResource.error)
    return (
      <StatePanel
        type="error"
        title="Reports unavailable"
        message={reportsResource.error || projectsResource.error || vulnResource.error}
        onRetry={() => {
          reportsResource.retry()
          projectsResource.retry()
          vulnResource.retry()
        }}
      />
    )
  if (!projectsResource.data.length)
    return (
      <StatePanel
        title="No report data"
        message="Add and scan a project before generating a report."
      />
    )

  const chosen = projectsResource.data.filter(
    (p) => project === "All projects" || p.name === project,
  )
  const open = vulnResource.data.filter(
    (v) => v.status === "Open" && (project === "All projects" || v.project === project),
  )
  const severityData = ["Critical", "High", "Medium", "Low"].map((name) => ({
    name,
    value: open.filter((v) => v.severity === name).length,
    color: severityColors[name],
  }))
  const score = chosen.length
    ? Math.round(chosen.reduce((n, p) => n + p.score, 0) / chosen.length)
    : 100
  const critical = severityData[0].value
  const risk = critical ? "high" : open.length ? "moderate" : "low"
  const riskColor = critical ? "text-red-500" : open.length ? "text-yellow-500" : "text-green-500"
  const vulnerablePackages = chosen.reduce((n, p) => n + p.vulnerable, 0)
  const topFindings = open.slice(0, 4)
  const today = new Date().toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })

  const generate = async () => {
    setGenerating(true)
    try {
      const report = await generateReport({ project, range, format })
      reportsResource.setData([report, ...reportsResource.data])
      toast(`${format} report generated`)
    } catch (e) {
      toast(e.message, "error")
    } finally {
      setGenerating(false)
    }
  }
  const download = async (report) => {
    try {
      await downloadReportFile(report)
      toast(`${report.format} report downloaded`)
    } catch (e) {
      toast(e.message, "error")
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="page-heading">Security reports</h2>
        <p className="page-subtitle">
          Generate audit-ready summaries and share remediation progress.
        </p>
      </div>
      <Card>
        <div className="grid gap-4 md:grid-cols-4">
          <label className="field-label">
            Project
            <select
              className="input"
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option>All projects</option>
              {projectsResource.data.map((item) => (
                <option key={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Date range
            <select
              className="input"
              value={range}
              onChange={(e) => setRange(e.target.value)}
            >
              <option>Last 7 days</option>
              <option>Last 30 days</option>
              <option>Last 90 days</option>
              <option>This year</option>
            </select>
          </label>
          <label className="field-label">
            Format
            <select
              className="input"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              <option>HTML</option>
              <option>PDF</option>
              <option>CSV</option>
            </select>
          </label>
          <button className="btn-primary self-end !h-[42px]" onClick={generate} disabled={generating}>
            <WandSparkles size={16} /> {generating ? "Generating…" : "Generate report"}
          </button>
        </div>
      </Card>
      <Card className="report-preview">
        <div className="flex flex-col justify-between gap-4 border-b border-theme pb-5 sm:flex-row sm:items-start">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-cyan-500">
              DepGuard security report
            </p>
            <h3 className="mt-2 text-xl font-bold">{project}</h3>
            <p className="mt-1 text-xs text-muted">
              {range} · Generated {today}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-xs text-muted">Overall security score</span>
            <b className={`block text-3xl ${score >= 80 ? "text-green-500" : score >= 50 ? "text-yellow-500" : "text-red-500"}`}>
              {score}<span className="text-sm text-muted">/100</span>
            </b>
          </div>
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_220px_1fr]">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Executive summary
            </h4>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Dependency risk is <b className={riskColor}>{risk}</b>.{" "}
              {open.length === 0
                ? "No open vulnerabilities were found in the selected projects."
                : `${open.length} open vulnerabilit${open.length === 1 ? "y" : "ies"} affect ${vulnerablePackages} package${vulnerablePackages === 1 ? "" : "s"}${critical ? `, including ${critical} critical` : ""}. Upgrading to the recommended versions below removes them.`}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                [chosen.reduce((n, p) => n + p.dependencies, 0), "Packages"],
                [vulnerablePackages, "Vulnerable"],
                [critical, "Critical"],
              ].map(([value, label]) => (
                <div className="rounded-lg bg-soft p-3" key={label}>
                  <b>{value}</b>
                  <span className="mt-1 block text-[10px] text-muted">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="h-48">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={severityData}
                  dataKey="value"
                  innerRadius={48}
                  outerRadius={70}
                  stroke="none"
                >
                  {severityData.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={severityData}>
                <XAxis
                  dataKey="name"
                  tick={{ fill: "var(--muted)", fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Bar dataKey="value" radius={[5, 5, 0, 0]}>
                  {severityData.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Priority package</th>
                <th>Severity</th>
                <th>CVSS</th>
                <th>Recommended fix</th>
              </tr>
            </thead>
            <tbody>
              {topFindings.map((item) => (
                <tr key={item.key}>
                  <td>
                    <b className="font-mono">{item.package}</b>
                    <p>{item.id}</p>
                  </td>
                  <td>
                    <Badge severity={item.severity}>{item.severity}</Badge>
                  </td>
                  <td>{item.cvss ?? "—"}</td>
                  <td className="font-mono text-green-500">
                    {item.fixed ? `Upgrade to ${item.fixed}` : "No fix yet"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="!p-0 overflow-hidden">
        <div className="flex items-center gap-3 p-5">
          <FileBarChart className="text-cyan-500" size={20} />
          <div>
            <h3 className="font-semibold">Generated reports</h3>
            <p className="mt-1 text-xs text-muted">
              Reports remain available in this workspace.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Report</th>
                <th>Project</th>
                <th>Range</th>
                <th>Format</th>
                <th>Created</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {reportsResource.data.map((report) => (
                <tr key={report.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <FileText size={16} className="text-cyan-500" />
                      <b>{report.name}</b>
                    </div>
                  </td>
                  <td>{report.name.replace(" - Security Report", "")}</td>
                  <td>{report.range}</td>
                  <td>{report.format}</td>
                  <td>{report.created}</td>
                  <td>
                    <button
                      className="btn-secondary !px-3 !py-2"
                      onClick={() => download(report)}
                    >
                      <Download size={14} /> Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
