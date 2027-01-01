// Talents and Ultra Talents per cat.
import talentsJson from '../16.0.0/talents.json'
import ultraTalentsJson from '../16.0.0/ultraTalents.json'
import type { TalentData, TalentMap } from '../types'

export const talentsByCat = talentsJson as unknown as TalentMap
export const ultraTalentsByCat = ultraTalentsJson as unknown as TalentMap

export const talentsFor = (catId: number): TalentData[] => talentsByCat[String(catId)] ?? []
export const ultraTalentsFor = (catId: number): TalentData[] => ultraTalentsByCat[String(catId)] ?? []
export const hasTalents = (catId: number): boolean =>
  Boolean(talentsByCat[String(catId)] || ultraTalentsByCat[String(catId)])

/**
 * Talent completion for one cat given a map of talent_id -> current level.
 * Sums current vs max levels across regular + Ultra talents. Returns null
 * when the cat has no talent data (so the UI can omit the metric entirely).
 */
export function talentCompletion(
  catId: number,
  levels: (talentId: number) => number,
): { current: number; max: number; pct: number } | null {
  const all = [...talentsFor(catId), ...ultraTalentsFor(catId)]
  if (all.length === 0) return null
  let current = 0
  let max = 0
  for (const t of all) {
    current += Math.min(levels(t.id), t.maxLevel)
    max += t.maxLevel
  }
  return { current, max, pct: max ? (current / max) * 100 : 0 }
}
