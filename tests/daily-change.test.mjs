import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dailyChangePercent, formatDailyChange, isDisplayedChange, previousCloseFromQuote } from '../src/daily-change.js'
import { loadPreviousCloses, resetPreviousCloseCache, underlyingTicker } from '../src/previous-closes.js'
import market from '../api/market.js'

function response() {
  return { setHeader() {}, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
}

function spark(symbol, price, changePercent) {
  return { symbol, response: [{ meta: { regularMarketPrice: price, regularMarketChangePercent: changePercent } }] }
}

test('daily change is current NAV versus the previous session close', () => {
  const previous = previousCloseFromQuote(338.65, -0.814)
  assert.ok(Math.abs(previous - 341.43) < 0.02)
  assert.equal(formatDailyChange(dailyChangePercent(339.64321883, previous, 1.0005003893019802)), '-0.57%')
  assert.equal(formatDailyChange(dailyChangePercent(689.84, 85.43, 8)), '+0.94%')
  assert.equal(formatDailyChange(dailyChangePercent(110, 100, 1)), '+10.00%')
  assert.equal(formatDailyChange(dailyChangePercent(90, 100, 1)), '-10.00%')
  assert.equal(formatDailyChange(0), '0.00%')
  assert.equal(underlyingTicker('GOOGLc'), 'GOOGL')
  assert.equal(underlyingTicker('SPCXc'), 'SPCX')
  assert.equal(underlyingTicker('AAPL'), null)
})

test('missing comparison is an em dash, never a zero or N/A', () => {
  assert.equal(dailyChangePercent(100, null, 1), null)
  assert.equal(dailyChangePercent(100, 0, 1), null)
  assert.equal(dailyChangePercent(100, 10, 0), null)
  assert.equal(formatDailyChange(dailyChangePercent(800, 85, 1)), null)
  assert.equal(formatDailyChange(null), null)
  assert.equal(previousCloseFromQuote(100, -100), null)
  assert.equal(isDisplayedChange('N/A'), false)
  assert.equal(isDisplayedChange('—'), false)
  assert.equal(isDisplayedChange(''), false)
  assert.equal(isDisplayedChange('+1.25%'), true)
  assert.equal(isDisplayedChange('-0.57%'), true)
})

test('market route uses one cached close lookup and a dash when the quote is missing', async () => {
  const oldFetch = globalThis.fetch
  resetPreviousCloseCache()
  let yahoo = 0
  const tokens = [
    { symbol: 'AAPLc', contract_address: '0xabc', nav_price: '110', multiplier: 1, price_change_24h: null },
    { symbol: 'SNDKc', contract_address: '0xdef', nav_price: '800', multiplier: 8, price_change_24h: null },
    { symbol: 'MSFTc', contract_address: '0x123', nav_price: '50', multiplier: 1, price_change_24h: 1.5 },
    { symbol: 'ZZZZc', contract_address: '0x999', nav_price: '10', multiplier: 1 },
  ]
  globalThis.fetch = async (url) => {
    const href = String(url)
    if (href.includes('finance.yahoo.com')) {
      yahoo += 1
      const symbols = new URL(href).searchParams.get('symbols').split(',')
      return {
        ok: true,
        json: async () => ({
          spark: {
            result: symbols.filter((symbol) => symbol !== 'ZZZZ').map((symbol) => (
              symbol === 'SNDK' ? spark('SNDK', 100, 0) : spark('AAPL', 100, 0)
            )),
          },
        }),
      }
    }
    return { ok: true, json: async () => ({ tokens }) }
  }
  try {
    const first = response()
    await market({ headers: {} }, first)
    assert.equal(first.body.data.AAPLc.change, '+10.00%')
    assert.equal(first.body.data.AAPLc.changeBasis, 'previous_close')
    assert.equal(first.body.data.AAPLc.dataQuality.change, true)
    assert.equal(first.body.data.SNDKc.change, '0.00%')
    assert.equal(first.body.data.MSFTc.change, '+1.50%')
    assert.equal(first.body.data.MSFTc.changeBasis, '24h')
    assert.equal(first.body.data.ZZZZc.change, '—')
    assert.equal(first.body.data.ZZZZc.dataQuality.change, false)
    assert.equal(yahoo, 1)
    const second = response()
    await market({ headers: {} }, second)
    assert.equal(second.body.data.AAPLc.change, '+10.00%')
    assert.equal(yahoo, 1)
  } finally {
    globalThis.fetch = oldFetch
    resetPreviousCloseCache()
  }
})

test('previous closes are fetched in batches of 20 and a failed read is not repeated immediately', async () => {
  resetPreviousCloseCache()
  const tickers = Array.from({ length: 21 }, (_, index) => `T${index}`)
  let calls = 0
  await loadPreviousCloses(tickers, async (url) => {
    calls += 1
    const symbols = new URL(String(url)).searchParams.get('symbols').split(',')
    assert.ok(symbols.length <= 20)
    return { ok: true, json: async () => ({ spark: { result: symbols.map((symbol) => spark(symbol, 10, 0)) } }) }
  })
  assert.equal(calls, 2)
  const again = await loadPreviousCloses(tickers, async () => { calls += 1; throw new Error('should be cached') })
  assert.equal(again.get('T0'), 10)
  assert.equal(calls, 2)

  resetPreviousCloseCache()
  let failed = 0
  const down = async () => { failed += 1; throw new Error('down') }
  const first = await loadPreviousCloses(['AAPL'], down)
  const second = await loadPreviousCloses(['AAPL'], down)
  assert.equal(first.get('AAPL'), null)
  assert.equal(second.get('AAPL'), null)
  assert.equal(failed, 1)
  resetPreviousCloseCache()
})
