import test from 'node:test'
import assert from 'node:assert/strict'
import { thesisNavOutcome, thesisDrawdownAlert } from '../src/thesis-nav.js'

const now = Date.parse('2026-12-06T12:00:00Z')
const thesis = { id: 't1', symbol: 'AAPLc', entryPriceValue: 100 }
const asset = { price: '$94', navUpdatedAt: '2026-12-06T11:30:00Z', dataQuality: { nav: true } }

test('thesis outcome and drawdown carry current source freshness', () => {
  const outcome = thesisNavOutcome(thesis, asset, now)
  assert.equal(outcome.change, -6)
  assert.equal(outcome.status, 'current')
  assert.match(outcome.sourceLabel, /Source updated.*NAV fresh/)
  assert.equal(thesisDrawdownAlert(thesis, outcome).severity, 'HIGH')
})

test('delayed or unknown references are labelled on the alert', () => {
  for (const updatedAt of ['2026-12-05T11:30:00Z', '', '2026-12-07T12:00:00Z']) {
    const outcome = thesisNavOutcome(thesis, { ...asset, navUpdatedAt: updatedAt }, now)
    const alert = thesisDrawdownAlert(thesis, outcome)
    assert.equal(alert.severity, 'REVIEW')
    assert.match(alert.detail, /Check for an updated NAV/)
    assert.match(outcome.sourceLabel, /delayed|unavailable|unverified/)
  }
})

test('missing entry or NAV never creates an outcome alert', () => {
  for (const outcome of [thesisNavOutcome({}, asset, now), thesisNavOutcome(thesis, {}, now), thesisNavOutcome(thesis, { ...asset, dataQuality: { nav: false } }, now)]) {
    assert.equal(outcome.change, null)
    assert.equal(thesisDrawdownAlert(thesis, outcome), null)
  }
})
