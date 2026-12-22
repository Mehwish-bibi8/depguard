export const severityClass = (severity) =>
  `severity severity-${String(severity).toLowerCase()}`
export const plural = (count, word) =>
  `${count} ${word}${count === 1 ? "" : "s"}`
