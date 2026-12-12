import { previousCloseFromQuote } from '../../src/daily-change.js'

// One batched read of prior-session closes for the B20 underlyings.
// Coinbase's public product candles endpoint does not list these equities
// (AAPL-USD and the token symbols 404), so the previous close is taken from
// the underlying's published session quote. Yahoo's spark endpoint accepts
// at most 20 symbols per call; chunks run together and the map is reused so
// /api/market does not fan out once per symbol on every request.

const SPARK = 'https://query1.finance.yahoo.com/v7/finance/spark'
const CHUNK = 20
const TTL_MS = 15 * 60 * 1000
const FAIL_TTL_MS = 60 * 1000

let cache = { expires: 0, closes: new Map() }

export function resetPreviousCloseCache() {
  cache = { expires: 0, closes: new Map() }
}

// AAPLc -> AAPL, GOOGLc -> GOOGL, SPCXc -> SPCX. Symbols that are not a
// tokenized "c" suffix are left unmapped.
export function underlyingTicker(symbol) {
  const text = String(symbol || '')
  if (!text.endsWith('c') || text.length < 2) return null
  return text.slice(0, -1)
}

function chunksOf(items, size) {
  const chunks = []
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size))
  return chunks
}

async function fetchChunk(tickers, fetchImpl) {
  const url = `${SPARK}?symbols=${tickers.map((ticker) => encodeURIComponent(ticker)).join(',')}&range=5d&interval=1d`
  const result = await fetchImpl(url, {
    headers: { 'user-agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(8000),
  })
  if (!result.ok) throw new Error(`previous_close_${result.status}`)
  const payload = await result.json()
  const closes = new Map()
  for (const row of payload?.spark?.result || []) {
    const meta = row?.response?.[0]?.meta
    if (!row?.symbol) continue
    closes.set(String(row.symbol), previousCloseFromQuote(meta?.regularMarketPrice, meta?.regularMarketChangePercent))
  }
  for (const ticker of tickers) if (!closes.has(ticker)) closes.set(ticker, null)
  return closes
}

// Map of underlying ticker -> previous session close (or null when that
// ticker had no usable quote). A failed read keeps the last good map and
// retries after a short delay instead of on every market request.
export async function loadPreviousCloses(tickers, fetchImpl = globalThis.fetch) {
  const needed = [...new Set(tickers.filter(Boolean))]
  const now = Date.now()
  if (!needed.length) return cache.closes
  if (cache.expires > now && needed.every((ticker) => cache.closes.has(ticker))) return cache.closes
  const merged = new Map(cache.expires > now ? cache.closes : [])
  const settled = await Promise.allSettled(chunksOf(needed, CHUNK).map((chunk) => fetchChunk(chunk, fetchImpl)))
  let gotAny = false
  for (const part of settled) {
    if (part.status !== 'fulfilled') continue
    gotAny = true
    for (const [ticker, close] of part.value) merged.set(ticker, close)
  }
  if (!gotAny) {
    for (const ticker of needed) if (!merged.has(ticker)) merged.set(ticker, null)
    cache = { expires: now + FAIL_TTL_MS, closes: merged }
  } else {
    for (const ticker of needed) if (!merged.has(ticker)) merged.set(ticker, null)
    const complete = settled.every((part) => part.status === 'fulfilled')
    cache = { expires: now + (complete ? TTL_MS : FAIL_TTL_MS), closes: merged }
  }
  return cache.closes
}
