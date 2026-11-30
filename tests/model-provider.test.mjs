import test from 'node:test'
import assert from 'node:assert/strict'
import { modelProvider } from '../api/lib/model-provider.js'

test('selects the explicitly configured Groq provider; retains Vikey compatibility', () => {
  assert.equal(modelProvider({}), null)
  assert.deepEqual(modelProvider({ VIKEY_API_KEY: 'v' }), { name: 'Vikey', key: 'v', url: 'https://api-plan.vikey.ai/v1/chat/completions', model: 'vikey/plan' })
  assert.deepEqual(modelProvider({ VIKEY_API_KEY: 'v', GROQ_API_KEY: 'g' }), { name: 'Groq', key: 'g', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-20b' })
})
