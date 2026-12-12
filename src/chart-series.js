const RANGE_DAYS = { "1W": 7, "1M": 30, "3M": 90, "1Y": 365 }
export const MAX_CONTINUOUS_GAP_MS = 24 * 60 * 60 * 1000

// X positions and labels must use the same elapsed-time domain.
export function buildChartSeries(history, range, now = Date.now()) {
  const cutoff = now - (RANGE_DAYS[range] || 30) * 864e5
  const rows = (Array.isArray(history) ? history : [])
    .filter(row => Number.isFinite(Number(row.timestamp)) && Number(row.timestamp) >= cutoff && Number(row.timestamp) <= now && Number.isFinite(Number(row.price)) && Number(row.price) > 0)
    .map(row => ({ timestamp: Number(row.timestamp), price: Number(row.price) }))
    .sort((a, b) => a.timestamp - b.timestamp).slice(-260)
  if (rows.length < 2) return { rows, points: "", segments: [], ticks: [], gapCount: 0 }
  const start = rows[0].timestamp, end = rows.at(-1).timestamp
  const values = rows.map(row => row.price)
  const low = Math.min(...values), high = Math.max(...values)
  const padding = Math.max((high - low) * 0.1, high * 0.001, 0.01)
  const bottom = low - padding, scale = high + padding - bottom
  const points = rows.map(row => {
    const ratio = end > start ? (row.timestamp - start) / (end - start) : 0.5
    return { ...row, x: 4 + 720 * ratio, y: 90 - ((row.price - bottom) / scale) * 90 }
  })
  const groups = [[]]
  for (let i = 0; i < points.length; i++) {
    if (i && points[i].timestamp - points[i - 1].timestamp > MAX_CONTINUOUS_GAP_MS) groups.push([])
    groups.at(-1).push(points[i])
  }
  const pair = p => `${p.x.toFixed(1)},${p.y.toFixed(2)}`
  return {
    rows: points,
    points: rows.length >= 3 ? points.map(pair).join(" ") : "",
    segments: rows.length >= 3 ? groups.map(group => group.map(pair).join(" ")) : [],
    ticks: [start, start + (end - start) / 2, end],
    gapCount: groups.length - 1,
  }
}
