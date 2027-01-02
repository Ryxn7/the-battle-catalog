import tierListJson from '../16.0.0/tierList.json'
import type { TierListFile, TierPlacement, TierRank } from '../types'

/* ── Uber/Legend tier list (xskull, via scripts/fetch-tier-data.mjs) ─────── */

export const tierListData = tierListJson as unknown as TierListFile
export const tierPlacements = tierListData.placements
/** Tier labels best → worst; index === strength rank (lower = stronger). */
export const TIER_LIST_ORDER = tierListData.tierOrder

/** A cat's tier-list placement, or undefined if it isn't on the list. */
export const tierFor = (catId: number): TierPlacement | undefined =>
  tierPlacements[String(catId)]

const tierIndex = (t: TierRank | null): number =>
  t == null ? Number.MAX_SAFE_INTEGER : TIER_LIST_ORDER.indexOf(t)

/** Lower = stronger; returns MAX for cats not on the list (sorts last). */
export const tierRankValue = (t: TierRank | null): number => tierIndex(t)

/**
 * Convex worth of a tier placement, for comparing how far an investment moves a
 * cat. Tier *steps* are not equal: A → S buys far more than E- → D, even though
 * both are "one step". Squaring the distance from the bottom of the list keeps
 * a big jump into low tiers (Coppermine F → A) from outranking a smaller jump
 * into the top ones. Returns 0 for cats that aren't on the list.
 */
export function tierValue(t: TierRank | null): number {
  const i = tierIndex(t)
  if (i === Number.MAX_SAFE_INTEGER || i < 0) return 0
  return (TIER_LIST_ORDER.length - i) ** 2
}

/** How many tier steps apart two placements are (positive = `to` is better). */
export function tierStepsGained(from: TierRank | null, to: TierRank | null): number {
  if (from == null || to == null) return 0
  const [a, b] = [tierIndex(from), tierIndex(to)]
  if (a === Number.MAX_SAFE_INTEGER || b === Number.MAX_SAFE_INTEGER) return 0
  return a - b
}

/** Top-of-list tiers that justify spending a Platinum/Legend Ticket (SSS/SS/S+). */
export const TICKET_WORTHY_TIERS: ReadonlySet<TierRank> = new Set<TierRank>([
  'SSS',
  'SS',
  'S+',
])

/**
 * Whether a cat is worth a scarce ticket. `useBest` counts its Ultra Form /
 * Talent ceiling; the default judges the base gacha form you actually pull.
 */
export function isTicketWorthy(catId: number, useBest = false): boolean {
  const p = tierFor(catId)
  if (!p) return false
  const t = useBest ? p.best : p.base
  return t != null && TICKET_WORTHY_TIERS.has(t)
}
