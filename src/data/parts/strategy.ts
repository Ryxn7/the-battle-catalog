import { PART, parts } from 'virtual:strategy'
import type { StrategyStage } from '../types'

/* ── Per-stage wiki strategy (lazy) ─────────────────────────────────────── */

/**
 * Strategy data is ~4 MB across 232 sub-chapters, far too much for the main
 * bundle, and you only ever look at one stage at a time. Each part, ten stages
 * of one sub-chapter, is its own download, fetched on demand and then cached by
 * the browser (see scripts/data-plugin.ts).
 */
const loaded = new Map<string, StrategyStage[]>()

async function loadPart(subChapterId: string, part: number): Promise<StrategyStage[]> {
  const key = `${subChapterId}/${part}`
  const known = loaded.get(key)
  if (known) return known
  const stages = (await parts[subChapterId]?.[part]?.())?.default ?? []
  loaded.set(key, stages)
  return stages
}

/**
 * One stage's strategy, or null if there is none. 'failed' means the download
 * did: never remembered, so the next try can work.
 */
export async function loadStrategy(
  subChapterId: string,
  stage: number,
): Promise<StrategyStage | null | 'failed'> {
  try {
    const stages = await loadPart(subChapterId, Math.floor(stage / PART))
    return stages.find((s) => s.index === stage) ?? null
  } catch {
    return 'failed'
  }
}

/** Downloads the rest of a sub-chapter, so its other stages open at once. */
export async function loadRestOfStrategy(subChapterId: string): Promise<void> {
  for (let i = 0; i < (parts[subChapterId]?.length ?? 0); i++) {
    await loadPart(subChapterId, i).catch(() => {})
  }
}

/** The stage's strategy if it is already here, to show it without a loading line. */
export const strategyNow = (subChapterId: string, stage: number): StrategyStage | null | undefined => {
  const stages = loaded.get(`${subChapterId}/${Math.floor(stage / PART)}`)
  return stages && (stages.find((s) => s.index === stage) ?? null)
}
