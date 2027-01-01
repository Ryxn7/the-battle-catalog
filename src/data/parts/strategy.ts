import type { StrategyFile } from '../types'

/* ── Per-stage wiki strategy (lazy) ─────────────────────────────────────── */

/**
 * Strategy data is ~2.2 MB across 214 sub-chapter files, far too much for the
 * main bundle, and you only ever look at one sub-chapter at a time. Vite turns
 * each into its own chunk, fetched on demand and then cached by the browser.
 */
const strategyFiles = import.meta.glob<{ default: StrategyFile }>(
  '../16.0.0/strategy/*.json',
)

const strategyCache = new Map<string, StrategyFile | null>()

/**
 * Loads one sub-chapter's per-stage strategy, or null if we have none for it.
 * 'failed' means the download did: never remembered, so the next try can work.
 */
export async function loadStrategy(
  subChapterId: string,
): Promise<StrategyFile | null | 'failed'> {
  const cached = strategyCache.get(subChapterId)
  if (cached !== undefined) return cached

  const load = strategyFiles[`../16.0.0/strategy/${subChapterId}.json`]
  if (!load) {
    strategyCache.set(subChapterId, null)
    return null
  }
  try {
    const file = (await load()).default
    strategyCache.set(subChapterId, file)
    return file
  } catch {
    return 'failed'
  }
}
