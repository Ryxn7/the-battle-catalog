/**
 * Battle Cats gacha roll simulation, a faithful TypeScript port of the roll
 * logic from battle-cats-rolls by Lin Jen-Shin (godfat):
 *   https://gitlab.com/godfat/battle-cats-rolls  (lib/battle-cats-rolls/gacha.rb,
 *   gacha_pool.rb, cat.rb)
 *
 * Copyright (c) 2018-2026, Lin Jen-Shin (godfat), Apache License 2.0.
 * This port: same license terms apply to this file; see NOTICE at repo root.
 *
 * The algorithm (per godfat's implementation, verified against bc.godfat.org):
 * - The game PRNG is xorshift32: s ^= s<<13; s ^= s>>>17; s ^= s<<15 (mod 2^32).
 * - Each roll consumes two seed values: `score = raritySeed % 10000` picks the
 *   rarity band from the banner's rates, then `slotSeed % poolSize` indexes the
 *   banner's ordered cat list for that rarity.
 * - Track B is the same seed stream offset by one advance, that's all it is.
 * - Rolling a rare that duplicates the previous roll on the same track path
 *   rerolls it (game 8.6+): remove the duped slot, advance the seed, pick again.
 *   Each extra advance shifts where you land next and can switch tracks:
 *   nextIndex += floor((track+steps)/2)+1, nextTrack = ((track+steps-1)^1)&1.
 * - Guaranteed-uber sets (11 rolls, or 15 for step-ups) pick the uber with the
 *   *rarity* seed of the final roll in the window, then land on the opposite
 *   track, which is why the guaranteed column "crosses over".
 *
 * IMPORTANT (CLAUDE.md): this math is ported, never guessed. If behavior looks
 * wrong, diff against gacha.rb rather than patching from intuition.
 */

/* ── Rarity codes (godfat/game encoding) ────────────────────────────────── */

export const RARE = 2
export const SUPA = 3
export const UBER = 4
export const LEGEND = 5

export type GodfatRarity = typeof RARE | typeof SUPA | typeof UBER | typeof LEGEND

export const RARITY_BASE = 10000

/* ── PRNG ───────────────────────────────────────────────────────────────── */

/** xorshift32 forward step (gacha.rb#advance_seed). */
export function advanceSeed(seed: number): number {
  let s = seed >>> 0
  s = (s ^ ((s << 13) >>> 0)) >>> 0
  s = (s ^ (s >>> 17)) >>> 0
  s = (s ^ ((s << 15) >>> 0)) >>> 0
  return s
}

/** Inverse step (gacha.rb#retreat_seed), undoes advanceSeed. */
export function retreatSeed(seed: number): number {
  let s = seed >>> 0
  s = (s ^ ((s << 15) >>> 0)) >>> 0
  s = (s ^ ((s << 30) >>> 0)) >>> 0
  s = (s ^ (s >>> 17)) >>> 0
  s = (s ^ ((s << 13) >>> 0)) >>> 0
  s = (s ^ ((s << 26) >>> 0)) >>> 0
  return s
}

/* ── Pool (gacha_pool.rb) ───────────────────────────────────────────────── */

/**
 * A resolved banner: rate bands out of 10000 and the *ordered* godfat-id list
 * per rarity. Order is what the seed indexes into, it must match the game's
 * gacha data exactly, which is why pools come from godfat's build data.
 */
export interface TrackerPool {
  rare: number
  supa: number
  uber: number
  /** 10000 - rare - supa - uber (gacha_pool.rb#legend). */
  legend: number
  slots: Record<GodfatRarity, number[]>
  /** 11 for guaranteed sets, 15 for step-ups, else 0. */
  guaranteedRolls: number
}

/* ── Rolled cell ────────────────────────────────────────────────────────── */

export interface TrackCat {
  /** godfat cat id (our wiki id + 1); -1 when the rarity has no pool. */
  id: number
  rarity: GodfatRarity
  raritySeed: number
  /** raritySeed % 10000, what selected the rarity band. */
  score: number
  slotSeed: number
  /** Index into the rarity's slot list; null when pool empty. */
  slot: number | null
  /** 1-based row number. */
  sequence: number
  /** 0 = A, 1 = B. */
  track: 0 | 1
  /** For rerolled cats: how many extra seed advances the reroll consumed. */
  steps?: number
  /** Where rolling this cat leads (position navigation). */
  next?: TrackCat
  /** Present when this rare duped the previous roll and got rerolled. */
  rerolled?: TrackCat
  /** Present on guaranteed banners: the uber the 11/15-pull window ends on. */
  guaranteed?: TrackCat
  /** 'R' | 'G' suffixes, matching godfat's cell labels. */
  extraLabel: string
}

