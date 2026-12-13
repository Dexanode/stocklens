import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildChartSeries } from '../src/chart-series.js'
test('ticks share the actual time domain and long gaps split the plotted line', () => {
  const now = Date.UTC(2026, 11, 12)
  const rows = [
    { timestamp: now - 10 * 864e5, price: 100 },
    { timestamp: now - 9.9 * 864e5, price: 101 },
    { timestamp: now - 9.8 * 864e5, price: 102 },
    { timestamp: now, price: 110 },
  ]
  const series = buildChartSeries(rows, '1M', now)
  assert.equal(series.ticks[1], now - 5 * 864e5)
  assert.equal(series.segments.length, 2)
  assert.equal(series.gapCount, 1)
  assert.equal(series.rows[0].x, 4)
  assert.equal(series.rows.at(-1).x, 724)
})
test('filters invalid and future data and does not invent a trend for two snapshots', () => {
  const now = 2000000000000
  const series = buildChartSeries([{ timestamp: now + 1, price: 5 }, { timestamp: now - 1000, price: 1 }, { timestamp: now, price: 2 }, { timestamp: now, price: -1 }], '1W', now)
  assert.equal(series.rows.length, 2)
  assert.equal(series.points, '')
})

test('keeps early Base feed rounds for the axis and candle range', () => {
  const now = Date.UTC(2026, 11, 12)
  const rows = Array.from({ length: 512 }, (_, i) => ({
    timestamp: now - (511 - i) * 3600000,
    price: i === 0 ? 95 : 101,
  }))
  const month = buildChartSeries(rows, '1M', now)
  assert.equal(month.rows.length, 512)
  assert.equal(month.ticks[0], rows[0].timestamp)
  assert.equal(month.rows[0].price, 95)
  assert.equal(buildChartSeries(rows, '1W', now).rows.length, 169)
})
