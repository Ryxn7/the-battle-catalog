/**
 * Roll planner for the Seed Tracker. Given your seed, the live banner schedule,
 * and the community tier list, it answers three practical questions:
 *
 *   1. Of the banners running right now, which should you roll on? (Each pool
 *      orders cats differently, so the SAME seed position yields a different cat
 *      per banner, we simulate each and rank by the best ticket-worthy unit you
 *      don't own yet.)
 *   2. When's the next fest, and what can this seed pull there?
 *   3. Should you spend a Platinum / Legend Ticket now, or hold? (Tickets draw
 *      from their own pools but share the same rare-gacha seed, so we can see
 *      exactly which future position lands a top-tier unit.)
 *
 * Grounding facts this relies on (all established elsewhere, not guessed here):
 *   - The rare-gacha seed is ONE stream shared by every pool; a pull from any
 *     banner/capsule advances it. So "which pool at this position" is the whole
 *     decision. (buildTracks already models the stream faithfully.)
 *   - godfat cat id = our wiki id + 1 (tier + ownership are keyed by our id).
 *   - "Ticket-worthy" = base placement in SSS/SS/S+ (loader.isTicketWorthy);
 *     Ultra ceilings are shown but never assumed at pull time.
 *
 * Everything here is a pure function of its inputs, no I/O, no React.
 */

import {
  buildTracks,
  UBER,
  type TrackCat,
  type TrackerPool,
} from './seedTracker'
import {
  buildPool,
  isFest,
  type GodfatData,
  type GodfatEvent,
  type GroupedEvents,
} from './godfat'
import { isTicketWorthy, tierFor, tierRankValue } from '../data/loader'
import type { TierRank } from '../data/types'

/** How many track-A rolls ahead we look when scoring a pool. */
const WINDOW = 40

export const ourCatId = (godfatId: number): number => godfatId - 1

export interface RolledUnit {
  cat: TrackCat
  /** 1-based roll number on track A. */
  roll: number
  ourId: number
  name: string
  base: TierRank | null
  ceiling: TierRank | null
  owned: boolean
  ticketWorthy: boolean
}

export interface BannerEval {
  event: GodfatEvent
  /** Roll 1A, what a single pull right now gives on this banner. */
  firstRoll: RolledUnit
  /** Best ticket-worthy unit you DON'T own within the look-ahead window. */
  bestNew?: RolledUnit
  /** First uber/legend of any kind within the window. */
  firstUber?: RolledUnit
  /** Guaranteed-uber tier for the first window (guaranteed banners only). */
  guaranteed?: RolledUnit
  /** Lower is better (see scoreBanner). */
  score: number
}

const nameOf = (data: GodfatData, cat: TrackCat): string =>
  data.cats[cat.id]?.name[0] ?? `#${cat.id}`

function toUnit(
  data: GodfatData,
  cat: TrackCat,
  roll: number,
  ownedOurIds: ReadonlySet<number>,
): RolledUnit {
  const ourId = ourCatId(cat.id)
  const placement = tierFor(ourId)
  return {
    cat,
    roll,
    ourId,
    name: nameOf(data, cat),
    base: placement?.base ?? null,
    ceiling: placement?.best ?? null,
    owned: ownedOurIds.has(ourId),
    ticketWorthy: isTicketWorthy(ourId),
  }
}

/**
 * Lower score = roll here first. Rewards an early, high-base-tier unit you don't
 * own; falls back to the earliest uber, then the first roll's raw tier.
 */
function scoreBanner(evald: Omit<BannerEval, 'score'>): number {
  const target = evald.bestNew ?? evald.firstUber
  if (target) {
    // Strong tiers dominate; ties broken by how soon you reach them.
    return tierRankValue(target.base) * 100 + target.roll
  }
  // No uber in range, rank by the first roll's ceiling so something sorts.
  return 100000 + tierRankValue(evald.firstRoll.base)
}

/** Simulate one banner from the seed and summarise it. */
export function evaluateBanner(
  data: GodfatData,
  event: GodfatEvent,
  seed: number,
  ownedOurIds: ReadonlySet<number>,
): BannerEval | null {
  const pool = buildPool(data, event)
  if (!pool) return null
  const rows = buildTracks(pool, seed, WINDOW)
  if (rows.length === 0) return null

  const firstRoll = toUnit(data, rows[0].a, 1, ownedOurIds)

  let bestNew: RolledUnit | undefined
  let firstUber: RolledUnit | undefined
  for (let i = 0; i < rows.length; i++) {
    const cat = rows[i].a
    if (cat.rarity < UBER) continue
    const unit = toUnit(data, cat, i + 1, ownedOurIds)
    firstUber ??= unit
    if (unit.ticketWorthy && !unit.owned) {
      if (!bestNew || tierRankValue(unit.base) < tierRankValue(bestNew.base)) {
        bestNew = unit
      }
    }
  }

  const gCat = rows[0].a.guaranteed
  const guaranteed = gCat ? toUnit(data, gCat, 1, ownedOurIds) : undefined

  const partial = { event, firstRoll, bestNew, firstUber, guaranteed }
  return { ...partial, score: scoreBanner(partial) }
}