/** Position label like "3B" / "5AR" / "1AG" (cat.rb#number). */
export function catNumber(cat: TrackCat): string {
  return `${cat.sequence}${cat.track === 0 ? 'A' : 'B'}${cat.extraLabel}`
}

/**
 * Display band label including the "fest" sub-bands godfat shows (cat.rb
 * #rarity_label). Purely cosmetic: thresholds are fixed, not event rates.
 */
export function scoreLabel(score: number): string {
  if (score < 6470) return 'rare'
  if (score < 6970) return 'supa-fest'
  if (score < 9070) return 'supa'
  if (score < 9470) return 'uber-fest'
  if (score < 9970) return 'uber'
  return 'legend'
}

/* ── Pick / position highlighting (route.rb + gacha.rb#finish_picking) ───── */
/*
 * Clicking a future cat on godfat traces the path you'd take to reach it and
 * highlights it, the seed itself never changes (it's your save's fixed seed);
 * only which cells are marked does. This is a faithful port of godfat's
 * finish_picking / fill_picking_single / fill_picking_guaranteed /
 * mark_next_position, using the same `next`-link walk. We return an
 * identity-keyed Map instead of mutating cells (cleaner for React re-renders);
 * the labels match godfat's picked_label vocabulary.
 */

export type PickedLabel = 'picked' | 'next_position' | 'picked_consecutively'

/** gacha.rb#index_and_track, "5A"/"3BR"/"1AG" → [rowIndex, track]. */
function indexAndTrack(marker: string): [number, 0 | 1] {
  const index = parseInt(marker, 10) - 1
  const letter = marker.match(/^\d+(\w)/)?.[1] ?? 'A'
  const track = ((letter.charCodeAt(0) - 65) & 1) as 0 | 1
  return [index, track]
}

/** gacha.rb#dig_cats_from, locate the base (or rerolled) cell for a marker. */
function digCatsFrom(rows: TrackRow[], marker: string): TrackCat | undefined {
  const [index, track] = indexAndTrack(marker)
  const located = rows[index]?.[track === 0 ? 'a' : 'b']
  return marker.includes('R') ? located?.rerolled : located
}

const catFromCell = (cat: TrackCat, which: 'itself' | 'guaranteed') =>
  which === 'guaranteed' ? cat.guaranteed : cat

/** gacha.rb#fill_picking_backtrack_from, walk `next` until `number` matches. */
function fillPickingBacktrackFrom(
  start: TrackCat,
  number: string | RegExp,
  which: 'itself' | 'guaranteed',
  labels: Map<TrackCat, PickedLabel>,
): TrackCat | undefined {
  const path: TrackCat[] = []
  let cat: TrackCat | undefined = start
  while (cat) {
    const checking = catFromCell(cat, which)
    const num = checking ? catNumber(checking) : undefined
    const matched =
      num !== undefined &&
      (typeof number === 'string' ? number === num : number.test(num))
    if (matched) {
      for (const passed of path) labels.set(passed, 'picked')
      return cat
    }
    path.push(cat)
    cat = cat.next
  }
  return undefined
}

function fillPickingBacktrack(
  rows: TrackRow[],
  number: string | RegExp,
  which: 'itself' | 'guaranteed',
  labels: Map<TrackCat, PickedLabel>,
  lastRoll: TrackCat | null,
  position: string,
): TrackCat | undefined {
  const start = lastRoll ?? digCatsFrom(rows, position) ?? rows[0]?.a
  if (!start) return undefined
  return fillPickingBacktrackFrom(start, number, which, labels)
}

/** gacha.rb#fill_picked_consecutively_label, the 11/15-roll guaranteed window. */
function fillPickedConsecutivelyLabel(
  guaranteedRolls: number,
  cat: TrackCat,
  labels: Map<TrackCat, PickedLabel>,
): void {
  const stepUp = guaranteedRolls === 15
  let rolled: TrackCat | undefined = cat
  for (let i = 0; i < guaranteedRolls - 1 && rolled; i++) {
    labels.set(rolled, stepUp && i >= 3 && i < 8 ? 'picked' : 'picked_consecutively')
    rolled = rolled.next
  }
}

/**
 * gacha.rb#finish_picking, highlight the path to the clicked cat.
 * `marker` is the clicked cat's position label (catNumber), e.g. "5A" / "1AG".
 * Returns a Map of cell → label ('' marker falls back to mark_next_position).
 */
