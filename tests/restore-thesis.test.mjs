import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addSharedThesis } from '../src/restore-thesis.js'
test('restoring a shared thesis preserves existing entries and prevents duplicates', () => {
  const existing = { id: 'th_intc', symbol: 'INTCc', title: 'Intel' }
  const incoming = { id: 'th_nvda', symbol: 'NVDAc', title: 'Nvidia' }
  const same = (a, b) => a.symbol === b.symbol && a.title === b.title
  const result = addSharedThesis([existing], incoming, same)
  assert.deepEqual(result, [incoming, existing])
  assert.equal(addSharedThesis(result, incoming, same), result)
  assert.equal(addSharedThesis(result, { ...incoming, id: 'other' }, same), result)
})
