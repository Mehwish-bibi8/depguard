import { Radar, ShieldCheck } from "lucide-react"

export default function Logo({ compact = false }) {
  return (
    <div className="flex items-center gap-3">
      <div className="logo-mark">
        <ShieldCheck size={22} />
        <Radar className="logo-radar" size={12} />
      </div>
      {!compact && (
        <div>
          <div className="font-bold leading-none tracking-tight text-main">
            Dep<span className="text-cyan-400">Guard</span>
          </div>
          <div className="mt-1 text-[9px] font-semibold uppercase tracking-[.18em] text-muted">
            Dependency security
          </div>
        </div>
      )}
    </div>
  )
}
