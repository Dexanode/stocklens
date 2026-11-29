import test from 'node:test'
import assert from 'node:assert/strict'
import { marketStatusCopy, changeUnavailableCopy } from '../src/market-status-copy.js'

test('freshness copy distinguishes delayed, unknown, and missing NAV', () => {
  const date = '2026-11-28T12:00:00Z'
  assert.match(marketStatusCopy('delayed', date).explanation, /over one hour/)
  assert.match(marketStatusCopy('delayed', date).time, /local time/)
  assert.match(marketStatusCopy('unknown', date).time, /unverified/)
  assert.match(marketStatusCopy('unknown', 'bad timestamp').time, /unavailable/)
  assert.match(marketStatusCopy('unavailable', null).explanation, /No usable NAV/)
  assert.match(marketStatusCopy('current', date).explanation, /not a bid/)
})

test('missing 24h change explains whether NAV itself is available', () => {
  assert.match(changeUnavailableCopy(true), /usable comparison/)
  assert.match(changeUnavailableCopy(false), /NAV reference is unavailable/)
})
