import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  LoaderCircle,
  RotateCcw,
  X,
} from "lucide-react"

export function Card({ children, className = "" }) {
  return <section className={`card ${className}`}>{children}</section>
}

export function Badge({ children, severity = "Safe" }) {
  return (
    <span className={`severity severity-${severity.toLowerCase()}`}>
      <span className="severity-dot" />
      {children}
    </span>
  )
}

export function PageSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="skeleton h-32" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="skeleton h-80" />
        <div className="skeleton h-80" />
      </div>
      <div className="skeleton h-60" />
    </div>
  )
}

export function StatePanel({ type = "empty", title, message, onRetry }) {
  const Icon = type === "error" ? AlertCircle : Inbox
  return (
    <Card className="flex min-h-72 flex-col items-center justify-center text-center">
      <div
        className={`state-icon ${
          type === "error" ? "text-red-400" : "text-cyan-400"
        }`}
      >
        <Icon size={25} />
      </div>
      <h3 className="mt-4 font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>
      {onRetry && (
        <button className="btn-secondary mt-5" onClick={onRetry}>
          <RotateCcw size={15} /> Retry
        </button>
      )}
    </Card>
  )
}

export function Modal({ open, title, children, onClose, wide = false }) {
  if (!open) return null
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className={`modal ${wide ? "max-w-2xl" : "max-w-lg"}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-theme px-6 py-5">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Spinner({ label = "Working…" }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LoaderCircle className="animate-spin" size={16} />
      {label}
    </span>
  )
}

export function Toasts({ items }) {
  return (
    <div className="toast-stack">
      {items.map((item) => (
        <div key={item.id} className={`toast ${item.type}`}>
          {item.type === "error" ? (
            <AlertCircle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  )
}
