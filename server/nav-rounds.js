import { createPublicClient, http, parseAbi } from 'viem'
import { base } from 'viem/chains'
import { isBlockedCountry } from '../api/lib/geo.js'

// Chainlink Base directory, Coinbase tokenized equity proxies (8 decimals).
// https://reference-data-directory.vercel.app/feeds-ethereum-mainnet-base-1.json
const feeds = new Map([
  ['AAPLc', '0x787f13dEa48Db0897CbCDD985de77809D837F988'],
  ['AMZNc', '0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295'],
  ['ANTc', '0xeEDc7412E991a3F2BD693eb2aC7fB0F27d4660dA'],
  ['CRCLc', '0x0231cF2635D1E17bB5c2462cc7504Ba1fBd61f33'],
  ['GOOGLc', '0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2'],
  ['INTCc', '0xAB657C39bac0D5886250D70849e2E3E008F2EECB'],
  ['METAc', '0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D'],
  ['MSFTc', '0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c'],
  ['MSTRc', '0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a'],
  ['NVDAc', '0x04689a41629776563E6822F76f2e57D148d28513'],
  ['SNDKc', '0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA'],
  ['SPCXc', '0x6A634B235903C4ad6376892180d6fF8612e3Fa68'],
  ['TSLAc', '0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4'],
])
const abi = parseAbi([
  'function decimals() view returns (uint8)',
  'function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)',
  'function getRoundData(uint80) view returns (uint80,int256,uint256,uint256,uint80)',
])
const client = createPublicClient({
  chain: base, transport: http(process.env.BASE_MAINNET_RPC_URL || 'https://mainnet.base.org', { retryCount: 0, timeout: 4500 }),
})
const cache = new Map()

async function loadRounds(address) {
  const feed = { address, abi }
  const [decimals, [latest]] = await client.multicall({
    allowFailure: false,
    contracts: ['decimals', 'latestRoundData'].map(functionName => ({ ...feed, functionName })),
  })
  if (decimals !== 8) throw new Error('Unexpected precision')
  // Low 64 bits count rounds within this proxy phase. Never cross phase boundaries.
  const count = Math.min(512, Number(BigInt.asUintN(64, latest)))
  const contracts = Array.from({ length: count }, (_, i) => ({
    ...feed, functionName: 'getRoundData', args: [latest - BigInt(i)],
  }))
  const results = await client.multicall({ contracts, batchSize: 128 * 36 })
  const rows = []
  for (const [i, result] of results.entries()) {
    // Keep only contiguous history ending at the latest round.
    if (result.status !== 'success') break
    const [id, answer, , updatedAt, answeredIn] = result.result
    if (id !== contracts[i].args[0] || answer <= 0n || updatedAt <= 0n || answeredIn < id) break
    const timestamp = Number(updatedAt) * 1000
    if (timestamp > Date.now() || (rows.length && timestamp > rows.at(-1).timestamp)) break
    rows.push({ timestamp, price: Number(answer) / 1e8 })
  }
  if (rows.length < 3) throw new Error('Incomplete feed')
  return rows.reverse()
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'private, no-store')
  if (request.method !== 'GET') return response.status(405).end()
  if (isBlockedCountry(request).blocked) return response.status(451).end()
  const symbol = request.query.symbol
  const address = feeds.get(symbol)
  if (!address) return response.status(404).end()
  let entry = cache.get(symbol)
  if (!entry || entry.expires <= Date.now()) {
    entry = { rows: loadRounds(address), expires: Date.now() + 300000 }
    cache.set(symbol, entry)
  }
  try {
    const rows = await entry.rows
    return response.status(200).json({ symbol, address, rows })
  } catch {
    if (cache.get(symbol) === entry) cache.delete(symbol)
    return response.status(503).json({ error: 'NAV updates unavailable' })
  }
}
