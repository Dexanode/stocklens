// Keep provider selection and credentials on the server. Groq takes precedence
// only when explicitly configured; existing Vikey deployments remain unchanged.
export function modelProvider(env = process.env) {
  if (env.GROQ_API_KEY) return { name: 'Groq', key: env.GROQ_API_KEY, url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-20b' }
  if (env.VIKEY_API_KEY) return { name: 'Vikey', key: env.VIKEY_API_KEY, url: 'https://api-plan.vikey.ai/v1/chat/completions', model: 'vikey/plan' }
  return null
}