/** Evaluate + rank every currently-rollable banner (best first). */
export function rankBanners(
  data: GodfatData,
  events: GodfatEvent[],
  seed: number,
  ownedOurIds: ReadonlySet<number>,
): BannerEval[] {
  const ranked = events
    .map((e) => evaluateBanner(data, e, seed, ownedOurIds))
    .filter((x): x is BannerEval => x !== null)
    .sort((a, b) => a.score - b.score)

  // Collapse banners that yield the SAME advice (recurring windows / sibling
  // pools that surface the same picks) so the ranked list stays varied.
  const seen = new Set<string>()
  return ranked.filter((b) => {
    const sig = `${b.firstRoll.cat.id}|${b.bestNew?.cat.id ?? '-'}|${b.bestNew?.roll ?? '-'}|${b.guaranteed?.cat.id ?? '-'}`
    return seen.has(sig) ? false : (seen.add(sig), true)
  })
}

export interface FestInfo {
  event: GodfatEvent
  when: 'ongoing' | 'upcoming' | 'past'
  daysAway: number
}

/**
 * Nearest fest window. Prefer an ongoing one, then the soonest upcoming; if none
 * is scheduled we surface the most recent past fest, the seed's rolls there are
 * still representative of the fest-exclusive ubers you could pull (Freddy's note:
 * "any past uber/epic/super fest will have the same rolls as what they currently
 * have"), so it doubles as a preview.
 */
export function nearestFest(grouped: GroupedEvents, today = new Date()): FestInfo | null {
  const days = (d: string) =>
    Math.round((new Date(`${d}T00:00:00`).getTime() - today.getTime()) / 86_400_000)

  const ongoing = grouped.ongoing.find(isFest)
  if (ongoing) return { event: ongoing, when: 'ongoing', daysAway: 0 }

  const upcoming = grouped.upcoming.filter(isFest)
  if (upcoming.length) return { event: upcoming[0], when: 'upcoming', daysAway: days(upcoming[0].startOn) }

  const past = grouped.past.filter(isFest)
  if (past.length) return { event: past[0], when: 'past', daysAway: days(past[0].endOn) }
  return null
}

export interface TicketStop {
  unit: RolledUnit
  /** Rolls to burn before this one lands (0 = it's your very next pull). */
  rollsAway: number
}

export interface TicketPlan {
  kind: 'platinum' | 'legend'
  event: GodfatEvent
  /** What your next pull from this pool gives right now. */
  next: RolledUnit
  /** Should you spend the ticket immediately? */
  spendNow: boolean
  /** Upcoming ticket-worthy, unowned landings (including "now" if spendNow). */
  stops: TicketStop[]
}

/** Plan a ticket pool (platinum or legend) against the seed. */
function planTicket(
  data: GodfatData,
  event: GodfatEvent,
  seed: number,
  ownedOurIds: ReadonlySet<number>,
  kind: 'platinum' | 'legend',
): TicketPlan | null {
  const pool: TrackerPool | null = buildPool(data, event)
  if (!pool) return null
  const rows = buildTracks(pool, seed, WINDOW)
  if (rows.length === 0) return null

  const next = toUnit(data, rows[0].a, 1, ownedOurIds)
  const stops: TicketStop[] = []
  for (let i = 0; i < rows.length; i++) {
    const unit = toUnit(data, rows[i].a, i + 1, ownedOurIds)
    if (unit.ticketWorthy && !unit.owned) stops.push({ unit, rollsAway: i })
  }
  const spendNow = next.ticketWorthy && !next.owned

  return { kind, event, next, spendNow, stops }
}

/**
 * Ticket advice for both capsule pools. Uses the newest (ongoing-or-latest)
 * Platinum and Legend capsule events, since those carry the current pool.
 */
export function planTickets(
  data: GodfatData,
  grouped: GroupedEvents,
  seed: number,
  ownedOurIds: ReadonlySet<number>,
): TicketPlan[] {
  const plans: TicketPlan[] = []

  const platinum = grouped.platinum[0] ?? null
  if (platinum) {
    const p = planTicket(data, platinum, seed, ownedOurIds, 'platinum')
    if (p) plans.push(p)
  }

  const legend = grouped.legend[0] ?? null
  if (legend) {
    const p = planTicket(data, legend, seed, ownedOurIds, 'legend')
    if (p) plans.push(p)
  }

  return plans
}

export interface RollPlan {
  banners: BannerEval[]
  fest: FestInfo | null
  festEval: BannerEval | null
  tickets: TicketPlan[]
}

/** One call that assembles the whole plan for the UI. */
export function buildRollPlan(
  data: GodfatData,
  grouped: GroupedEvents,
  seed: number,
  ownedOurIds: ReadonlySet<number>,
): RollPlan {
  const banners = rankBanners(data, grouped.ongoing, seed, ownedOurIds)
  const fest = nearestFest(grouped)
  const festEval = fest ? evaluateBanner(data, fest.event, seed, ownedOurIds) : null
  const tickets = planTickets(data, grouped, seed, ownedOurIds)
  return { banners, fest, festEval, tickets }
}
