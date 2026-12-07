import { navFreshness } from './market-freshness.js'

function positivePrice(value) {
  const number = Number(String(value ?? '').replace(/[$,]/g, ''))
  return Number.isFinite(number) && number > 0 ? number : null
}

export function thesisNavOutcome(thesis, asset, now = Date.now()) {
  const entry = positivePrice(thesis?.entryPriceValue ?? thesis?.entryPrice)
  const current = positivePrice(asset?.price)
  const status = navFreshness(asset, now)
  const change = entry && current && status !== 'unavailable' ? ((current - entry) / entry) * 100 : null
  const parsed = Date.parse(asset?.navUpdatedAt || '')
  const sourceTime = Number.isFinite(parsed) ? new Date(parsed).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : null
  const sourceLabel = status === 'unavailable' ? 'NAV unavailable' : status === 'unknown'
    ? (sourceTime ? `Source time unverified: ${sourceTime}` : 'Source time unavailable')
    : `Source updated ${sourceTime} · NAV ${status === 'current' ? 'fresh' : 'delayed'}`
  return { entry, current: status === 'unavailable' ? null : current, change, status, sourceLabel }
}

export function thesisDrawdownAlert(thesis, outcome) {
  if (outcome.change === null || outcome.change > -5) return null
  const delayed = outcome.status !== 'current'
  return {
    id: `${thesis.id}-drawdown`, symbol: thesis.symbol, severity: delayed ? 'REVIEW' : 'HIGH',
    title: delayed ? 'Reference NAV below thesis threshold' : 'NAV below thesis threshold',
    detail: `${outcome.change.toFixed(2)}% since entry based on reference NAV. ${outcome.sourceLabel}.${delayed ? ' Check for an updated NAV before acting.' : ''} Entry NAV source time was not recorded.`,
  }
}