export function computePickLabels(
  rows: TrackRow[],
  marker: string,
  guaranteedRolls: number,
  lastRoll: TrackCat | null = null,
): Map<TrackCat, PickedLabel> {
  const labels = new Map<TrackCat, PickedLabel>()
  if (rows.length === 0) return labels

  // No explicit pick → mark_next_position: highlight where you currently are.
  if (!marker) {
    const position = '1A'
    const at = digCatsFrom(rows, position)
    if (at) {
      if (lastRoll && lastRoll.id === at.id && at.rerolled) {
        labels.set(at.rerolled, 'next_position')
      } else {
        labels.set(at, 'next_position')
      }
    }
    return labels
  }

  const picked = digCatsFrom(rows, marker)
  if (!picked) return labels
  if (marker.includes('G') && !picked.guaranteed) return labels

  const position = '1A'
  if (marker.includes('G')) {
    const detected =
      fillPickingBacktrack(rows, `${picked.sequence}${picked.track === 0 ? 'A' : 'B'}${picked.extraLabel}G`, 'guaranteed', labels, lastRoll, position) ?? picked
    const g = detected.guaranteed
    if (!g) return labels
    labels.set(g, 'picked_consecutively')
    if (g.next) labels.set(g.next, 'next_position')
    fillPickedConsecutivelyLabel(guaranteedRolls, detected, labels)
  } else {
    const detected =
      fillPickingBacktrack(rows, marker, 'itself', labels, lastRoll, position) ?? picked
    labels.set(detected, 'picked')
    if (detected.next) labels.set(detected.next, 'next_position')
  }
  return labels
}

/* ── Simulation (gacha.rb) ──────────────────────────────────────────────── */

/** ((track + steps) / 2) + 1, rows skipped after a reroll (integer div). */
const nextIndexDelta = (track: number, steps: number) =>
  Math.floor((track + steps) / 2) + 1

/** ((track + steps - 1) ^ 1) & 1, track after a reroll. */
const nextTrackOf = (track: number, steps: number) =>
  (((track + steps - 1) ^ 1) & 1) as 0 | 1

export interface TrackRow {
  a: TrackCat
  b: TrackCat
}

/**
 * Rolls `count` rows of both tracks from `seed`, then resolves reroll links and
 * guaranteed ubers, the same call sequence as route.rb#prepare_tracks.
 *
 * `lastRolledId`: godfat id of the cat you rolled last in the real game (their
 * `last` URL param). Needed to catch a dupe between your last real roll and
 * row 1A, which would otherwise silently shift your whole track.
 */
export function buildTracks(
  pool: TrackerPool,
  seed: number,
  count: number,
  lastRolledId = 0,
): TrackRow[] {
  const sim = new Gacha(pool, seed)

  let lastRoll: TrackCat | null = null
  if (lastRolledId !== 0) {
    lastRoll = {
      id: lastRolledId,
      rarity: RARE,
      raritySeed: 0,
      score: 0,
      slotSeed: 0,
      slot: null,
      sequence: 0,
      track: 0,
      extraLabel: '',
    }
    sim.lastBoth = [lastRoll, null]
  }

  const rows: TrackRow[] = []
  for (let sequence = 1; sequence <= count; sequence++) {
    rows.push(sim.rollBoth(sequence))
  }

  sim.finishRerolledLinks(rows)
  if (lastRoll) sim.fillCatLinks(rows[0].a, lastRoll)
  if (pool.guaranteedRolls > 0) sim.finishGuaranteed(rows)

  return rows
}

/* ── Rolling forward (route.rb#uri_to_roll + the `next` chain) ──────────── */

/** Where your save's seed sits: the raw seed plus the id you rolled last. */
export interface SeedState {
  seed: number
  /** godfat id of the cat rolled last; 0 when unknown. */
  lastId: number
}

/**
 * The seed state you're in *after* rolling a cell, godfat's `uri_to_roll`
 * (route.rb: `{seed: cat.slot_seed, last: cat.id, pos: '1A'}`). Rolling really
 * does move the seed; the tracker's highlight-only "pick" is a separate thing.
 *
 * The rule holds uniformly for plain, rerolled and guaranteed cells, because
 * Gacha#initialize advances once before the first roll: starting over from
 * `slotSeed` lands exactly on the cell this one's `next` link points at.
 */
