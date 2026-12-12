import { modelProvider } from '../src/model-provider.js'
import { isBlockedCountry } from './lib/geo.js'
import { checkRateLimit } from './lib/rate-limit.js'
import { dataQualityScore } from '../src/data-quality.js'
import { portfolioInputContext } from '../src/portfolio-context.js'

// Best-effort per-IP limit (in-memory, per serverless instance — see
// api/lib/rate-limit.js). 10 req/min/IP: the Portfolio Agent is a heavy
// call, so it gets the tightest budget (audit C-2).
const RATE_LIMIT = { limit: 10, windowMs: 60_000, keyPrefix: 'portfolio' }

function fallbackPlan(universe, holdings, reason, detail = {}) {
  console.warn('Portfolio Agent fallback', { reason, ...detail })
  const usable = universe.filter((asset) => asset.price !== '—' && asset.dataQuality?.nav !== false)
  const weights = usable.map((asset) => Math.max(1, Number(asset.score || 0)))
  const total = weights.reduce((sum, value) => sum + value, 0) || 1
  const raw = weights.map((weight) => (weight / total) * 100)
  const rounded = raw.map((value) => Math.floor(value))
  let remainder = 100 - rounded.reduce((sum, value) => sum + value, 0)
  raw.map((value, index) => ({ value, index })).sort((left, right) => (right.value - Math.floor(right.value)) - (left.value - Math.floor(left.value))).forEach(({ index }) => { if (remainder > 0) { rounded[index] += 1; remainder -= 1 } })
  const bySymbol = new Map(usable.map((asset, index) => [asset.symbol, rounded[index]]))
  return {
    summary: holdings.length ? 'Fallback rebalance weighted by data availability, not asset risk, because the AI response was unavailable.' : 'Starter allocation weighted by data availability, not asset risk, while the AI response is unavailable.',
    regime: 'Balanced',
    allocations: universe.map((asset) => ({ symbol: asset.symbol, targetPercent: bySymbol.get(asset.symbol) || 0, reason: bySymbol.has(asset.symbol) ? `Weighted from data availability ${asset.score}/100, not investment risk.` : 'No usable NAV reference; kept at 0%.' })),
    actions: ['Review current-vs-target allocation before applying.', 'Keep all positions paper-only; no order was sent.'],
    rebalanceNote: 'Deterministic fallback; rerun the agent when the AI provider is available.',
    confidence: Math.min(35, ...usable.map((asset) => asset.score)),
    source: 'StockLens deterministic fallback',
    paperOnly: true,
    fallback: true,
    fallbackReason: reason,
  }
}

// Model weights that are structurally sound but do not sum to exactly 100
// used to be rejected wholesale as `invalid_allocation`, so a mostly-valid
// plan fell back to the deterministic allocation on most runs. The live
// failure was exactly this: the upstream call succeeds, but the model's
// weights come back rounded (99/101) or fractional (8.5), and the strict
// total === 100 check throws the whole plan away. Rescale near-misses to
// exactly 100 with largest remainder instead. Anything else — unknown or
// missing symbols, out-of-range weights, a total far from 100, or a weight
// on an asset without a usable NAV — is still rejected as invalid.
function normalizeAllocations(allocations, symbols, unavailable) {
  if (!Array.isArray(allocations) || allocations.length !== symbols.size) return null
  const seen = new Set()
  const rounded = []
  for (const item of allocations) {
    // Keep the downstream shape: { symbol, targetPercent, reason }.
    const rawPercent = item?.targetPercent
    if (!symbols.has(item?.symbol) || seen.has(item.symbol)) return null
    if (typeof rawPercent !== 'number' || !Number.isFinite(rawPercent) || rawPercent < 0 || rawPercent > 100) return null
    if (rawPercent > 0 && unavailable.has(item.symbol)) return null
    const targetPercent = Math.round(rawPercent)
    seen.add(item.symbol)
    rounded.push({ symbol: item.symbol, targetPercent, reason: item?.reason })
  }
  const total = rounded.reduce((sum, item) => sum + item.targetPercent, 0)
  if (total < 95 || total > 105) return null
  if (total === 100) return rounded
  console.warn('Portfolio Agent renormalized model weights', { fromTotal: total })
  const scaled = rounded.map((item) => ({ ...item, exact: (item.targetPercent / total) * 100 }))
  const floored = scaled.map((item) => ({ ...item, targetPercent: Math.floor(item.exact) }))
  let remainder = 100 - floored.reduce((sum, item) => sum + item.targetPercent, 0)
  floored
    .map((item, index) => ({ item, frac: scaled[index].exact - Math.floor(scaled[index].exact) }))
    .sort((left, right) => right.frac - left.frac)
    .forEach(({ item }) => { if (remainder > 0) { item.targetPercent += 1; remainder -= 1 } })
  // Drop the internal `exact` helper before returning: downstream spreads
  // these rows into the API response.
  return floored.map(({ symbol, targetPercent, reason }) => ({ symbol, targetPercent, reason }))
}

