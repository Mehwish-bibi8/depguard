import { useMemo, useState } from "react"
import { useSearchParams } from "react-router"
import { CheckCircle2, ExternalLink, Search, ShieldOff, X } from "lucide-react"
import { Badge, Card, PageSkeleton, StatePanel } from "../components/UI"
import { useApp } from "../context/AppContext"
import { getVulnerabilities, updateVulnerability } from "../services/api"
import { useResource } from "../utils/useResource"

export default function VulnerabilitiesPage() {
  const resource = useResource(() => getVulnerabilities())
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get("q") || "")
  const [severity, setSeverity] = useState("All")
  const [project, setProject] = useState("All")
  const [status, setStatus] = useState("All")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [selected, setSelected] = useState(null)
  const { toast } = useApp()

  const rows = useMemo(
    () =>
      (resource.data || []).filter(
        (item) =>
          `${item.id} ${item.package} ${item.project}`
            .toLowerCase()
            .includes(query.toLowerCase()) &&
          (severity === "All" || item.severity === severity) &&
          (project === "All" || item.project === project) &&
          (status === "All" || item.status === status) &&
          (!from || item.published >= from) &&
          (!to || item.published <= to),
      ),
    [resource.data, query, severity, project, status, from, to],
  )

  if (resource.loading) return <PageSkeleton />
  if (resource.error)
    return (
      <StatePanel
        type="error"
        title="Vulnerabilities unavailable"
        message={resource.error}
        onRetry={resource.retry}
      />
    )

  const updateStatus = async (nextStatus) => {
    try {
      await updateVulnerability(selected.key, nextStatus)
      resource.setData(
        resource.data.map((item) =>
          item.key === selected.key ? { ...item, status: nextStatus } : item,
        ),
      )
      setSelected((item) => ({ ...item, status: nextStatus }))
      toast(
        nextStatus === "Open"
          ? `${selected.id} reopened`
          : `${selected.id} marked as ${nextStatus.toLowerCase()}`,
      )
    } catch (e) {
      toast(e.message, "error")
    }
  }
  const projects = [...new Set(resource.data.map((item) => item.project))]

  return (
    <div className="space-y-5">
      <div>
        <h2 className="page-heading">Vulnerability intelligence</h2>
        <p className="page-subtitle">
          All known issues across every monitored project.
        </p>
      </div>
      <Card className="!p-3">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1.5fr_repeat(5,1fr)]">
          <label className="filter-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search CVE or package…"
            />
          </label>
          <select
            className="select !w-full"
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
            className="select !w-full"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            <option>All</option>
            {projects.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select
            className="select !w-full"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option>All</option>
            <option>Open</option>
            <option>Fixed</option>
            <option>Ignored</option>
          </select>
          <input
            aria-label="Published from"
            title="Published from"
            className="input"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            aria-label="Published to"
            title="Published to"
            className="input"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </Card>
      {!rows.length ? (
        <StatePanel
          title="No vulnerabilities found"
          message="No issues match the selected filters and date range."
        />
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table vulnerability-table">
              <thead>
                <tr>
                  <th>CVE / OSV ID</th>
                  <th>Package</th>
                  <th>Severity</th>
                  <th>CVSS</th>
                  <th>Published</th>
                  <th>Status</th>
                  <th>Project</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr
                    key={item.key}
                    className="cursor-pointer"
                    onClick={() => setSelected(item)}
                  >
                    <td>
                      <b className="font-mono text-cyan-500">{item.id}</b>
                    </td>
                    <td>
                      <b className="font-mono">{item.package}</b>
                      <p>{item.version}</p>
                    </td>
                    <td>
                      <Badge severity={item.severity}>{item.severity}</Badge>
                    </td>
                    <td>
                      <b>{item.cvss ?? "—"}</b>
                    </td>
                    <td>{item.published}</td>
                    <td>
                      <span
                        className={`status-pill status-${item.status.toLowerCase()}`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td>{item.project}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {selected && (
        <>
          <button
            className="drawer-overlay"
            aria-label="Close vulnerability detail"
            onClick={() => setSelected(null)}
          />
          <aside className="detail-drawer">
            <div className="flex items-start justify-between border-b border-theme p-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Vulnerability detail
                </p>
                <h2 className="mt-2 font-mono text-lg font-bold text-cyan-500">
                  {selected.id}
                </h2>
              </div>
              <button className="icon-btn" onClick={() => setSelected(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="space-y-6 overflow-y-auto p-6">
              <div className="flex items-center gap-2">
                <Badge severity={selected.severity}>{selected.severity}</Badge>
                <span
                  className={`status-pill status-${selected.status.toLowerCase()}`}
                >
                  {selected.status}
                </span>
              </div>
              <section>
                <h3 className="drawer-label">Summary</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {selected.summary}
                </p>
              </section>
              <section>
                <div className="flex items-end justify-between">
                  <h3 className="drawer-label">CVSS score</h3>
                  <b className="text-2xl">
                    {selected.cvss ?? "—"}{selected.cvssEstimated ? " (est.)" : ""}
                    <span className="text-xs text-muted"> / 10</span>
                  </b>
                </div>
                <div className="cvss-bar">
                  <span style={{ width: `${(selected.cvss || 0) * 10}%` }} />
                </div>
              </section>
              <div className="grid grid-cols-2 gap-3">
                <div className="drawer-stat">
                  <span>Affected package</span>
                  <b className="font-mono">
                    {selected.package} {selected.version}
                  </b>
                </div>
                <div className="drawer-stat">
                  <span>Fixed version</span>
                  <b className="font-mono text-green-500">{selected.fixed || "No fix released yet"}</b>
                </div>
              </div>
              <section>
                <h3 className="drawer-label">Affected versions</h3>
                <p className="mt-2 rounded-lg bg-soft p-3 font-mono text-xs">
                  {selected.affected}
                </p>
              </section>
              <section>
                <h3 className="drawer-label">References</h3>
                <div className="mt-2 space-y-2">
                  {selected.references.map((link) => (
                    <a
                      className="reference-link"
                      href={link}
                      target="_blank"
                      rel="noreferrer"
                      key={link}
                    >
                      <ExternalLink size={14} />
                      {link}
                    </a>
                  ))}
                </div>
              </section>
            </div>
            <div className="mt-auto flex gap-3 border-t border-theme p-5">
              {selected.status !== "Open" && (
                <button
                  className="btn-secondary flex-1"
                  onClick={() => updateStatus("Open")}
                >
                  Reopen
                </button>
              )}
              <button
                className="btn-secondary flex-1"
                onClick={() => updateStatus("Ignored")}
              >
                <ShieldOff size={15} /> Ignore
              </button>
              <button
                className="btn-primary flex-1"
                onClick={() => updateStatus("Fixed")}
              >
                <CheckCircle2 size={15} /> Mark fixed
              </button>
            </div>
          </aside>
        </>
      )}
    </div>
  )
}
