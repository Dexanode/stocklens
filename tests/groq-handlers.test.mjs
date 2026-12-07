import test from 'node:test'
import assert from 'node:assert/strict'
import risk from '../api/risk.js'
import portfolio from '../api/portfolio.js'

const asset = { symbol: 'TESTc', price: '$100', change: 'N/A', navUpdatedAt: new Date().toISOString(), dataQuality: { nav:true, history:false, change:false } }
const result = (body) => ({ ok:true, json:async()=>({ choices:[{message:{content:JSON.stringify(body)}}] }) })
async function call(fn, body, mock) {
  const oldKey=process.env.GROQ_API_KEY, oldFetch=globalThis.fetch
  process.env.GROQ_API_KEY='test-only'
  globalThis.fetch=async (url, opts)=>{ assert.equal(url,'https://api.groq.com/openai/v1/chat/completions'); assert.equal(JSON.parse(opts.body).model,'openai/gpt-oss-20b'); return mock() }
  const res={setHeader(){},status(code){this.code=code;return this},json(value){this.body=value;return this}}
  try { await fn({method:'POST',headers:{},body},res); return res }
  finally { globalThis.fetch=oldFetch; if(oldKey===undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY=oldKey }
}
test('Groq research source is attributed accurately', async()=>{
  const res=await call(risk,{asset},()=>result({summary:'Data is limited.',bull:'NAV available.',bear:'No history.',confidence:40,catalysts:[],risks:[]}))
  assert.equal(res.body.fallback,false); assert.equal(res.body.source,'Groq Research AI')
})
test('Groq portfolio remains validated and paper only', async()=>{
  const res=await call(portfolio,{universe:[asset],holdings:[]},()=>result({summary:'Example allocation',actions:[],allocations:[{symbol:'TESTc',targetPercent:100,reason:'NAV available'}],confidence:40,inputContext:{assets:[{price:'fake'}]}}))
  assert.equal(res.body.fallback,false); assert.equal(res.body.source,'Groq Portfolio Agent'); assert.equal(res.body.paperOnly,true)
  assert.equal(res.body.inputContext.assets[0].price,'$100')
  assert.equal(res.body.inputContext.assets[0].navStatus,'current')
})
test('fallback plan retains the exact inputs it used', async()=>{
  const res=await call(portfolio,{universe:[asset],holdings:[]},()=>({ok:false,status:503}))
  assert.equal(res.body.fallback,true)
  assert.equal(res.body.inputContext.assets[0].symbol,'TESTc')
  assert.equal(res.body.inputContext.assets[0].price,'$100')
})
test('Groq generated prose cannot invent volatility comparisons in plan explanations', async()=>{
  const res=await call(portfolio,{universe:[asset],holdings:[]},()=>result({summary:'Lowest volatility.',rebalanceNote:'Lowest volatility.',regime:'Opportunistic',actions:['Lowest volatility.'],allocations:[{symbol:'TESTc',targetPercent:100,reason:'Lowest volatility.'}],confidence:40}))
  assert.equal(res.body.fallback,false)
  assert.doesNotMatch(JSON.stringify(res.body), /lowest volatility/i)
  assert.match(res.body.allocations[0].reason,/Data availability:/)
  assert.equal(res.body.regime,'Not assessed')
})
test('portfolio never supplies unreliable snapshot volatility to the model', async()=>{
  const oldKey = process.env.GROQ_API_KEY, oldFetch = globalThis.fetch
  process.env.GROQ_API_KEY = 'test-only'
  let modelInput
  globalThis.fetch = async (_url, options) => {
    modelInput = JSON.parse(JSON.parse(options.body).messages[1].content)
    return result({summary:'Example allocation',actions:[],allocations:[{symbol:'TESTc',targetPercent:100,reason:'NAV available'}],confidence:40})
  }
  const res={setHeader(){},status(code){this.code=code;return this},json(value){this.body=value;return this}}
  try {
    const navHistory = [100, 100, 95, 95].map((price, i) => ({price, timestamp: 1000 + i * 1000}))
    await portfolio({method:'POST',headers:{},body:{universe:[{...asset, navHistory, volatility: 0.01}],holdings:[]}},res)
    assert.equal(res.body.fallback, false)
    assert.equal(modelInput.universe[0].volatilityPct, null)
    assert.equal(modelInput.universe[0].volatilityStatus, 'insufficient_source_history')
    assert.equal('historyChangePct' in modelInput.universe[0], false)
  } finally { globalThis.fetch=oldFetch; if(oldKey===undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY=oldKey }
})
