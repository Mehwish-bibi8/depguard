import { Fragment, useMemo, useState } from "react"
import { useNavigate, useParams } from "react-router"
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Download,
  Edit3,
  FileClock,
  PackageCheck,
  Radar,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react"
import {
  Badge,
  Card,
  Modal,
  PageSkeleton,
  Spinner,
  StatePanel,
} from "../components/UI"
import ScoreGauge from "../components/ScoreGauge"
import { useApp } from "../context/AppContext"
import {
  deleteProject,
  getProject,
  scanProject,
  updateProject,
} from "../services/api"
import { copyText, downloadText } from "../utils/actions"
import { useResource } from "../utils/useResource"

const severityRank = { Critical: 4, High: 3, Medium: 2, Low: 1, Safe: 0 }

export default function ProjectDetail() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const { toast } = useApp()
  const resource = useResource(() => getProject(projectId), [projectId])
  const [tab, setTab] = useState("dependencies")
  const [query, setQuery] = useState("")
  const [severity, setSeverity] = useState("All")
  const [status, setStatus] = useState("All")
  const [sort, setSort] = useState("severity")
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const [fixOpen, setFixOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [rescanning, setRescanning] = useState(false)
  const pageSize = 5

  const filtered = useMemo(() => {
    if (!resource.data) return []
    return resource.data.dependencies
      .filter((item) =>
        item.package.toLowerCase().includes(query.toLowerCase()),
      )
      .filter((item) => severity === "All" || item.severity === severity)
      .filter((item) => status === "All" || item.status === status)
      .sort((a, b) =>
        sort === "package"
          ? a.package.localeCompare(b.package)
          : severityRank[b.severity] - severityRank[a.severity],
      )
  }, [resource.data, query, severity, status, sort])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize)

  if (resource.loading) return <PageSkeleton />
  if (resource.error)
    return (
      <StatePanel
        type="error"
        title="Project unavailable"
        message={resource.error}
        onRetry={resource.retry}
      />
    )
  if (!resource.data)
    return (
      <StatePanel
        title="Project not found"
        message="This project may have been deleted."
      />
    )
  const project = resource.data
  const fixedManifest = project.fixedManifest?.content || ""
  const rescan = async () => {
    setRescanning(true)
    try {
      const r = await scanProject(project.id)
      await resource.retry()
      toast(
        r.newFindings
          ? `Rescan complete · ${r.newFindings} new finding${r.newFindings === 1 ? "" : "s"}`
          : `Rescan complete · ${r.scanned} dependencies checked, nothing new`,
      )
    } catch (e) {
      toast(e.message, "error")
    } finally {
      setRescanning(false)
    }
  }
  const remove = async () => {
    if (!confirm(`Delete ${project.name}? This cannot be undone.`)) return
    try {
      await deleteProject(project.id)
      toast(`${project.name} deleted`)
      navigate("/projects")
    } catch (e) {
      toast(e.message, "error")
    }
  }
  const exportProject = () => {
    downloadText(
      `${project.name.replaceAll(" ", "-")}-dependencies.csv`,
      `Package,Installed,Status,Severity,Fix\n${project.dependencies.map((d) => `${d.package},${d.version},${d.status},${d.severity},${d.fixed || ""}`).join("\n")}`,
      "text/csv",
    )
    toast("Dependency report downloaded")
  }
  const copyCommand = async (item) => {
    const command =
      project.ecosystem === "Python"
        ? `pip install --upgrade ${item.package}==${item.fixed}`
        : `npm install ${item.package}@${item.fixed}`
    await copyText(command)
    toast("Upgrade command copied")
  }

  return (
    <div className="space-y-5">
      <button
        className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-cyan-500"
        onClick={() => navigate("/projects")}
      >
        <ChevronLeft size={15} /> Back to projects
      </button>
      <Card className="project-detail-hero">
        <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
          <div className="flex items-center gap-4">
            <ScoreGauge score={project.score} size={74} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold">{project.name}</h2>
                <Badge severity={project.severity}>
                  {project.severity} risk
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted">{project.description}</p>
              <p className="mt-2 flex items-center gap-2 text-xs text-muted">
                <FileClock size={14} /> Last scanned {project.lastScan}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={rescan} disabled={rescanning}>
              {rescanning ? <Spinner label="Scanning…" /> : <><Radar size={16} /> Rescan</>}
            </button>
            <button className="btn-secondary" onClick={exportProject}>
              <Download size={16} /> Export
            </button>
            <button className="btn-secondary" onClick={() => setEditOpen(true)}>
              <Edit3 size={16} /> Edit
            </button>
            <button className="btn-secondary !text-red-400" onClick={remove}>
              <Trash2 size={16} /> Delete
            </button>
          </div>
        </div>
        <div className="mt-6 grid gap-3 border-t border-theme pt-5 sm:grid-cols-4">
          {[
            ["Dependencies", project.dependencies.length],
            ["Vulnerable", project.vulnerable],
            [
              "Safe",
              project.dependencies.filter((d) => d.status === "Safe").length,
            ],
            ["Ecosystem", project.ecosystem],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {label}
              </p>
              <b className="mt-1 block text-lg">{value}</b>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex border-b border-theme">
        <button
          className={`detail-tab ${tab === "dependencies" ? "active" : ""}`}
          onClick={() => setTab("dependencies")}
        >
          Dependencies
        </button>
        <button
          className={`detail-tab ${tab === "history" ? "active" : ""}`}
          onClick={() => setTab("history")}
        >
          Scan history
        </button>
      </div>
      {tab === "dependencies" ? (
        <>
          <div className="flex flex-col justify-between gap-3 lg:flex-row">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row">
              <label className="filter-search flex-1">
                <Search size={16} />
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setPage(1)
                  }}
                  placeholder="Search packages…"
                />
              </label>
              <select
                className="select"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option>All</option>
                <option>Safe</option>
                <option>Vulnerable</option>
              </select>
              <button
                className="btn-secondary"
                onClick={() =>
                  setSort(sort === "package" ? "severity" : "package")
                }
              >
                <ArrowDownUp size={15} /> Sort: {sort}
              </button>
            </div>
            <button className="btn-primary" onClick={() => setFixOpen(true)}>
              <Wrench size={16} /> Fix all vulnerable
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {["All", "Critical", "High", "Medium", "Low", "Safe"].map(
              (item) => (
                <button
                  key={item}
                  onClick={() => {
                    setSeverity(item)
                    setPage(1)
                  }}
                  className={`filter-chip ${severity === item ? "active" : ""}`}
                >
                  {item}
                </button>
              ),
            )}
          </div>
          {visible.length === 0 ? (
            <StatePanel
              title="No dependencies found"
              message="Try changing your search or filter selection."
            />
          ) : (
            <Card className="!p-0 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="data-table dependency-table">
                  <thead>
                    <tr>
                      <th>Package</th>
                      <th>Installed</th>
                      <th>Ecosystem</th>
                      <th>Status</th>
                      <th>Highest severity</th>
                      <th>Issues</th>
                      <th>Fix version</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <Fragment key={item.id}>
                        <tr className={expanded === item.id ? "bg-soft" : ""}>
                          <td>
                            <button
                              className="flex items-center gap-2 text-left"
                              onClick={() =>
                                setExpanded(
                                  expanded === item.id ? null : item.id,
                                )
                              }
                            >
                              <ChevronDown
                                className={`transition ${
                                  expanded === item.id ? "rotate-180" : ""
                                }`}
                                size={15}
                              />
                              <b className="font-mono">{item.package}</b>
                            </button>
                          </td>
                          <td className="font-mono">{item.version}</td>
                          <td>{item.ecosystem}</td>
                          <td>
                            <span
                              className={`status-dot-label ${
                                item.status === "Safe" ? "active" : ""
                              }`}
                            >
                              <i />
                              {item.status}
                            </span>
                          </td>
                          <td>
                            <Badge severity={item.severity}>
                              {item.severity}
                            </Badge>
                          </td>
                          <td>{item.vulnerabilities.length}</td>
                          <td>
                            {item.fixed ? (
                              <span className="font-mono text-green-500">
                                Upgrade to {item.fixed}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>
                            {item.fixed ? (
                              <button
                                className="btn-secondary !px-2.5 !py-2"
                                onClick={() => copyCommand(item)}
                              >
                                <Clipboard size={14} /> Copy command
                              </button>
                            ) : (
                              <Check className="text-green-500" size={18} />
                            )}
                          </td>
                        </tr>
                        {expanded === item.id && (
                          <tr key={`${item.id}-detail`}>
                            <td colSpan="8" className="!p-0">
                              <div className="expanded-row">
                                <p className="mb-3 text-xs font-semibold">
                                  Known vulnerabilities in {item.package}
                                </p>
                                {item.vulnerabilities.length ? (
                                  item.vulnerabilities.map((v) => (
                                    <div key={v.id} className="cve-line">
                                      <span className="font-mono text-cyan-500">
                                        {v.id}
                                      </span>
                                      <Badge severity={v.severity}>
                                        {v.severity}
                                      </Badge>
                                      <span className="flex-1 text-muted">
                                        {v.summary}
                                      </span>
                                      <span>CVSS {v.cvss}</span>
                                    </div>
                                  ))
                                ) : (
                                  <p className="text-xs text-muted">
                                    No known vulnerabilities found for this
                                    package version.
                                  </p>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-theme px-4 py-3">
                <span className="text-xs text-muted">
                  Showing {(page - 1) * pageSize + 1}–
                  {Math.min(page * pageSize, filtered.length)} of{" "}
                  {filtered.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page === 1}
                    className="icon-btn"
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-xs">
                    Page {page} of {pages}
                  </span>
                  <button
                    disabled={page === pages}
                    className="icon-btn"
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </Card>
          )}
        </>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Issues found</th>
                  <th>Difference</th>
                  <th>Duration</th>
                </tr>
              </thead>
              <tbody>
                {project.history.map((scan) => (
                  <tr key={scan.id}>
                    <td>
                      <b>{scan.date}</b>
                    </td>
                    <td>
                      <span className="status-dot-label active">
                        <i />
                        {scan.status}
                      </span>
                    </td>
                    <td>{scan.issues}</td>
                    <td>
                      <span
                        className={
                          scan.change < 0
                            ? "text-green-500"
                            : scan.change > 0
                              ? "text-red-400"
                              : "text-muted"
                        }
                      >
                        {scan.change > 0 ? "+" : ""}
                        {scan.change}
                      </span>
                    </td>
                    <td>{scan.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={fixOpen}
        onClose={() => setFixOpen(false)}
        title="Fix all vulnerable dependencies"
        wide
      >
        <div className="p-6">
          <div className="flex gap-3 rounded-xl border border-green-500/20 bg-green-500/[.06] p-4">
            <PackageCheck className="text-green-500" />
            <div>
              <b className="text-sm">
                {project.fixedManifest?.changes || 0} secure upgrade{project.fixedManifest?.changes === 1 ? "" : "s"} generated
              </b>
              <p className="mt-1 text-xs text-muted">
                Review this updated{" "}
                {project.ecosystem === "Python"
                  ? "requirements.txt"
                  : "package list"}{" "}
                before applying it.
              </p>
            </div>
          </div>
          <pre className="manifest-preview">{fixedManifest}</pre>
          <div className="mt-5 flex justify-end gap-3">
            <button
              className="btn-secondary"
              onClick={async () => {
                await copyText(fixedManifest)
                toast("Updated manifest copied")
              }}
            >
              <Clipboard size={15} /> Copy
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                downloadText(
                  project.fixedManifest?.filename || "dependencies-fixed.txt",
                  fixedManifest,
                )
                toast("Updated manifest downloaded")
              }}
            >
              <Download size={15} /> Download
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit project"
      >
        <form
          className="space-y-4 p-6"
          onSubmit={async (e) => {
            e.preventDefault()
            const values = Object.fromEntries(new FormData(e.currentTarget))
            try {
              await updateProject(project.id, values)
              setEditOpen(false)
              await resource.retry()
              toast("Project settings updated")
            } catch (err) {
              toast(err.message, "error")
            }
          }}
        >
          <label className="field-label">
            Project name
            <input name="name" required minLength={1} className="input" defaultValue={project.name} />
          </label>
          <label className="field-label">
            Schedule
            <select
              name="schedule"
              className="input"
              defaultValue={
                { Global: "Global schedule", Disabled: "Manual only" }[project.scheduleValue] ||
                project.scheduleValue
              }
            >
              <option>Global schedule</option>
              <option>Every hour</option>
              <option>Every 6 hours</option>
              <option>Daily</option>
              <option>Weekly</option>
              <option>Manual only</option>
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditOpen(false)}
            >
              <X size={15} /> Cancel
            </button>
            <button className="btn-primary">
              <Check size={15} /> Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