function historyStats(rows = []) {
  const prices = rows.map((row) => Number(row?.price)).filter((value) => Number.isFinite(value) && value > 0)
  // Collection times are irregular and historical source timestamps are absent.
  // They cannot support a comparable volatility measure or trend interval.
  return { historyCount: prices.length, volatilityPct: null, volatilityStatus: 'insufficient_source_history' }
}

function parseModelJson(content) {
  if (Array.isArray(content)) return parseModelJson(content.map((part) => part?.text || part?.content || '').join(''))
  if (content && typeof content === 'object' && (content.text || content.content)) return parseModelJson(content.text || content.content)
  if (content && typeof content === 'object') return content
  const text = String(content || '').replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim()
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('AI provider returned no JSON object')
  return JSON.parse(text.slice(start, end + 1))
}

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'Method not allowed' })
  // Geo-block enforced from the Vercel IP header, not the self-declared
  // client header (audit C-3). See api/lib/geo.js.
  if (isBlockedCountry(request).blocked) return response.status(451).json({ error: 'Research access is unavailable in the United States.' })
  const rate = checkRateLimit(request, RATE_LIMIT)
  response.setHeader('X-RateLimit-Remaining', String(Math.max(0, rate.remaining)))
  response.setHeader('X-RateLimit-Reset', String(Math.ceil(rate.resetAt / 1000)))
  if (rate.limited) {
    response.setHeader('Retry-After', String(rate.retryAfterSeconds))
    return response.status(429).json({ error: 'Rate limit exceeded. Try again shortly.', retryAfterSeconds: rate.retryAfterSeconds })
  }
  const provider = process.env.NINE_ROUTER_API_KEY
    ? { name: '9Router', key: process.env.NINE_ROUTER_API_KEY, url: 'https://43.134.160.161/v1/chat/completions', model: 'gemin' }
    : modelProvider()
  if (!provider) return response.status(503).json({ error: 'AI provider is not configured.' })

  let safeUniverse = []
  let safeHoldings = []
  let inputContext = null
  let stage = 'input'
  try {
    const input = typeof request.body === 'string' ? JSON.parse(request.body) : request.body
    const universe = Array.isArray(input?.universe) ? input.universe.slice(0, 24) : []
    const holdings = Array.isArray(input?.holdings) ? input.holdings.slice(0, 24) : []
    if (!universe.length) return response.status(400).json({ error: 'Portfolio payload requires a B20 asset universe' })

    // Only the history count goes to the model, never raw NAV points. The frontend sends up to 260
    // points per asset, but they are reduced here before the upstream call,
    // so Vikey tokens stay proportional to the universe size, not its history
    // depth. (This corrects audit note L-10: the payload was already
    // stats-only; the remaining token cut is max_tokens below.)
    const capturedAt = Date.now()
    const histories = universe.map((asset) => Array.isArray(asset.navHistory) ? asset.navHistory.slice(-260) : [])
    const compactUniverse = universe.map((asset, index) => ({
      symbol: String(asset.symbol || '').slice(0, 24),
      name: String(asset.name || asset.symbol || '').slice(0, 80),
      risk: 'Unknown',
      score: dataQualityScore(asset, capturedAt),
      price: String(asset.price || '—').slice(0, 32),
      change: String(asset.change || '—').slice(0, 32),
      volume: String(asset.volume || 'B20 NAV reference').slice(0, 48),
      contractAddress: String(asset.contractAddress || '').slice(0, 50),
      navUpdatedAt: String(asset.navUpdatedAt || '').slice(0, 40),
      totalSupply: Number.isFinite(Number(asset.totalSupply)) ? Number(asset.totalSupply) : null,
      multiplier: Number.isFinite(Number(asset.multiplier)) ? Number(asset.multiplier) : null,
      pausedFeatures: Array.isArray(asset.pausedFeatures) ? asset.pausedFeatures.slice(0, 6) : [],
      dataQuality: asset.dataQuality || {},
      ...historyStats(histories[index]),
    }))
    inputContext = portfolioInputContext(compactUniverse, histories, capturedAt)
    const compactHoldings = holdings.map((item) => ({
      symbol: String(item.symbol || '').slice(0, 24),
      units: Number.isFinite(Number(item.units)) ? Number(item.units) : 0,
      notional: Number.isFinite(Number(item.notional)) ? Number(item.notional) : 0,
    }))
    safeUniverse = compactUniverse
    safeHoldings = compactHoldings

    stage = 'upstream'
    const upstream = await fetch(provider.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${provider.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: provider.model,
        stream: false,
        // Was 2400 + 300/asset (up to 9,600 tokens per call). The expected
        // output is one allocation line per asset plus a summary, but a
        // 13-asset run took ~13s and only succeeded once the response
        // budget was raised, so the first PR's 1800 + 100/asset cap
        // (3,100 tokens at 13 assets) risked truncated JSON -> fallback.
        // 2400 + 200/asset (5,000 at 13 assets, max 7,200 at 24) keeps a
        // real cut versus the original while leaving headroom. Per-call
        // spend stays bounded by the 10 req/min/IP rate limit (audit C-2).
        max_tokens: 2400 + 200 * compactUniverse.length,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'You are StockLens Portfolio Agent. Return only valid JSON with exactly these keys: summary (string), regime (one of Defensive, Balanced, Opportunistic), allocations (one object for every supplied universe symbol, each with symbol, targetPercent integer 0-100, reason string), actions (array of 2 concise strings), rebalanceNote (string), confidence (integer 0-100). Use only supplied B20 NAV/reference, supply, freshness, pause, data quality and current paper holdings. Historical source times are missing; volatility and trends cannot be assessed. Never infer or compare volatility, and do not use the words volatility or volatile anywhere in the response. Describe missing history as unavailable historical data. Target percentages must sum to 100 and must not be equal by default: the score is data availability only and is not investment risk; never label an asset as low-risk, safe, high-risk, or assign asset risk; use observations and data availability, give 0% to assets without a usable NAV, and explain missing history. Keep this educational and paper-only: never recommend live execution, leverage, custody, or guaranteed returns. If holdings are empty, describe a starter allocation. Do not invent news, fundamentals, ownership, or liquidity.'
          },
          { role: 'user', content: JSON.stringify({ universe: compactUniverse, currentPaperHoldings: compactHoldings }) },
        ],
      }),
      // Bound the upstream call so a slow Vikey cannot hang the function
      // into a Vercel timeout (audit C-2). 25s, not 8s: a 13-asset run
      // took ~13s end-to-end, so the original 8s cap would have forced
      // the deterministic fallback on most real runs. vercel.json allows
      // 30s for this route, so 25s leaves room for parsing and return.
      // If the Vercel plan caps maxDuration at 10s (Hobby), the function
      // itself is killed at 10s regardless — the 13s success implies the
      // current deploy allows more; verify on the preview deploy.
      signal: AbortSignal.timeout(25000),
    })
    if (!upstream.ok) {
      return response.status(200).json({ ...fallbackPlan(compactUniverse, compactHoldings, 'upstream_http_error', { status: upstream.status }), inputContext })
    }
    stage = 'response_parse'
    const payload = await upstream.json()
    const content = payload.choices?.[0]?.message?.content
    const result = parseModelJson(content)
    const symbols = new Set(compactUniverse.map((asset) => asset.symbol))
    const rawAllocations = Array.isArray(result?.allocations) ? result.allocations : []
    const unavailable = new Set(compactUniverse.filter((asset) => asset.price === '—' || asset.dataQuality?.nav === false).map((asset) => asset.symbol))
    // Near-miss totals (rounding slips, fractional weights) are rescaled to
    // exactly 100 by normalizeAllocations; only structurally invalid output
    // still falls back.
    const allocations = normalizeAllocations(rawAllocations, symbols, unavailable)
    if (!result?.summary || !Array.isArray(result?.actions) || !allocations) {
      const rawTotal = rawAllocations.reduce((sum, item) => sum + (Number.isFinite(Number(item?.targetPercent)) ? Number(item.targetPercent) : 0), 0)
      return response.status(200).json({ ...fallbackPlan(compactUniverse, compactHoldings, 'invalid_allocation', {
        expectedCount: compactUniverse.length, receivedCount: rawAllocations.length,
        total: Number.isFinite(rawTotal) ? Math.round(rawTotal * 100) / 100 : null,
        unknownSymbols: rawAllocations.filter((item) => !symbols.has(item?.symbol)).length,
        missingSummary: !result?.summary, missingActions: !Array.isArray(result?.actions),
        finishReason: typeof payload.choices?.[0]?.finish_reason === 'string' ? payload.choices[0].finish_reason.slice(0, 32) : null,
      }), inputContext })
    }
    const prose = [result.summary, result.rebalanceNote, ...(result.actions || []), ...allocations.map(item => item.reason)].join(' ')
    if (provider.name !== 'Groq' && /volatil(?:ity|e)/i.test(prose)) return response.status(200).json({ ...fallbackPlan(compactUniverse, compactHoldings, 'unsupported_volatility_claim'), inputContext })
    if (/(?:low(?:er)?|high(?:er)?|moderate|elevated|safe)\s*[- ]?\s*risk|risk\s*(?:is|:|of)?\s*(?:low(?:er)?|high(?:er)?|moderate|elevated)/i.test(prose)) return response.status(200).json({ ...fallbackPlan(compactUniverse, compactHoldings, 'unsupported_risk_claim'), inputContext })
    const confidenceMap = { low: 35, medium: 60, high: 80 }
    const rawConfidence = Number(result.confidence)
    const modelConfidence = Number.isFinite(rawConfidence) ? Math.round(Math.max(0, Math.min(100, rawConfidence <= 1 ? rawConfidence * 100 : rawConfidence))) : (confidenceMap[String(result.confidence || '').toLowerCase()] || 50)
    const selectedScores = allocations.filter(item => item.targetPercent > 0).map(item => compactUniverse.find(asset => asset.symbol === item.symbol)?.score ?? 0)
    const confidence = Math.min(modelConfidence, ...selectedScores)
    const normalizedAllocations = allocations.map((item) => ({
      ...item,
      targetPercent: Math.max(0, Math.min(100, Math.round(Number(item.targetPercent) || 0))),
      reason: String(item.reason || 'AI-weighted from supplied NAV history and data quality.').slice(0, 180),
    }))
    // Treat the model's weights as a proposal; do not present unverified
    // comparisons in generated prose as facts about volatility or risk.
    const groundedAllocations = provider.name === 'Groq' ? normalizedAllocations.map((item) => {
      const asset = compactUniverse.find((row) => row.symbol === item.symbol)
      return { ...item, reason: `Model-proposed weight. Data availability: ${asset?.score ?? 0}/100; asset risk is not assessed.` }
    }) : normalizedAllocations
    const safeCopy = provider.name === 'Groq' ? {
      summary: 'AI-proposed paper allocation based on the supplied market and portfolio data. Review each target before applying.',
      regime: 'Not assessed',
      actions: ['Review the target allocation and data freshness.', 'Apply only to the paper book if the proposed plan suits your research.'],
      rebalanceNote: 'The proposed weights are model-generated; data availability is not an asset-risk rating.',
    } : {}
    response.status(200).json({ ...result, ...safeCopy, allocations: groundedAllocations, confidence, source: `${provider.name} Portfolio Agent`, paperOnly: true, fallback: false, inputContext })
  } catch (error) {
    // If validation never produced a universe (empty/malformed payload), do
    // not answer with an empty 200 "plan" — that bypassed the 400 above
    // (audit M-10).
    if (!safeUniverse.length) return response.status(400).json({ error: 'Portfolio payload requires a B20 asset universe' })
    const reason = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'upstream_timeout' : stage === 'response_parse' ? 'invalid_model_response' : 'upstream_request_error'
    response.status(200).json({ ...fallbackPlan(safeUniverse, safeHoldings, reason), inputContext })
  }
}