export const seedAfter = (cat: TrackCat): SeedState => ({
  seed: cat.slotSeed >>> 0,
  lastId: cat.id > 0 ? cat.id : 0,
})

/**
 * The cells you actually roll, in order, starting from `seed`.
 *
 * The `next` links already encode the true sequence, a duped rare substitutes
 * its rerolled cell and that can switch tracks and skip a row, so this walks
 * the chain rather than reading the grid top-down. gacha.rb's
 * `fill_picked_consecutively_label` walks the same links to mark a guaranteed
 * window, which is why the 11-pull window lines up for free.
 */
/**
 * The cell you actually roll first off a freshly built grid.
 *
 * gacha.rb#finish_last_roll: when row 1A dupes the cat you really rolled last,
 * the game rerolls it, so the cat you get, and the cell the chain starts from
 *, is `1A`'s rerolled cell, not `1A` as printed.
 */
export function firstRolled(rows: TrackRow[], lastRolledId = 0): TrackCat | undefined {
  const head = rows[0]?.a
  if (!head) return undefined
  return head.rerolled && head.rarity === RARE && head.id > 0 && head.id === lastRolledId
    ? head.rerolled
    : head
}

export function rollSequence(
  pool: TrackerPool,
  seed: number,
  count: number,
  lastRolledId = 0,
): TrackCat[] {
  if (count <= 0) return []
  // Rerolls skip rows, and `guaranteed` on the last cell we return is resolved
  // by following another `guaranteedRolls` cells past it.
  const rows = buildTracks(pool, seed, count + pool.guaranteedRolls + 8, lastRolledId)
  let cat: TrackCat | undefined = firstRolled(rows, lastRolledId)

  const seq: TrackCat[] = []
  while (cat && seq.length < count) {
    seq.push(cat)
    cat = cat.next
  }
  return seq
}

/**
 * One guaranteed set: `guaranteedRolls` pulls (11, or 15 on a step-up) whose
 * final slot is the guaranteed uber. Per gacha.rb#fill_guaranteed that uber's
 * slot comes from the *rarity* seed of the window's last cell, so the set is
 * `guaranteedRolls - 1` ordinary pulls plus the uber in place of the last one.
 * Null when the pool has no guaranteed set or the window outruns the sim.
 */
export function guaranteedSet(
  pool: TrackerPool,
  seed: number,
  lastRolledId = 0,
): { pulls: TrackCat[]; uber: TrackCat } | null {
  if (pool.guaranteedRolls <= 0) return null
  const pulls = rollSequence(pool, seed, pool.guaranteedRolls - 1, lastRolledId)
  if (pulls.length < pool.guaranteedRolls - 1) return null
  const uber = pulls[0].guaranteed
  return uber ? { pulls, uber } : null
}

class Gacha {
  pool: TrackerPool
  seed: number
  lastBoth: [TrackCat | null, TrackCat | null] = [null, null]

  constructor(pool: TrackerPool, seed: number) {
    this.pool = pool
    // gacha.rb#initialize advances once before the first roll.
    this.seed = advanceSeed(seed >>> 0)
  }

  /** Returns the current seed, then advances (gacha.rb#roll_seed!). */
  private rollSeed(): number {
    const s = this.seed
    this.seed = advanceSeed(this.seed)
    return s
  }

  rollBoth(sequence: number): TrackRow {
    const aSeed = this.rollSeed()
    const bSeed = this.seed
    // A consumes another seed for its slot; B peeks at it without consuming.
    const a = this.rollCat(aSeed, this.rollSeed(), sequence, 0)
    const b = this.rollCat(bSeed, this.seed, sequence, 1)

    this.fillCatLinks(a, this.lastBoth[0])
    this.fillCatLinks(b, this.lastBoth[1])

    this.lastBoth = [a, b]
    return { a, b }
  }

  private rollCat(
    raritySeed: number,
    slotSeed: number,
    sequence: number,
    track: 0 | 1,
  ): TrackCat {
    const score = raritySeed % RARITY_BASE
    const rarity = this.digRarity(score)
    const cat = this.newCat(rarity, slotSeed, sequence, track)
    cat.raritySeed = raritySeed
    cat.score = score
    return cat
  }

  private digRarity(score: number): GodfatRarity {
    const { rare, supa, uber } = this.pool
    if (score < rare) return RARE
    if (score < rare + supa) return SUPA
    if (score < rare + supa + uber) return UBER
    return LEGEND
  }

