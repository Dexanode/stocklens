import { navFreshness } from '../../src/market-freshness.js'

// Coverage is collection-time metadata for display; it is not passed to the model.
export function portfolioInputContext(universe, histories, now) {
  return {
    capturedAt: new Date(now).toISOString(),
    assets: universe.map((asset, index) => {
      const dates = (histories[index] || [])
        .filter((row) => Number.isFinite(Number(row?.price)) && Number(row.price) > 0)
        .map((row) => Number(row?.timestamp))
        .filter((timestamp) => Number.isFinite(timestamp) && timestamp > 0 && timestamp <= now)
        .sort((left, right) => left - right)
      return {
        symbol: asset.symbol,
        price: asset.price,
        navUpdatedAt: asset.navUpdatedAt || null,
        navStatus: navFreshness(asset, now),
        score: asset.score,
        snapshotCount: asset.historyCount,
        datedSnapshotCount: dates.length,
        snapshotStart: dates.length ? new Date(dates[0]).toISOString() : null,
        snapshotEnd: dates.length ? new Date(dates.at(-1)).toISOString() : null,
      }
    }),
  }
}
