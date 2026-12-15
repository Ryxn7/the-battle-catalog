/**
 * Multi-banner roll itinerary, "what do I actually do, in what order, and on
 * which banner?" across every banner running now AND every one godfat has
 * published for the future, plus the Platinum and Legend Capsules.
 *
 * Why this can be planned at all
 * ------------------------------
 * The rare-gacha seed is ONE stream shared by every pool. A pull from any
 * banner or capsule advances it, and each pool orders its cats differently, so
 * the same stream position yields a different cat per pool. That makes the
 * whole question sequential: *which pool do I spend each position on, and when*.
 * Ranking pools independently (what the first planner did) can't answer it,
 * because rolling on one changes what every other one would have given you.
 *
 * Three consequences the search has to respect, none of them guessed:
 *  - Rolling advances the seed to that cell's `slotSeed` (seedTracker#seedAfter,
 *    = godfat's uri_to_roll), and a duped rare burns extra advances, so *which*
 *    banner you burn rolls on changes where every later pull lands.
 *  - A banner only exists between its start and end dates, so "wait for the
 *    fest" is a real move; the clock here only ever moves forward.
 *  - A guaranteed set is `guaranteedRolls` pulls whose last slot is the uber,
 *    and that uber's identity depends on the position you start it from, which
 *    is why "burn N singles, then 11-pull" is a first-class action here.
 *
 * The search is a beam search over states of (seed, last-rolled id, date,
 * remaining budget, cats acquired). Everything is a pure function of its
 * inputs, no I/O, no React, no clock reads except the `today` you pass in.
 */

