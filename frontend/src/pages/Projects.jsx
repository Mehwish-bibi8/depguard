import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"
import {
  Braces,
  CalendarClock,
  Eye,
  FileCode2,
  Plus,
  Radar,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react"
import {
  createProject,
  deleteProject,
  getProjects,
  runScan,
} from "../services/api"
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

export default function Projects() {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [ecosystem, setEcosystem] = useState("All")
  const [severity, setSeverity] = useState("All")
  const [addOpen, setAddOpen] = useState(false)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { toast } = useApp()
  const load = async () => {
    setLoading(true)
    setError("")
    try {
      setProjects(await getProjects())
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  useEffect(() => {
    if (params.get("add")) setAddOpen(true)
  }, [params])
  const filtered = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.name.toLowerCase().includes(query.toLowerCase()) &&
          (ecosystem === "All" || p.ecosystem === ecosystem) &&
          (severity === "All" || p.severity === severity),
      ),
    [projects, query, ecosystem, severity],
  )
  const [scanning, setScanning] = useState(null)
  const scan = async (project) => {
    setScanning(project.id)
    try {
      const r = await runScan(project.id)
      setProjects((list) => list.map((p) => (p.id === project.id ? r.project : p)))
      toast(
        r.newFindings
          ? `${project.name}: ${r.newFindings} new vulnerabilit${r.newFindings === 1 ? "y" : "ies"} found`
          : `${project.name}: scan complete, nothing new`,
      )
    } catch (e) {
      toast(e.message, "error")
    } finally {
      setScanning(null)
    }
  }
  const remove = async (project) => {
    if (!confirm(`Delete ${project.name}?`)) return
    try {
      await deleteProject(project.id)
      setProjects((list) => list.filter((p) => p.id !== project.id))
      toast(`${project.name} deleted`)
    } catch (e) {
      toast(e.message, "error")
    }
  }
  const add = async (values) => {
    const item = await createProject(values) // throws a readable error to the modal
    setProjects((list) => [item, ...list])
    setAddOpen(false)
    toast(
      `${values.name} added: ${item.vulnerable} vulnerable package${item.vulnerable === 1 ? "" : "s"} found`,
    )
  }
  if (loading) return <PageSkeleton />
  if (error)
    return (
      <StatePanel
        type="error"
        title="Could not load projects"
        message={error}
        onRetry={load}
      />
    )

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="page-heading">Projects</h2>
          <p className="page-subtitle">
            Manage and monitor every dependency manifest in one place.
          </p>
        </div>
        <button className="btn-primary" onClick={() => setAddOpen(true)}>
          <Plus size={17} /> Add project
        </button>
      </div>
      <Card className="!p-3">
        <div className="flex flex-col gap-3 lg:flex-row">
          <label className="filter-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects…"
            />
          </label>
          <div className="flex flex-1 gap-3 overflow-x-auto">
            <select
              className="select"
              value={ecosystem}
              onChange={(e) => setEcosystem(e.target.value)}
            >
              <option>All</option>
              <option>Python</option>
              <option>Node</option>
            </select>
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
              <option>Safe</option>
            </select>
          </div>
          <span className="self-center whitespace-nowrap px-2 text-xs text-muted">
            {filtered.length} of {projects.length} projects
          </span>
        </div>
      </Card>
      {filtered.length === 0 ? (
        <StatePanel
          title="No matching projects"
          message="Try adjusting your search or filters, or add a new dependency manifest."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filtered.map((project) => (
            <Card
              key={project.id}
              className={`project-card risk-${project.severity.toLowerCase()}`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`ecosystem-icon ${project.ecosystem.toLowerCase()}`}
                  >
                    {project.ecosystem === "Python" ? (
                      <FileCode2 size={20} />
                    ) : (
                      <Braces size={20} />
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold">{project.name}</h3>
                    <p className="mt-0.5 text-xs text-muted">
                      {project.ecosystem} ecosystem
                    </p>
                  </div>
                </div>
                <button
                  className="icon-btn"
                  title="View project"
                  onClick={() => navigate(`/projects/${project.id}`)}
                >
                  <Eye size={18} />
                </button>
              </div>
              <div className="my-5 grid grid-cols-3 gap-2 rounded-xl bg-soft p-3">
                <div>
                  <p>Dependencies</p>
                  <b>{project.dependencies}</b>
                </div>
                <div>
                  <p>Vulnerable</p>
                  <b
                    className={
                      project.vulnerable ? "text-orange-400" : "text-green-500"
                    }
                  >
                    {project.vulnerable}
                  </b>
                </div>
                <div>
                  <p>Security</p>
                  <ScoreGauge score={project.score} size={42} />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Badge severity={project.severity}>
                  {project.severity === "Safe" ? "No issues" : project.severity}
                </Badge>
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <CalendarClock size={13} />
                  {project.schedule}
                </span>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-theme pt-4">
                <span className="text-xs text-muted">
                  Scanned {project.lastScan}
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => navigate(`/projects/${project.id}`)}
                    className="btn-secondary !px-3 !py-2"
                  >
                    <Eye size={15} /> View
                  </button>
                  <button
                    onClick={() => remove(project)}
                    className="icon-btn hover:!text-red-400"
                    title="Delete"
                  >
                    <Trash2 size={16} />
                  </button>
                  <button
                    disabled={scanning === project.id}
                    onClick={() => scan(project)}
                    className="btn-secondary !px-3 !py-2"
                  >
                    {scanning === project.id ? <Spinner label="Scanning…" /> : <><Radar size={15} /> Scan</>}
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <AddProjectModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={add}
      />
    </div>
  )
}

function AddProjectModal({ open, onClose, onAdd }) {
  const [mode, setMode] = useState("upload")
  const [saving, setSaving] = useState(false)
  const [file, setFile] = useState(null)
  const [error, setError] = useState("")
  const fileRef = useRef()
  const submit = async (e) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    if (mode === "upload" && !file) return setError("Choose a dependency file first.")
    if (mode === "paste" && !String(form.get("content") || "").trim())
      return setError("Paste your dependency file content first.")
    setSaving(true)
    setError("")
    try {
      await onAdd({
        name: form.get("name"),
        ecosystem: form.get("ecosystem"),
        schedule: form.get("schedule"),
        file: mode === "upload" ? file : null,
        content: mode === "paste" ? form.get("content") : "",
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Add a project" wide>
      <form onSubmit={submit} className="space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field-label">
            Project name
            <input
              className="input"
              name="name"
              required
              placeholder="e.g. payment-service"
            />
          </label>
          <label className="field-label">
            Ecosystem
            <select className="input" name="ecosystem">
              <option>Python</option>
              <option>Node</option>
            </select>
          </label>
        </div>
        <div>
          <label className="field-label">Dependency manifest</label>
          <div className="mb-3 flex rounded-lg bg-soft p-1">
            <button
              type="button"
              onClick={() => setMode("upload")}
              className={`tab-btn ${mode === "upload" ? "active" : ""}`}
            >
              Upload file
            </button>
            <button
              type="button"
              onClick={() => setMode("paste")}
              className={`tab-btn ${mode === "paste" ? "active" : ""}`}
            >
              Paste content
            </button>
          </div>
          {mode === "upload" ? (
            <button
              type="button"
              onClick={() => fileRef.current.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                setFile(e.dataTransfer.files[0])
              }}
              className="dropzone"
            >
              <UploadCloud size={28} />
              <b>{file ? file.name : "Drop your dependency file here"}</b>
              <span>
                {file
                  ? `${Math.ceil(file.size / 1024)} KB · Ready to upload`
                  : "requirements.txt or package.json · up to 2 MB"}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept=".txt,.json"
                hidden
                onChange={(e) => setFile(e.target.files[0])}
              />
            </button>
          ) : (
            <textarea
              className="code-area"
              name="content"
              rows="8"
              placeholder={
                "flask==3.0.2\nrequests==2.31.0\n# or paste package.json content"
              }
            />
          )}
        </div>
        <label className="field-label">
          Scan schedule
          <select name="schedule" className="input">
            <option>Global schedule</option>
            <option>Every hour</option>
            <option>Every 6 hours</option>
            <option>Daily</option>
            <option>Weekly</option>
            <option>Manual only</option>
          </select>
        </label>
        <p className="rounded-xl border border-theme bg-soft p-4 text-xs text-muted">
          The project is checked against OSV.dev as soon as it is added. This can take a few seconds.
        </p>
        {error && (
          <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3 border-t border-theme pt-5">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving ? (
              <Spinner label="Adding…" />
            ) : (
              <>
                <Plus size={16} /> Add project
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  )
}
