export default function ScoreGauge({ score, size = 48 }) {
  const color =
    score >= 90
      ? "#22C55E"
      : score >= 70
        ? "#EAB308"
        : score >= 50
          ? "#F97316"
          : "#EF4444"
  return (
    <div
      className="score-gauge"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(${color} ${score * 3.6}deg, var(--track) 0deg)`,
      }}
    >
      <div className="score-inner" style={{ inset: size > 55 ? 6 : 5 }}>
        <span style={{ fontSize: size > 55 ? 15 : 11 }}>{score}</span>
      </div>
    </div>
  )
}