import {
  catNumber,
  guaranteedSet,
  rollSequence,
  seedAfter,
  LEGEND,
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
import { tierFor } from '../data/loader'
import type { TierRank } from '../data/types'

/* ── Prices ─────────────────────────────────────────────────────────────── */

/** Cat food for one single pull on the Rare Cat Capsule. */
export const FOOD_PER_ROLL = 150
/** The 11-pull's bundled price (cheaper than 11 singles). */
export const FOOD_PER_GUARANTEED_SET = 1500

/**
 * What a guaranteed set costs. Step-up sets price each step differently and the
 * ladder isn't in godfat's data, so a 15-pull step-up is priced at face value
 * and flagged approximate rather than invented.
 */
export function guaranteedSetCost(pool: TrackerPool): number {
  return pool.guaranteedRolls === 11
    ? FOOD_PER_GUARANTEED_SET
    : pool.guaranteedRolls * FOOD_PER_ROLL
}

/* ── What a pull is worth ───────────────────────────────────────────────── */

/**
 * Freddy's rule: a Legend Rare is a Legend Rare, it outranks everything
 * regardless of where the tier list puts it. Below that, SSS and SS are the
 * targets, S+ is worth stopping for, and everything else is incidental.
 */
export const LEGEND_RARE_VALUE = 1000

const TIER_VALUE: Partial<Record<TierRank, number>> = {
  SSS: 850,
  SS: 650,
  'S+': 320,
  S: 130,
  'S-': 100,
  'A+': 70,
  A: 60,
  'A-': 55,
}

/** An uber that isn't on the tier list at all still beats a rare. */
const UBER_FLOOR_VALUE = 45

/**
 * The bar for "worth spending rolls to reach": S+ and up, or any Legend Rare.
 * Actions that can't clear it are never even generated, which is what stops the
 * planner recommending you burn 40 rolls at a C-tier uber.
 */
export const TARGET_VALUE = 300

export type PullPriority = 'legend' | 'sss' | 'ss' | 's-plus' | 'minor' | 'none'

export const PRIORITY_LABEL: Record<PullPriority, string> = {
  legend: 'Legend Rare',
  sss: 'SSS',
  ss: 'SS',
  's-plus': 'S+',
  minor: 'Uber',
  none: '',
}

export const ourCatId = (godfatId: number): number => godfatId - 1

export interface PlannedPull {
  cat: TrackCat
  godfatId: number
  ourId: number
  name: string
  /** godfat's position label for this cell, e.g. "13A" / "5AR" / "1AG". */
  position: string
  rarity: number
  base: TierRank | null
  ceiling: TierRank | null
  /** True when you already had this cat before this step. */
  owned: boolean
  /** True when this pull is the first time the plan gets you this cat. */
  isNew: boolean
  value: number
  priority: PullPriority
}

/** Which headline a pull earns. Legend Rare wins outright, tier list aside. */
export function priorityOf(rarity: number, base: TierRank | null): PullPriority {
  if (rarity === LEGEND) return 'legend'
  if (base === 'SSS') return 'sss'
  if (base === 'SS') return 'ss'
  if (base === 'S+') return 's-plus'
  return rarity >= UBER ? 'minor' : 'none'
}

/** Raw worth of pulling this cat *if you don't have it yet*. */
function rawValue(rarity: number, base: TierRank | null): number {
  // A Legend Rare's tier only breaks ties between Legend Rares.
  if (rarity === LEGEND) return LEGEND_RARE_VALUE + (TIER_VALUE[base ?? 'F'] ?? 0) / 10
  if (rarity < UBER) return 0
  return TIER_VALUE[base ?? 'F'] ?? UBER_FLOOR_VALUE
}

function toPull(
  data: GodfatData,
  cat: TrackCat,
  ownedGodfatIds: ReadonlySet<number>,
): PlannedPull {
  const ourId = ourCatId(cat.id)
  const placement = tierFor(ourId)
  const base = placement?.base ?? null
  const owned = ownedGodfatIds.has(cat.id)
  return {
    cat,
    godfatId: cat.id,
    ourId,
    name: data.cats[cat.id]?.name[0] ?? (cat.id > 0 ? `#${cat.id}` : 'N/A'),
    position: catNumber(cat),
    rarity: cat.rarity,
    base,
    ceiling: placement?.best ?? null,
    owned,
    isNew: !owned && cat.rarity >= UBER,
    value: owned ? 0 : rawValue(cat.rarity, base),
    priority: priorityOf(cat.rarity, base),
  }
}

/* ── Budget ─────────────────────────────────────────────────────────────── */

export interface RollBudget {
  catFood: number
  rareTickets: number
  platinumTickets: number
  legendTickets: number
}

export const EMPTY_BUDGET: RollBudget = {
  catFood: 0,
  rareTickets: 0,
  platinumTickets: 0,
  legendTickets: 0,
}

export interface StepCost {
  catFood: number
  rareTickets: number
  platinumTickets: number
  legendTickets: number
}

const NO_COST: StepCost = EMPTY_BUDGET

const addCost = (a: StepCost, b: StepCost): StepCost => ({
  catFood: a.catFood + b.catFood,
  rareTickets: a.rareTickets + b.rareTickets,
  platinumTickets: a.platinumTickets + b.platinumTickets,
  legendTickets: a.legendTickets + b.legendTickets,
})

/**
 * Paying for `n` single pulls. Rare Tickets are worth exactly one single each
 * and can't be spent on anything else, so they're always burned before cat
 * food, that alone answers "when do I use my Rare Tickets".
 */
function priceSingles(n: number, rareTicketsLeft: number): StepCost {
  const rareTickets = Math.min(rareTicketsLeft, n)
  return {
    catFood: (n - rareTickets) * FOOD_PER_ROLL,
    rareTickets,
    platinumTickets: 0,
    legendTickets: 0,
  }
}

/* ── The plan ───────────────────────────────────────────────────────────── */

export type StepKind = 'singles' | 'guaranteed' | 'platinum-ticket' | 'legend-ticket'

export interface PlanStep {
  kind: StepKind
  /** Date you'd do this, later than the previous step when you must wait. */
  date: string
  /** True when this step waits for a banner that hasn't started yet. */
  waited: boolean
  event: GodfatEvent
  isFest: boolean
  /** Pulls this step consumes from the shared stream. */
  rolls: number
  cost: StepCost
  /** Every cat this step pulls, in roll order. */
  pulls: PlannedPull[]
  /** The pulls worth having (unowned uber/legend), in roll order. */
  prizes: PlannedPull[]
  /** The pull that motivated the step, if any. */
  target?: PlannedPull
  /** 'prize' lands something; 'setup' burns rolls to line the next step up. */
  purpose: 'prize' | 'setup'
  /**
   * True when this step only exists because `force_guaranteed` was on and the
   * banner does NOT really run a set. It is a what-if, and must be labelled as
   * one, following it would mean paying for a set the game isn't offering.
   */
  simulated: boolean
  seedBefore: number
  seedAfter: number
  note: string
}

export interface RollPath {
  steps: PlanStep[]
  /** Everything the plan gets you that you didn't have, in pull order. */
  prizes: PlannedPull[]
  spend: StepCost
  /** Rolls consumed across the whole path. */
  rolls: number
  /** Budget left over after the last step. */
  remaining: RollBudget
  /** Latest date godfat's schedule reaches, the plan can't see past it. */
  scheduleEnd: string | null
  /** Banners (excluding capsules) the search actually considered. */
  bannersConsidered: number
  /** True when any step assumes a guaranteed set the banner doesn't run. */
  hasSimulatedSteps: boolean
  /** Set when there's nothing worth doing, explaining why. */
  note?: string
}

/* ── Candidate pools ────────────────────────────────────────────────────── */

interface PlanBanner {
  event: GodfatEvent
  pool: TrackerPool
  kind: 'banner' | 'platinum' | 'legend'
  /** Earliest date it can be rolled; null = always open (capsules). */
  from: string | null
  /** Last date it can be rolled; null = always open. */
  until: string | null
}

/* ── Search tuning ──────────────────────────────────────────────────────── */

export interface PlannerOptions {
  /** Rolls simulated ahead per banner when hunting for a prize. */
  lookAhead?: number
  /** How far ahead we'll scan for a *ticket* landing (cheaper than lookAhead). */
  ticketScan?: number
  /** Pulls examined on the far side of a guaranteed set's track crossover. */
  crossoverScan?: number
  /** How many burn positions get their crossover checked (0 = the set now). */
  crossoverProbe?: number
  /**
   * godfat's `force_guaranteed`: plan as if every banner ran a guaranteed set
   * of this many rolls. 0 = off. Banners that really do run one keep their own
   * count only when this is 0, an override applies to all of them, the same
   * way route.rb#guaranteed_rolls overrides the pool's.
   */
  forceGuaranteed?: number
  /** Maximum steps in the itinerary. */
  maxSteps?: number
  /** Beam width. */
  beamWidth?: number
  today?: string
}

const DEFAULTS = {
  lookAhead: 60,
  ticketScan: 30,
  // The crossover is only interesting when it's cheap: if you have to walk 20
  // pulls on the far track anyway, the set bought you nothing. Both bounds are
  // deliberately small, they cap an inner loop, and the payoff is near or not
  // worth having. The `next` links they follow are already built, so scanning
  // costs nothing beyond the loop itself.
  crossoverScan: 10,
  crossoverProbe: 12,
  forceGuaranteed: 0,
  maxSteps: 12,
  beamWidth: 20,
} as const

/**
 * Score used to prune the beam and to pick the final plan. Value dominates;
 * the penalties are what stop it burning 60 rolls to reach an S+ or cashing a
 * Legend Ticket on something merely good. Legend Tickets are the scarcest
 * currency in the game, hence the heaviest penalty.
 */
const ROLL_PENALTY = 1.2
const PLATINUM_TICKET_PENALTY = 30
const LEGEND_TICKET_PENALTY = 120

interface SearchState {
  seed: number
  lastId: number
  date: string
  budget: RollBudget
  /** godfat ids acquired *during* the plan, on top of what you owned. */
  acquired: ReadonlySet<number>
  value: number
  rolls: number
  spend: StepCost
  steps: PlanStep[]
}

const scoreOf = (s: SearchState): number =>
  s.value -
  ROLL_PENALTY * s.rolls -
  PLATINUM_TICKET_PENALTY * s.spend.platinumTickets -
  LEGEND_TICKET_PENALTY * s.spend.legendTickets

/* ── Planner ────────────────────────────────────────────────────────────── */

class Planner {
  private readonly data: GodfatData
  private readonly owned: ReadonlySet<number>
  private readonly banners: PlanBanner[]
  private readonly capsules: PlanBanner[]
  private readonly opts: Required<Omit<PlannerOptions, 'today'>> & { today: string }
  /** rollSequence is the hot path; memoize on pool + stream position. */
  private readonly seqCache = new Map<string, TrackCat[]>()

  constructor(
    data: GodfatData,
    grouped: GroupedEvents,
    ownedGodfatIds: ReadonlySet<number>,
    options: PlannerOptions,
  ) {
    this.data = data
    this.owned = ownedGodfatIds
    this.opts = {
      lookAhead: options.lookAhead ?? DEFAULTS.lookAhead,
      ticketScan: options.ticketScan ?? DEFAULTS.ticketScan,
      crossoverScan: options.crossoverScan ?? DEFAULTS.crossoverScan,
      crossoverProbe: options.crossoverProbe ?? DEFAULTS.crossoverProbe,
      forceGuaranteed: options.forceGuaranteed ?? DEFAULTS.forceGuaranteed,
      maxSteps: options.maxSteps ?? DEFAULTS.maxSteps,
      beamWidth: options.beamWidth ?? DEFAULTS.beamWidth,
      today: options.today ?? todayStr(),
    }

    const seen = new Set<string>()
    this.banners = [...grouped.ongoing, ...grouped.upcoming]
      .filter((e) => {
        const sig = `${e.id}|${e.startOn}|${e.endOn}|${e.guaranteed}|${e.stepUp}`
        return seen.has(sig) ? false : (seen.add(sig), true)
      })
      .map((event): PlanBanner | null => {
        const pool = buildPool(data, event, this.opts.forceGuaranteed)
        return pool
          ? { event, pool, kind: 'banner', from: event.startOn, until: event.endOn }
          : null
      })
      .filter((b): b is PlanBanner => b !== null)

    this.capsules = ([['platinum', grouped.platinum[0]], ['legend', grouped.legend[0]]] as const)
      .map(([kind, event]): PlanBanner | null => {
        if (!event) return null
        // No `forceGuaranteed` here on purpose: capsules are cashed one ticket
        // at a time, so a simulated 11-pull on them would be a move you cannot
        // make. The override belongs to the cat-food banners only.
        const pool = buildPool(data, event)
        // Capsules run for years and are always purchasable, so no window.
        return pool ? { event, pool, kind, from: null, until: null } : null
      })
      .filter((b): b is PlanBanner => b !== null)
  }

  get bannerCount(): number {
    return this.banners.length
  }

  get scheduleEnd(): string | null {
    let latest: string | null = null
    for (const b of this.banners) {
      if (b.until && (latest === null || b.until > latest)) latest = b.until
    }
    return latest
  }

  private sequence(banner: PlanBanner, seed: number, lastId: number): TrackCat[] {
    const key = `${banner.event.key}|${seed}|${lastId}`
    let seq = this.seqCache.get(key)
    if (!seq) {
      seq = rollSequence(banner.pool, seed, this.opts.lookAhead, lastId)
      this.seqCache.set(key, seq)
    }
    return seq
  }

  private isOwned(state: SearchState, godfatId: number): boolean {
    return this.owned.has(godfatId) || state.acquired.has(godfatId)
  }

  /** Value of a cat to this state, counting what the plan already banked. */
  private worth(state: SearchState, cat: TrackCat): number {
    if (cat.id <= 0 || cat.rarity < UBER) return 0
    if (this.isOwned(state, cat.id)) return 0
    return rawValue(cat.rarity, tierFor(ourCatId(cat.id))?.base ?? null)
  }

  /**
   * The date a step on this banner would happen, or null if it can never run
   * again (its window closed before the state's clock reached it).
   */
  private dateFor(banner: PlanBanner, from: string): string | null {
    const date = banner.from && banner.from > from ? banner.from : from
    if (banner.until && banner.until < date) return null
    return date
  }

  /* ── Turning a run of pulls into a step ───────────────────────────────── */

  private makeStep(
    state: SearchState,
    banner: PlanBanner,
    date: string,
    kind: StepKind,
    cats: TrackCat[],
    cost: StepCost,
    purpose: 'prize' | 'setup',
    note: string,
    target?: TrackCat,
  ): { step: PlanStep; value: number; acquired: Set<number> } {
    // `acquired` grows as we walk the pulls, so a cat pulled twice inside one
    // step counts once, the second copy is a dupe like any other.
    const acquired = new Set(state.acquired)
    const pulls: PlannedPull[] = []
    let value = 0
    for (const cat of cats) {
      const owned = this.owned.has(cat.id) || acquired.has(cat.id)
      const ourId = ourCatId(cat.id)
      const placement = cat.id > 0 ? tierFor(ourId) : undefined
      const base = placement?.base ?? null
      const isNew = !owned && cat.id > 0 && cat.rarity >= UBER
      const worth = isNew ? rawValue(cat.rarity, base) : 0
      pulls.push({
        cat,
        godfatId: cat.id,
        ourId,
        name: this.data.cats[cat.id]?.name[0] ?? (cat.id > 0 ? `#${cat.id}` : 'N/A'),
        position: catNumber(cat),
        rarity: cat.rarity,
        base,
        ceiling: placement?.best ?? null,
        owned,
        isNew,
        value: worth,
        priority: priorityOf(cat.rarity, base),
      })
      if (isNew) {
        value += worth
        acquired.add(cat.id)
      }
    }

    const prizes = pulls.filter((p) => p.isNew)
    const step: PlanStep = {
      kind,
      date,
      waited: date > state.date,
      event: banner.event,
      isFest: isFest(banner.event),
      rolls: cats.length,
      cost,
      pulls,
      prizes,
      target: target ? pulls.find((p) => p.cat === target) : undefined,
      purpose,
      simulated:
        kind === 'guaranteed' &&
        this.opts.forceGuaranteed > 0 &&
        !banner.event.guaranteed &&
        !banner.event.stepUp,
      seedBefore: state.seed,
      seedAfter: cats.length ? seedAfter(cats[cats.length - 1]).seed : state.seed,
      note,
    }
    return { step, value, acquired }
  }

  private canAfford(budget: RollBudget, cost: StepCost): boolean {
    return (
      budget.catFood >= cost.catFood &&
      budget.rareTickets >= cost.rareTickets &&
      budget.platinumTickets >= cost.platinumTickets &&
      budget.legendTickets >= cost.legendTickets
    )
  }

  private advance(
    state: SearchState,
    steps: PlanStep[],
    value: number,
    acquired: ReadonlySet<number>,
    cost: StepCost,
    end: TrackCat,
    date: string,
  ): SearchState {
    const after = seedAfter(end)
    const rolls = steps.reduce((n, s) => n + s.rolls, 0)
    return {
      seed: after.seed,
      lastId: after.lastId,
      date,
      budget: {
        catFood: state.budget.catFood - cost.catFood,
        rareTickets: state.budget.rareTickets - cost.rareTickets,
        platinumTickets: state.budget.platinumTickets - cost.platinumTickets,
        legendTickets: state.budget.legendTickets - cost.legendTickets,
      },
      acquired,
      value: state.value + value,
      rolls: state.rolls + rolls,
      spend: addCost(state.spend, cost),
      steps: [...state.steps, ...steps],
    }
  }

  /* ── Action generators ────────────────────────────────────────────────── */

  /** Stop counts worth rolling to on this banner: prize landings, up to 3. */
  private singleStops(state: SearchState, seq: TrackCat[]): number[] {
    const hits: { i: number; v: number }[] = []
    for (let i = 0; i < seq.length; i++) {
      const v = this.worth(state, seq[i])
      if (v >= TARGET_VALUE) hits.push({ i, v })
    }
    if (hits.length === 0) return []
    const soonest = hits[0]
    const best = hits.reduce((a, b) => (b.v > a.v ? b : a))
    // Best value per roll spent, the "cheap S+ now" option next to "big SS later".
    const efficient = hits.reduce((a, b) => (b.v / (b.i + 1) > a.v / (a.i + 1) ? b : a))
    return [...new Set([soonest.i + 1, best.i + 1, efficient.i + 1])]
  }

  /**
   * The pulls that follow a guaranteed set, in order.
   *
   * `guaranteed.next` is set by seedTracker#fillGuaranteed, which lands the set
   * on `last.track ^ 1`, the OPPOSITE track. That crossover is the reason a
   * guaranteed set can be worth firing even when the uber it hands you is
   * junk: an 11-pull is the only move that jumps the stream to the other track,
   * so a Legend Rare sitting there is otherwise unreachable without burning the
   * rolls to walk past it. The links are already built, so this costs nothing.
   */
  private afterSet(g: TrackCat, depth: number): TrackCat[] {
    const out: TrackCat[] = []
    let cat = g.next
    while (cat && out.length < depth) {
      out.push(cat)
      cat = cat.next
    }
    return out
  }

  /** Best thing within reach on the far side of a set, and how many pulls in. */
  private crossoverPrize(
    state: SearchState,
    g: TrackCat,
  ): { cat: TrackCat; at: number; v: number } | null {
    const after = this.afterSet(g, this.opts.crossoverScan)
    let best: { cat: TrackCat; at: number; v: number } | null = null
    for (let i = 0; i < after.length; i++) {
      const v = this.worth(state, after[i])
      if (v >= TARGET_VALUE && (best === null || v > best.v)) {
        best = { cat: after[i], at: i + 1, v }
      }
    }
    return best
  }

  /**
   * Roll singles on `banner` from here until the prize lands, how a guaranteed
   * set's crossover is followed through to the cat it was fired for.
   */
  private chase(
    state: SearchState,
    banner: PlanBanner,
    date: string,
    wantGodfatId: number,
  ): SearchState | null {
    const seq = this.sequence(banner, state.seed, state.lastId)
    if (seq.length === 0) return null

    // Prefer the exact cat the crossover was for; fall back to the soonest
    // prize, since a longer plan may have picked that cat up in the meantime.
    let n = seq.findIndex((c) => c.id === wantGodfatId) + 1
    if (n <= 0) {
      const stops = this.singleStops(state, seq)
      if (stops.length === 0) return null
      n = Math.min(...stops)
    }
    if (this.worth(state, seq[n - 1]) < TARGET_VALUE) return null

    const cost = priceSingles(n, state.budget.rareTickets)
    if (!this.canAfford(state.budget, cost)) return null
    const cats = seq.slice(0, n)
    const target = cats[cats.length - 1]
    const made = this.makeStep(
      state, banner, date, 'singles', cats, cost, 'prize',
      n === 1
        ? 'The set put you one pull away from it on the far track. Take it.'
        : `${n} pulls on the far track the set crossed you to; the ${nth(n)} is what you crossed over for.`,
      target,
    )
    return this.advance(state, [made.step], made.value, made.acquired, cost, target, date)
  }

  /**
   * Burn counts worth firing a guaranteed set from. Two separate reasons, and
   * the second is why this isn't just a scan of `seq[j].guaranteed`:
   *  1. the guaranteed uber itself is something you want, and
   *  2. the set crosses you to the other track, where something you want sits
   *     a few pulls away, the uber is then just the toll for the crossing.
   */
  private guaranteedStops(
    state: SearchState,
    seq: TrackCat[],
    guaranteedRolls: number,
  ): number[] {
    const hits: { j: number; v: number }[] = []
    const cross: { j: number; v: number; at: number }[] = []
    for (let j = 0; j < seq.length; j++) {
      const g = seq[j].guaranteed
      if (!g) continue
      const v = this.worth(state, g)
      if (v >= TARGET_VALUE) hits.push({ j, v })
      if (j < this.opts.crossoverProbe) {
        const far = this.crossoverPrize(state, g)
        if (far) cross.push({ j, v: far.v, at: far.at })
      }
    }

    const stops = new Set<number>()
    if (hits.length > 0) {
      stops.add(hits[0].j)
      stops.add(hits.reduce((a, b) => (b.v > a.v ? b : a)).j)
      stops.add(hits.reduce((a, b) => (b.v / (b.j + 1) > a.v / (a.j + 1) ? b : a)).j)
    }
    if (cross.length > 0) {
      // Pulls paid for: the j burns, the set itself, then the walk on the far side.
      const cost = (c: { j: number; at: number }) => c.j + guaranteedRolls + c.at
      stops.add(cross.reduce((a, b) => (b.v > a.v ? b : a)).j)
      stops.add(cross.reduce((a, b) => (b.v / cost(b) > a.v / cost(a) ? b : a)).j)
    }
    return [...stops]
  }

  private expand(state: SearchState): SearchState[] {
    const out: SearchState[] = []
    if (state.steps.length >= this.opts.maxSteps) return out

    for (const banner of this.banners) {
      const date = this.dateFor(banner, state.date)
      if (date === null) continue
      const seq = this.sequence(banner, state.seed, state.lastId)
      if (seq.length === 0) continue

      // 1. Roll singles until a prize lands.
      for (const n of this.singleStops(state, seq)) {
        const cost = priceSingles(n, state.budget.rareTickets)
        if (!this.canAfford(state.budget, cost)) continue
        const cats = seq.slice(0, n)
        const target = cats[cats.length - 1]
        const { step, value, acquired } = this.makeStep(
          state, banner, date, 'singles', cats, cost, 'prize',
          n === 1
            ? 'Your very next pull on this banner lands it.'
            : `${n} single pulls; the ${nth(n)} is the one you want.`,
          target,
        )
        out.push(this.advance(state, [step], value, acquired, cost, target, date))
      }

      // 2. A guaranteed set, optionally after burning singles to move the
      //    uber slot onto something better.
      if (banner.pool.guaranteedRolls > 0) {
        for (const burn of this.guaranteedStops(state, seq, banner.pool.guaranteedRolls)) {
          // `cursor` carries the optional burn step, so the final advance
          // already has both steps appended in order.
          let cursor = state

          if (burn > 0) {
            const burnCost = priceSingles(burn, state.budget.rareTickets)
            if (!this.canAfford(state.budget, burnCost)) continue
            const burnCats = seq.slice(0, burn)
            const made = this.makeStep(
              cursor, banner, date, 'singles', burnCats, burnCost, 'setup',
              `Burn ${burn} pull${burn === 1 ? '' : 's'} to move the guaranteed slot onto the uber you want.`,
            )
            cursor = this.advance(
              cursor, [made.step], made.value, made.acquired, burnCost,
              burnCats[burnCats.length - 1], date,
            )
          }

          const set = guaranteedSet(banner.pool, cursor.seed, cursor.lastId)
          if (!set) continue
          const setCost: StepCost = {
            catFood: guaranteedSetCost(banner.pool),
            rareTickets: 0,
            platinumTickets: 0,
            legendTickets: 0,
          }
          if (!this.canAfford(cursor.budget, setCost)) continue

          // The set is (guaranteedRolls - 1) ordinary pulls plus the uber that
          // replaces the last slot, see seedTracker#guaranteedSet.
          const far = this.crossoverPrize(cursor, set.uber)
          const uberWorth = this.worth(cursor, set.uber)
          const stepPrice = banner.pool.guaranteedRolls === 15
            ? ' Step-up pricing varies per step; cost shown at face value.'
            : ''
          const made = this.makeStep(
            cursor, banner, date, 'guaranteed', [...set.pulls, set.uber], setCost,
            uberWorth >= TARGET_VALUE ? 'prize' : 'setup',
            uberWorth >= TARGET_VALUE
              ? `${banner.pool.guaranteedRolls}-pull set. The last slot is the guaranteed uber.${stepPrice}`
              : `${banner.pool.guaranteedRolls}-pull set. The uber it hands you isn't the point. ` +
                `The set lands on the OTHER track, which is the only way to get there without ` +
                `rolling past it.${stepPrice}`,
            set.uber,
          )
          const afterSet = this.advance(
            cursor, [made.step], made.value, made.acquired, setCost, set.uber, date,
          )
          out.push(afterSet)

          // When the crossover is the reason for the set, walk to the prize in
          // the SAME expansion. Left to a later step it would be scored as a
          // bare cost and pruned out of the beam before the payoff showed up.
          if (far) {
            const chased = this.chase(afterSet, banner, date, far.cat.id)
            if (chased) out.push(chased)
          }
        }
      }

      // 3. A ticket, optionally after burning singles on this banner to move
      //    the capsule pull onto something worth the ticket.
      for (const capsule of this.capsules) {
        out.push(...this.ticketPlans(state, banner, date, seq, capsule))
      }
    }

    // 4. Cashing a ticket where you already stand needs no banner at all.
    for (const capsule of this.capsules) {
      const cash = this.cashTicket(state, capsule, state.date)
      if (cash) out.push(cash)
    }

    return out
  }

  /** Ticket landings reachable by burning singles on `banner` first. */
  private ticketPlans(
    state: SearchState,
    banner: PlanBanner,
    date: string,
    seq: TrackCat[],
    capsule: PlanBanner,
  ): SearchState[] {
    if (ticketsLeft(state.budget, capsule) <= 0) return []
    const scan = Math.min(seq.length, this.opts.ticketScan)
    const hits: { burn: number; v: number }[] = []
    for (let burn = 1; burn <= scan; burn++) {
      const at = seedAfter(seq[burn - 1])
      const pull = rollSequence(capsule.pool, at.seed, 1, at.lastId)[0]
      if (!pull) continue
      const v = this.worth(state, pull)
      if (v >= TARGET_VALUE) hits.push({ burn, v })
    }
    if (hits.length === 0) return []
    const best = hits.reduce((a, b) => (b.v > a.v ? b : a))
    const efficient = hits.reduce((a, b) => (b.v / (b.burn + 1) > a.v / (a.burn + 1) ? b : a))

    const out: SearchState[] = []
    for (const burn of new Set([hits[0].burn, best.burn, efficient.burn])) {
      const burnCost = priceSingles(burn, state.budget.rareTickets)
      if (!this.canAfford(state.budget, burnCost)) continue
      const burnCats = seq.slice(0, burn)
      const made = this.makeStep(
        state, banner, date, 'singles', burnCats, burnCost, 'setup',
        `Burn ${burn} pull${burn === 1 ? '' : 's'} here first. The shared seed then puts a ${capsuleWord(capsule)} landing on something worth the ticket.`,
      )
      const after = this.advance(
        state, [made.step], made.value, made.acquired, burnCost,
        burnCats[burnCats.length - 1], date,
      )
      const cash = this.cashTicket(after, capsule, date)
      if (cash) out.push(cash)
    }
    return out
  }

  /** Spend one ticket at the state's current stream position. */
  private cashTicket(
    state: SearchState,
    capsule: PlanBanner,
    date: string,
  ): SearchState | null {
    if (ticketsLeft(state.budget, capsule) <= 0) return null
    const pull = rollSequence(capsule.pool, state.seed, 1, state.lastId)[0]
    if (!pull) return null
    if (this.worth(state, pull) < TARGET_VALUE) return null

    const cost: StepCost = {
      catFood: 0,
      rareTickets: 0,
      platinumTickets: capsule.kind === 'platinum' ? 1 : 0,
      legendTickets: capsule.kind === 'legend' ? 1 : 0,
    }
    if (!this.canAfford(state.budget, cost)) return null

    const kind: StepKind = capsule.kind === 'platinum' ? 'platinum-ticket' : 'legend-ticket'
    const { step, value, acquired } = this.makeStep(
      state, capsule, date, kind, [pull], cost, 'prize',
      `Spend one ${capsuleWord(capsule)} here. This is the stream position where it pays.`,
      pull,
    )
    return this.advance(state, [step], value, acquired, cost, pull, date)
  }

  /* ── Beam search ──────────────────────────────────────────────────────── */

  run(seed: number, lastId: number, budget: RollBudget): SearchState {
    const start: SearchState = {
      seed,
      lastId,
      date: this.opts.today,
      budget,
      acquired: new Set(),
      value: 0,
      rolls: 0,
      spend: NO_COST,
      steps: [],
    }

    let beam: SearchState[] = [start]
    let best = start

    for (let depth = 0; depth < this.opts.maxSteps; depth++) {
      const children: SearchState[] = []
      for (const state of beam) children.push(...this.expand(state))
      if (children.length === 0) break

      // Collapse states that reach the same stream position with the same
      // budget left, they'd expand identically from here on.
      const bySignature = new Map<string, SearchState>()
      for (const child of children) {
        const sig = `${child.seed}|${child.lastId}|${child.date}|${child.budget.catFood}|${child.budget.rareTickets}|${child.budget.platinumTickets}|${child.budget.legendTickets}`
        const prior = bySignature.get(sig)
        if (!prior || scoreOf(child) > scoreOf(prior)) bySignature.set(sig, child)
      }

      beam = [...bySignature.values()]
        .sort((a, b) => scoreOf(b) - scoreOf(a))
        .slice(0, this.opts.beamWidth)

      for (const state of beam) if (scoreOf(state) > scoreOf(best)) best = state
    }

    return best
  }
}

const ticketsLeft = (budget: RollBudget, capsule: PlanBanner): number =>
  capsule.kind === 'platinum' ? budget.platinumTickets : budget.legendTickets

const capsuleWord = (capsule: PlanBanner): string =>
  capsule.kind === 'platinum' ? 'Platinum Ticket' : 'Legend Ticket'

const nth = (n: number): string => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
  return `${n}${suffix}`
}

