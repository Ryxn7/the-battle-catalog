// Gacha pools.
import poolsJson from '../16.0.0/pools.json'
import type { CatData, PoolsFile } from '../types'

export const poolsData = poolsJson as unknown as PoolsFile
export const POOL_ORDER = poolsData.pools
export const poolFor = (catId: number): string | null => poolsData.byCat[String(catId)] ?? null

/**
 * Splits cats into their gacha pools (Tales of the Nekoluga, The Dynamites, …)
 * in canonical order, with anything unassigned collected last under "Other".
 */
export function groupByPool(list: CatData[]): { pool: string; cats: CatData[] }[] {
  const byPool = new Map<string, CatData[]>()
  for (const c of list) {
    const p = poolFor(c.id) ?? 'Other'
    if (!byPool.has(p)) byPool.set(p, [])
    byPool.get(p)!.push(c)
  }
  const out = POOL_ORDER.filter((p) => byPool.has(p)).map((p) => ({ pool: p, cats: byPool.get(p)! }))
  if (byPool.has('Other')) out.push({ pool: 'Other', cats: byPool.get('Other')! })
  return out
}
