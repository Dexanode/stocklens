import test from 'node:test'
import assert from 'node:assert/strict'
import { portfolioInputContext } from '../api/lib/portfolio-context.js'

const now = Date.parse('2026-12-07T12:00:00Z')
const asset = { symbol: 'AAPLc', price: '$100', navUpdatedAt: '2026-12-07T11:30:00Z', dataQuality: { nav: true }, score: 75, historyCount: 3 }

test('context records model input and collection coverage at capture time', () => {
  const history = [{ price: 100, timestamp: now - 5000 }, { price: 99, timestamp: now - 9000 }, { price: 100 }]
  const result = portfolioInputContext([asset], [history], now)
  assert.equal(result.capturedAt, new Date(now).toISOString())
  assert.equal(result.assets[0].navStatus, 'current')
  assert.equal(result.assets[0].snapshotCount, 3)
  assert.equal(result.assets[0].datedSnapshotCount, 2)
  assert.equal(result.assets[0].snapshotStart, new Date(now - 9000).toISOString())
  assert.equal(result.assets[0].snapshotEnd, new Date(now - 5000).toISOString())
})

test('context distinguishes stale, missing, and unknown NAV', () => {
  const entries = [
    { ...asset, symbol: 'STALE', navUpdatedAt: '2026-12-06T12:00:00Z' },
    { ...asset, symbol: 'MISSING', price: '—', dataQuality: { nav: false } },
    { ...asset, symbol: 'UNKNOWN', navUpdatedAt: '' },
  ]
  assert.deepEqual(portfolioInputContext(entries, [[], [], []], now).assets.map((item) => item.navStatus), ['delayed', 'unavailable', 'unknown'])
})