const todayStr = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ── Entry point ────────────────────────────────────────────────────────── */

/**
 * Plan the best sequence of rolls, guaranteed sets and ticket spends across
 * every banner in godfat's schedule, starting from your seed.
 */
export function planRollPath(
  data: GodfatData,
  grouped: GroupedEvents,
  seed: number,
  lastId: number,
  ownedOurIds: ReadonlySet<number>,
  budget: RollBudget,
  options: PlannerOptions = {},
): RollPath {
  const ownedGodfatIds = new Set<number>()
  for (const id of ownedOurIds) ownedGodfatIds.add(id + 1)

  const planner = new Planner(data, grouped, ownedGodfatIds, options)
  const best = planner.run(seed >>> 0, lastId, budget)

  const prizes = best.steps.flatMap((s) => s.prizes)
  const path: RollPath = {
    steps: best.steps,
    prizes,
    spend: best.spend,
    rolls: best.rolls,
    remaining: best.budget,
    scheduleEnd: planner.scheduleEnd,
    bannersConsidered: planner.bannerCount,
    hasSimulatedSteps: best.steps.some((s) => s.simulated),
  }

  if (best.steps.length === 0) {
    path.note =
      budget.catFood < FOOD_PER_ROLL &&
      budget.rareTickets === 0 &&
      budget.platinumTickets === 0 &&
      budget.legendTickets === 0
        ? 'No rolls banked. Enter your cat food and tickets above and the plan will fill in.'
        : 'Nothing on any scheduled banner is worth spending on from this seed position: no Legend Rare and no unowned S+ or better lands in range. Hold everything and re-check when the next banners are published.'
  }

  return path
}

