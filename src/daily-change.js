// Daily change for a B20 reference NAV against the previous session close.
// Coinbase's tokenized-stocks payload no longer includes a 24h field, and the
// public brokerage candles endpoint does not serve these equities, so the
// comparison close comes from the underlying's published session quote.

const CHANGE_TEXT = /^[+-]?\d+(?:\.\d+)?%$/

// True when `value` is a usable percent string such as "+1.25%" or "-0.50%".
export function isDisplayedChange(value) {
  return CHANGE_TEXT.test(String(value ?? '').trim())
}

// Prior session close implied by a latest price and its published session change.
// changePercent is a percent (1.5 means +1.5%), not a fraction.
export function previousCloseFromQuote(price, changePercent) {
  const latest = Number(price)
  const percent = Number(changePercent)
  if (!Number.isFinite(latest) || latest <= 0 || !Number.isFinite(percent) || percent <= -100) return null
  const previous = latest / (1 + percent / 100)
  return Number.isFinite(previous) && previous > 0 ? previous : null
}

// Percent change of the token NAV versus the previous underlying close.
// `multiplier` converts token NAV into underlying-share space (Coinbase's
// share-to-token ratio). A missing multiplier is 1. Moves beyond 100% are
// rejected so a bad ticker join cannot be shown as a price change.
export function dailyChangePercent(nav, previousClose, multiplier) {
  const price = Number(nav)
  const previous = Number(previousClose)
  const scale = multiplier === undefined || multiplier === null || multiplier === '' ? 1 : Number(multiplier)
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(previous) || previous <= 0) return null
  if (!Number.isFinite(scale) || scale <= 0) return null
  const percent = ((price / scale - previous) / previous) * 100
  if (!Number.isFinite(percent) || Math.abs(percent) > 100) return null
  return percent
}

export function formatDailyChange(percent) {
  if (!Number.isFinite(percent)) return null
  const rounded = Math.round(percent * 100) / 100
  const value = Object.is(rounded, -0) ? 0 : rounded
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`
}
