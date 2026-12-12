import { test } from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/portfolio.js'

test('portfolio uses the configured 9Router combo and rejects invalid responses', async () => {
  const oldKey = process.env.NINE_ROUTER_API_KEY
  const oldFetch = globalThis.fetch
  process.env.NINE_ROUTER_API_KEY = 'test-key'
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return { ok: false, status: 502 }
  }
  const response = { setHeader() {}, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
  try {
    await handler({ method: 'POST', headers: { 'x-forwarded-for': '9router-test' }, body: { universe: [{ symbol: 'TEST', price: '$10' }], holdings: [] } }, response)
    assert.equal(request.url, 'https://43.134.160.161/v1/chat/completions')
    assert.equal(request.options.headers.Authorization, 'Bearer test-key')
    assert.equal(JSON.parse(request.options.body).model, 'gemin')
    assert.equal(JSON.parse(request.options.body).stream, false)
    assert.equal(response.body.fallback, true)
    assert.equal(response.body.fallbackReason, 'upstream_http_error')
  } finally {
    globalThis.fetch = oldFetch
    if (oldKey === undefined) delete process.env.NINE_ROUTER_API_KEY
    else process.env.NINE_ROUTER_API_KEY = oldKey
  }
})