/* ── Survey (the "look at every banner at once" view) ───────────────────── */

export interface BannerSurvey {
  event: GodfatEvent
  kind: 'banner' | 'platinum' | 'legend'
  isFest: boolean
  from: string | null
  until: string | null
  /** Unowned uber/legend landings within the look-ahead, in roll order. */
  prizes: (PlannedPull & { roll: number })[]
  /** The best of them, by value. */
  best?: PlannedPull & { roll: number }
  /** Guaranteed uber at the current position, when the banner has a set. */
  guaranteed?: PlannedPull
  /** 11 on a guaranteed banner, 15 on a step-up, 0 when it has no set. */
  guaranteedRolls: number
  /**
   * True when `guaranteedRolls` came from the caller's `force_guaranteed`, not
   * from the banner. Everything downstream of it is a what-if, the UI has to
   * say so rather than present it as this banner's real offer.
   */
  guaranteedSimulated: boolean
  /**
   * Where the guaranteed set drops you: it lands on the opposite track, so
   * these are pulls you cannot reach from here any other way without rolling
   * past them. Best unowned uber/legend first, with how many pulls past the
   * set it sits.
   */
  crossover?: PlannedPull & { at: number }
}

/**
 * Every banner side by side at the *current* seed position, what the itinerary
 * chose between. Deliberately not a search: it answers "what does each pool
 * offer me right now", which is the question the timeline's steps answer with
 * the seed moved on.
 */
