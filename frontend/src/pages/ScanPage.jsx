import { useEffect, useRef, useState } from "react"
import { Check, FileText, Play, Radar, UploadCloud } from "lucide-react"
import { Badge, Card, PageSkeleton, StatePanel } from "../components/UI"
import { useApp } from "../context/AppContext"
import { runOneOffScan } from "../services/api"

const steps = [
  "Parsing file",
  "Querying OSV database",
  "Calculating severity",
  "Done",
]

export default function ScanPage() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState("")
  const [mode, setMode] = useState("upload")
  const [ecosystem, setEcosystem] = useState("Python")
  const [file, setFile] = useState(null)
  const [content, setContent] = useState("")
  const [activeStep, setActiveStep] = useState(-1)
  const [result, setResult] = useState(null)
  const inputRef = useRef()
  const { toast } = useApp()

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 350)
    return () => clearTimeout(timer)
  }, [])

  if (!ready) {
    return <PageSkeleton />
  }
  if (error)
    return (
      <StatePanel
        type="error"
        title="Scanner unavailable"
        message={error}
        onRetry={() => setError("")}
      />
    )

  const scan = async () => {
    if (mode === "upload" && !file)
      return toast("Choose a dependency file first", "error")
    if (mode === "paste" && !content.trim())
      return toast("Paste dependency content first", "error")
    setResult(null)
    setActiveStep(0)
    // Parsing is instant; the longest wait is the OSV.dev lookup on the server.
    const timer = setTimeout(() => setActiveStep(1), 400)
    try {
      const data = await runOneOffScan({ file, content, ecosystem })
      setActiveStep(2)
      await new Promise((resolve) => setTimeout(resolve, 350))
      setActiveStep(3)
      setResult(data)
      const bad = data.dependencies.filter((d) => d.status === "Vulnerable").length
      toast(
        bad
          ? `Scan complete · ${bad} vulnerable package${bad === 1 ? "" : "s"} found`
          : "Scan complete · no known vulnerabilities",
      )
    } catch (scanError) {
      setActiveStep(-1)
      toast(scanError.message, "error")
    } finally {
      clearTimeout(timer)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h2 className="page-heading">Quick dependency scan</h2>
        <p className="page-subtitle">
          Analyze a manifest without creating a project. Nothing is permanently
          stored.
        </p>
      </div>
      <Card>
        <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
          <div>
            <div className="mb-4 flex rounded-lg bg-soft p-1">
              <button
                className={`tab-btn ${mode === "upload" ? "active" : ""}`}
                onClick={() => setMode("upload")}
              >
                Upload file
              </button>
              <button
                className={`tab-btn ${mode === "paste" ? "active" : ""}`}
                onClick={() => setMode("paste")}
              >
                Paste content
              </button>
            </div>
            {mode === "upload" ? (
              <button
                className="dropzone w-full"
                onClick={() => inputRef.current.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  setFile(e.dataTransfer.files[0])
                }}
              >
                <UploadCloud size={29} />
                <b>{file ? file.name : "Drop your dependency file here"}</b>
                <span>
                  {file
                    ? `${Math.ceil(file.size / 1024)} KB · Ready to scan`
                    : "requirements.txt, package.json or package-lock.json · up to 1 MB"}
                </span>
                <input
                  ref={inputRef}
                  hidden
                  type="file"
                  accept=".txt,.json"
                  onChange={(e) => setFile(e.target.files[0])}
                />
              </button>
            ) : (
              <textarea
                className="code-area"
                rows="9"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={"requests==2.19.0\nflask==1.0\npyyaml==5.1"}
              />
            )}
          </div>
          <div className="space-y-5">
            <label className="field-label">
              Ecosystem
              <select
                className="input"
                value={ecosystem}
                onChange={(e) => setEcosystem(e.target.value)}
              >
                <option>Python</option>
                <option>Node</option>
              </select>
            </label>
            <div className="rounded-xl border border-theme bg-soft p-4">
              <p className="text-xs font-semibold">Private by design</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Only package names and versions are checked against OSV.dev.
              </p>
            </div>
            <button
              className="btn-primary h-12 w-full"
              onClick={scan}
              disabled={activeStep >= 0 && activeStep < 3}
            >
              <Play size={17} /> Start scan
            </button>
          </div>
        </div>
        {activeStep >= 0 && (
          <div className="mt-6 border-t border-theme pt-6">
            <div className="mb-3 flex items-center justify-between">
              <b className="text-sm">
                {activeStep === 3 ? "Scan complete" : steps[activeStep]}
              </b>
              <span className="text-xs text-muted">
                {Math.round(((activeStep + 1) / steps.length) * 100)}%
              </span>
            </div>
            <div className="scan-progress">
              <span
                style={{ width: `${((activeStep + 1) / steps.length) * 100}%` }}
              />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-4">
              {steps.map((step, index) => (
                <div
                  key={step}
                  className={`scan-step ${
                    index <= activeStep ? "complete" : ""
                  } ${index === activeStep && activeStep < 3 ? "current" : ""}`}
                >
                  {index < activeStep || activeStep === 3 ? (
                    <Check size={14} />
                  ) : index === activeStep ? (
                    <Radar className="animate-spin" size={14} />
                  ) : (
                    <span>{index + 1}</span>
                  )}
                  {step}
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
      {result && (
        <div className="space-y-5">
          {result.warnings?.length > 0 && (
            <div className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-4 text-xs text-yellow-200">
              <b className="mb-1 block">Notes about your file</b>
              <ul className="list-disc space-y-1 pl-5">
                {result.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Object.entries(result.counts).map(([name, value]) => (
              <Card key={name} className="!p-4">
                <Badge severity={name}>{name}</Badge>
                <b className="mt-3 block text-2xl">{value}</b>
                <span className="text-[11px] text-muted">packages</span>
              </Card>
            ))}
          </div>
          <Card className="!p-0 overflow-hidden">
            <div className="flex items-center justify-between border-b border-theme p-5">
              <div>
                <h3 className="font-semibold">Scan results</h3>
                <p className="mt-1 text-xs text-muted">
                  {result.scanned} dependencies analyzed in {result.duration}
                </p>
              </div>
              <FileText className="text-cyan-500" size={20} />
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Installed</th>
                    <th>Status</th>
                    <th>Severity</th>
                    <th>Known issues</th>
                    <th>Recommended fix</th>
                  </tr>
                </thead>
                <tbody>
                  {result.dependencies.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <b className="font-mono">{item.package}</b>
                      </td>
                      <td className="font-mono">{item.version}</td>
                      <td>{item.status}</td>
                      <td>
                        <Badge severity={item.severity}>{item.severity}</Badge>
                      </td>
                      <td className="font-mono text-xs">{item.vulnerabilities.length ? item.vulnerabilities.map((v) => v.id).join(", ") : "—"}</td>
                      <td className="font-mono text-green-500">
                        {item.fixed
                          ? `Upgrade to ${item.fixed}`
                          : item.status === "Vulnerable"
                            ? "No fix released yet"
                            : "No action needed"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
