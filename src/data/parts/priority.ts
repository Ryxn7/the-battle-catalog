// Community talent priority scores.
import talentPriorityJson from '../16.0.0/talentPriority.json'
import type { PriorityTier, TalentPriorityFile } from '../types'

export const talentPriorityData = talentPriorityJson as unknown as TalentPriorityFile
export const talentPriorities = talentPriorityData.priorities

export const catHasPriority = (catId: number): boolean =>
  Boolean(talentPriorities[String(catId)])

/** Priority tier for a specific talent of a cat, or null if not curated yet. */
export function talentTier(catId: number, talentName: string): PriorityTier | null {
  return talentPriorities[String(catId)]?.tiers[talentName] ?? null
}

/**
 * Level ceiling the priority list puts on a talent (its "[Lv1 Only]" style
 * notes), or null to take it to max. Stops the optimizer recommending NP the
 * community list explicitly says not to spend.
 */
export function talentCap(catId: number, talentName: string): number | null {
  return talentPriorities[String(catId)]?.caps?.[talentName] ?? null
}

/**
 * Talent names the source bundles with "<&>" for this cat, only worth
 * unlocking as a set. Empty array when the cat has no bundle.
 */
export function talentBundle(catId: number): string[] {
  return talentPriorities[String(catId)]?.bundle ?? []
}

/**
 * The Pin Advisory Team's mean 0-10 score for a talent, or null when the
 * source predates the cat. This, not the tier bucket, is what the upgrade
 * queue ranks on.
 */
export function talentScore(catId: number, talentName: string): number | null {
  return talentPriorities[String(catId)]?.scores?.[talentName] ?? null
}

/** Standard deviation of the team's votes; high means they disagreed. */
export function talentScoreSd(catId: number, talentName: string): number | null {
  return talentPriorities[String(catId)]?.sd?.[talentName] ?? null
}

/** True when the source flags this talent "(*)", its own voters were split. */
export function talentIsControversial(catId: number, talentName: string): boolean {
  return talentPriorities[String(catId)]?.controversial?.includes(talentName) ?? false
}

/** The source's square-bracket note ("4-Crown", "For Aku Realms"), if any. */
export function talentNote(catId: number, talentName: string): string | null {
  return talentPriorities[String(catId)]?.notes?.[talentName] ?? null
}