export function surveyBanners(
  data: GodfatData,
  grouped: GroupedEvents,
  seed: number,
  lastId: number,
  ownedOurIds: ReadonlySet<number>,
  lookAhead = DEFAULTS.lookAhead,
  /** godfat's `force_guaranteed`, see buildPool. 0 = each banner's own. */
  forceGuaranteed = 0,
): BannerSurvey[] {
  const owned = new Set<number>()
  for (const id of ownedOurIds) owned.add(id + 1)

  const entries: { event: GodfatEvent; kind: BannerSurvey['kind'] }[] = [
    ...grouped.ongoing.map((event) => ({ event, kind: 'banner' as const })),
    ...grouped.upcoming.map((event) => ({ event, kind: 'banner' as const })),
    ...grouped.platinum.map((event) => ({ event, kind: 'platinum' as const })),
    ...grouped.legend.map((event) => ({ event, kind: 'legend' as const })),
  ]

  const out: BannerSurvey[] = []
  for (const { event, kind } of entries) {
    const pool = buildPool(data, event, forceGuaranteed)
    if (!pool) continue
    const seq = rollSequence(pool, seed >>> 0, lookAhead, lastId)
    if (seq.length === 0) continue

    const prizes = seq
      .map((cat, i) => ({ ...toPull(data, cat, owned), roll: i + 1 }))
      .filter((p) => p.isNew)

    const guaranteedCat = seq[0].guaranteed

    // What the set crosses you over to. `guaranteed.next` is already linked to
    // the landing cell on the opposite track (seedTracker#fillGuaranteed), so
    // this is a walk, not a second simulation.
    let crossover: (PlannedPull & { at: number }) | undefined
    if (guaranteedCat) {
      let cat = guaranteedCat.next
      for (let at = 1; cat && at <= DEFAULTS.crossoverScan; at++, cat = cat.next) {
        const pull = { ...toPull(data, cat, owned), at }
        if (pull.isNew && (!crossover || pull.value > crossover.value)) crossover = pull
      }
    }

    out.push({
      event,
      kind,
      isFest: isFest(event),
      from: kind === 'banner' ? event.startOn : null,
      until: kind === 'banner' ? event.endOn : null,
      prizes,
      best: prizes.length
        ? prizes.reduce((a, b) => (b.value > a.value ? b : a))
        : undefined,
      guaranteed: guaranteedCat ? toPull(data, guaranteedCat, owned) : undefined,
      guaranteedRolls: pool.guaranteedRolls,
      guaranteedSimulated: forceGuaranteed > 0 && !event.guaranteed && !event.stepUp,
      crossover,
    })
  }

  // Strongest offer first, then soonest.
  return out.sort((a, b) => (b.best?.value ?? 0) - (a.best?.value ?? 0) || (a.best?.roll ?? 0) - (b.best?.roll ?? 0))
}