  private newCat(
    rarity: GodfatRarity,
    slotSeed: number,
    sequence: number,
    track: 0 | 1,
    extraLabel = '',
  ): TrackCat {
    const slots = this.pool.slots[rarity] ?? []
    let slot: number | null = null
    let id = -1
    if (slots.length > 0) {
      slot = slotSeed % slots.length
      id = slots[slot]
    }
    return {
      id,
      rarity,
      raritySeed: 0,
      score: 0,
      slotSeed,
      slot,
      sequence,
      track,
      extraLabel,
    }
  }

  /** Rare-only dupe rule (cat.rb#duped?). */
  private duped(cat: TrackCat, last: TrackCat | null): boolean {
    return !!last && cat.rarity === RARE && cat.id === last.id && cat.id > 0
  }

  fillCatLinks(cat: TrackCat, last: TrackCat | null): void {
    if (this.duped(cat, last)) {
      // ||= in the original: the same cell can dupe from both A and B paths;
      // rerolling twice would double-consume seeds.
      cat.rerolled ??= this.rerollCat(cat)
      last!.next = cat.rerolled
    } else if (last) {
      last.next = cat
    }
  }

  /** gacha.rb#reroll_cat, remove the duped slot, advance, pick again. */
  private rerollCat(cat: TrackCat): TrackCat {
    const slots = [...(this.pool.slots[cat.rarity] ?? [])]
    let nextSeed = cat.slotSeed
    let slot = cat.slot ?? 0
    let id = cat.id
    let steps = 0

    const maxSteps = slots.filter((s) => s === cat.id).length
    for (let i = 1; i <= maxSteps; i++) {
      nextSeed = advanceSeed(nextSeed)
      slots.splice(slot, 1)
      slot = nextSeed % slots.length
      id = slots[slot]
      steps = i
      if (id !== cat.id) break
    }

    return {
      id,
      rarity: cat.rarity,
      raritySeed: 0,
      score: cat.score,
      slotSeed: nextSeed,
      slot,
      sequence: cat.sequence,
      track: cat.track,
      steps,
      extraLabel: `${cat.extraLabel}R`,
    }
  }

  /** gacha.rb#finish_rerolled_links, wire where each reroll lands next. */
  finishRerolledLinks(rows: TrackRow[]): void {
    rows.forEach((row, index) => {
      ;([row.a, row.b] as const).forEach((cell, track) => {
        const rerolled = cell.rerolled
        if (!rerolled || rerolled.steps === undefined) return

        const nextIndex = index + nextIndexDelta(track, rerolled.steps)
        const nextTrack = nextTrackOf(track, rerolled.steps)
        const nextRow = rows[nextIndex]
        const nextCat = nextRow ? (nextTrack === 0 ? nextRow.a : nextRow.b) : null
        if (nextCat) this.fillCatLinks(nextCat, rerolled)
      })
    })
  }

  /** gacha.rb#finish_guaranteed + #fill_guaranteed. */
  finishGuaranteed(rows: TrackRow[]): void {
    const guaranteedRolls = this.pool.guaranteedRolls
    rows.forEach((row) => {
      for (const cell of [row.a, row.b]) {
        this.fillGuaranteed(rows, guaranteedRolls, cell)
        if (cell.rerolled) this.fillGuaranteed(rows, guaranteedRolls, cell.rerolled)
      }
    })
  }

  private fillGuaranteed(
    rows: TrackRow[],
    guaranteedRolls: number,
    cat: TrackCat,
  ): void {
    const last = this.followCat(cat, guaranteedRolls - 1)
    if (!last) return

    // Ends on A → guaranteed lands same row track B; ends on B → next row A.
    const nextIndex = last.sequence - (last.track ^ 1)
    const nextTrack = (last.track ^ 1) as 0 | 1
    const nextRow = rows[nextIndex]
    const nextCat = nextRow ? (nextTrack === 0 ? nextRow.a : nextRow.b) : null
    if (!nextCat) return

    // Slot uses the *rarity* seed of the window's final grid cell.
    const lastRow = rows[last.sequence - 1]
    if (!lastRow) return
    const guaranteedSlotSeed = (last.track === 0 ? lastRow.a : lastRow.b).raritySeed

    const g = this.newCat(UBER, guaranteedSlotSeed, cat.sequence, cat.track,
      `${cat.extraLabel}G`)
    g.next = nextCat
    cat.guaranteed = g
  }

  private followCat(cat: TrackCat, steps: number): TrackCat | null {
    let cur: TrackCat = cat
    for (let i = 0; i < steps; i++) {
      if (!cur.next) return null
      cur = cur.next
    }
    return cur
  }
}
