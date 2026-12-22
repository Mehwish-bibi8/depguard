export default function StatCard({
  icon: Icon,
  label,
  value,
  detail,
  tone = "cyan",
}) {
  return (
    <div className="card stat-card">
      <div className={`stat-icon tone-${tone}`}>
        <Icon size={19} />
      </div>
      <div className="mt-5 flex items-end justify-between gap-2">
        <div>
          <p className="text-sm text-muted">{label}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
        </div>
        {detail && (
          <span className="mb-1 text-xs font-medium text-muted">{detail}</span>
        )}
      </div>
    </div>
  )
}
