/**
 * Live banner/event data for the Seed Tracker, sourced from godfat's
 * battle-cats-rolls build data, the same data behind bc.godfat.org:
 *   https://gitlab.com/godfat/battle-cats-rolls (build/bc-en.yaml)
 * Copyright (c) 2018-2026, Lin Jen-Shin (godfat), Apache License 2.0.
 *
 * Their team keeps this file current (new banners land days ahead of time),
 * and we deliberately depend on it at runtime rather than vendoring a copy:
 * fetched straight from GitLab's CORS-open raw API, revalidated via the
 * X-Gitlab-Blob-Id header with a cheap HEAD request, and cached in
 * localStorage so repeat visits don't re-download ~2 MB.
 *
 * ID space note (verified, never guessed): godfat ids = our wiki ids + 1
 * (their 449 "Musashi Miyamoto" = our 448; icon files are Uni{id-1}).
 */

import { parse } from 'yaml'
import {
  LEGEND,
  RARE,
  RARITY_BASE,
  SUPA,
  UBER,
  type GodfatRarity,
  type TrackerPool,
} from './seedTracker'

const RAW_URL =
  'https://gitlab.com/api/v4/projects/godfat%2Fbattle-cats-rolls/repository/files/build%2Fbc-en.yaml/raw?ref=master'

/**
 * v2 since 2026-12-11: v1 entries were trimmed by the old rate reader and carry
 * an empty banner kind on every event of a post-2026-11-29 ball (see GachaRate),
 * so they must not be reused. The v1 key is removed on the next write.
 */
const CACHE_KEY = 'godfat-ball-en-v2'
const LEGACY_CACHE_KEYS = ['godfat-ball-en-v1']
/** Fall back to time-based refresh when the blob-id header isn't readable. */
const CACHE_TTL_MS = 6 * 60 * 60 * 1000

/* ── Shapes (trimmed from bc-en.yaml) ───────────────────────────────────── */

export interface GodfatCat {
  /** Form names in order (Normal, Evolved, True, …). */
  name: string[]
  /** Game rarity 0..5 (2=Rare 3=Super 4=Uber 5=Legend). */
  rarity: number
}

/**
 * What KIND of banner an event is, in godfat's own vocabulary: the keys of
 * their predefined rate table (PREDEFINED_RATES below). Used to split the
 * Platinum and Legend Capsules out of the cat-food banners and to spot fest
 * windows for the roll optimizer. '' = matches no known rate set.
 *
 * Where it comes from changed on godfat's side. Balls built before their commit
 * 50504612 (2026-11-29, "Normalize gacha name and rate") carried it as a
 * gacha-set `rate` tag; that tag is gone from every ball since. We now read it
 * per event (see bannerKind): godfat's own capsule marker first, then the
 * set tag when an older ball still has one, then the event's [rare, supa, uber]
 * looked up in the predefined table, which is exactly how godfat produced the
 * tag in the first place (crystal_ball.rb#find_gacha_rate).
 */
export type GachaRate =
  | 'regular'
  | 'no_legend'
  | 'uberfest_legend'
  | 'uberfest'
  | 'superfest_legend'
  | 'superfest'
  | 'dynastyfest'
  | 'royalfest'
  | 'dl_special'
  | 'platinum'
  | 'legend'
  | ''

/**
 * godfat's CrystalBall.predefined_rates, ported verbatim and in their order
 * (the lookup takes the first match): lib/battle-cats-rolls/crystal_ball.rb at
 * master 8ead9c02 (2026-12-11). The table is unchanged since cc62effe added
 * dl_special (2026-09-21). Values are [rare, supa, uber] out of 10000; legend
 * is the remainder. Their 'predicted' and '' ("Customize...") entries carry no
 * rates, so they can never match and are left out.
 * Copyright (c) 2018-2026, Lin Jen-Shin (godfat), Apache License 2.0.
 */
export const PREDEFINED_RATES: ReadonlyArray<
  readonly [Exclude<GachaRate, ''>, readonly [rare: number, supa: number, uber: number]]
> = [
  ['regular', [6970, 2500, 500]], // Regular
  ['no_legend', [7000, 2500, 500]], // Regular without legend
  ['uberfest_legend', [6470, 2600, 900]], // Uberfest / Epicfest
  ['uberfest', [6500, 2600, 900]], // Uberfest / Epicfest without legend
  ['superfest_legend', [6470, 2500, 1000]], // Superfest
  ['superfest', [6500, 2500, 1000]], // Superfest without legend
  ['dynastyfest', [6770, 2500, 700]], // Dynasty Fest
  ['royalfest', [6940, 2500, 500]], // Royalfest
  ['dl_special', [6930, 2500, 500]], // DL Special
  ['platinum', [0, 0, 10000]], // Platinum
  ['legend', [0, 0, 9500]], // Legend
]

/**
 * crystal_ball.rb#find_gacha_rate, which godfat removed in 50504612; ported
 * from its parent 6d4e867b. Same table, same exact-match rule.
 */
export function findGachaRate(e: { rare: number; supa: number; uber: number }): GachaRate {
  for (const [name, [rare, supa, uber]] of PREDEFINED_RATES) {
    if (e.rare === rare && e.supa === supa && e.uber === uber) return name
  }
  return ''
}

/** Fest-class banners, raised uber rates / exclusive ubers (optimizer target). */
export const FEST_RATES: ReadonlySet<GachaRate> = new Set<GachaRate>([
  'uberfest',
  'uberfest_legend',
  'superfest',
  'superfest_legend',
  'dynastyfest',
  'royalfest',
])

export const isFest = (e: { rate: GachaRate }): boolean => FEST_RATES.has(e.rate)
export const isPlatinum = (e: { rate: GachaRate }): boolean => e.rate === 'platinum'
export const isLegendCapsule = (e: { rate: GachaRate }): boolean => e.rate === 'legend'
/** Any ticket-only capsule (Platinum, Legend, or another godfat marks). Never cat food. */
export const isCapsule = (e: { capsule: string | null }): boolean => e.capsule !== null

/**
 * The banner kind of one event. Order matters:
 *  1. godfat's capsule marker. A capsule is never a cat-food banner, whatever
 *     else is known about it.
 *  2. the gacha-set `rate` tag, when an older ball still carries one and it is
 *     a name from godfat's own table (an unknown tag is ignored, so a renamed
 *     vocabulary can't silently erase every fest). On the three tagged balls we
 *     checked, 2026-08 to 2026-11, the marker and the tag agree on every
 *     Platinum and Legend event, 110 to 114 per ball. Not byte-identical to the
 *     old reader: untagged sets on a tagged ball (5 to 13 old events) now get
 *     the table instead of '', and superfest_legend now counts as a fest, which
 *     makes 6 past Superfests fests (2024-02-09_859, 2024-09-27_914,
 *     2025-01-27_956, 2025-10-10_1013, 2026-02-13_1040, 2026-07-11_1051).
 *  3. the event's own rates in godfat's predefined table.
 */
function bannerKind(
  capsule: string | null,
  tag: GachaRate | undefined,
  rates: { rare: number; supa: number; uber: number },
): GachaRate {
  if (capsule !== null) return capsule === 'platinum' || capsule === 'legend' ? capsule : ''
  if (tag !== undefined) return tag
  return findGachaRate(rates)
}

export interface GodfatEvent {
  /** Event key, e.g. "2026-07-11_1051", matches godfat's `event` URL param. */
  key: string
  /** "YYYY-MM-DD" strings; safe to compare lexicographically. */
  startOn: string
  endOn: string
  name: string
  /** Gacha set id, indexes the `gacha` map for the ordered cat pool. */
  id: number
  rare: number
  supa: number
  uber: number
  guaranteed: boolean
  stepUp: boolean
  /** Banner KIND (see GachaRate and bannerKind). */
  rate: GachaRate
  /**
   * godfat's per-event capsule marker, the `platinum` field TsvReader#gacha
   * (lib/battle-cats-rolls/tsv_reader.rb) sets from the RATES (so rare and supa
   * are 0): 'platinum' when uber is 100%; when uber + legend is 100%,
   * 'legend' for a window of a year or more, else 'dl-100m' (the 100M download
   * celebration capsule, bought with its own ticket). Their site reads it to
   * tag events [P] / [L] (view.rb#show_event). Any value is a capsule; only the
   * first two are the Platinum and Legend Capsules. On an older ball with no
   * marker, the Platinum/Legend kind read from its tag. null = cat-food banner.
   */
  capsule: string | null
}

/**
 * Whether this ball still lets us tell banners apart. godfat's data format is
 * theirs to change (it already moved once, 2026-11-29), so rather than
 * silently filing capsules as cat-food banners again, the pages show a notice
 * when `readable` is false.
 */
export interface BannerKinds {
  /** 'tags' = an older ball with gacha-set rate tags; 'events' = read per event. */
  source: 'tags' | 'events'
  /** Events godfat marks as capsules (its `platinum` field). */
  markedCapsules: number
  /** Of the most recent non-capsule events (up to KIND_SAMPLE), how many... */
  sampled: number
  /** ...matched no known rate set (kind ''). */
  unmatched: number
  /**
   * False = too many of those matched no known rate set, which is what a format
   * change that hides or renames the rate fields looks like. The rolls are read
   * from those rates, so then they can't be vouched for either.
   */
  ratesReadable: boolean
  /** False = capsule / fest advice may be wrong; say so in the UI. */
  readable: boolean
}

export interface GodfatData {
  cats: Record<number, GodfatCat>
  /** Gacha set id → ordered godfat cat ids (THE slot order the seed indexes). */
  gacha: Record<number, number[]>
  /** Gacha set id → its `rate` tag. Older balls only; empty since 2026-11-29. */
  gachaRate: Record<number, GachaRate>
  events: GodfatEvent[]
  kinds: BannerKinds
  /** Blob id (or fetch time) the cache was keyed on, shown in the UI footer. */
  fetchedAt: string
}

/**
 * Plain wording for the notices, shared by /seed and /plan so they say the same
 * thing. No em dashes (UI copy rule). The notice sits above the tracks and the
 * plan, which stay on screen: a marker rename can leave most advice right, so
 * it warns rather than hides.
 */
export const BANNER_KINDS_NOTICE =
  "Banner types could not be read from godfat's data, so Platinum, Legend and fest advice may be wrong. Rolls themselves are unaffected."
export const BANNER_RATES_NOTICE =
  "Banner rates could not be read from godfat's data, so the rolls and the advice below may be wrong."

/** The notice to show for this ball, or null when it reads cleanly. */
export function bannerNotice(kinds: BannerKinds): string | null {
  if (kinds.readable) return null
  // Only claim the rolls are fine when the rates were read.
  return kinds.ratesReadable ? BANNER_KINDS_NOTICE : BANNER_RATES_NOTICE
}

/* ── Fetch + cache ──────────────────────────────────────────────────────── */

interface CacheEnvelope {
  blobId: string | null
  fetchedAtMs: number
  data: GodfatData
}

function readCache(): CacheEnvelope | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as CacheEnvelope) : null
  } catch {
    return null
  }
}

function writeCache(envelope: CacheEnvelope): void {
  try {
    // ~1 MB each: don't leave a dead copy eating the storage quota.
    for (const key of LEGACY_CACHE_KEYS) localStorage.removeItem(key)
    localStorage.setItem(CACHE_KEY, JSON.stringify(envelope))
  } catch {
    // Quota exceeded, live without a cache rather than fail the page.
  }
}

async function currentBlobId(): Promise<string | null> {
  try {
    const res = await fetch(RAW_URL, { method: 'HEAD' })
    return res.headers.get('X-Gitlab-Blob-Id')
  } catch {
    return null
  }
}

/**
 * Loads godfat's data, preferring the localStorage copy when GitLab reports
 * the file hasn't changed. Never throws with a stale cache in hand, a network
 * failure degrades to the cached copy instead.
 */
export async function loadGodfatData(): Promise<GodfatData> {
  const cached = readCache()

  if (cached) {
    const blobId = await currentBlobId()
    if (blobId !== null && cached.blobId === blobId) return cached.data
    if (blobId === null && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
      return cached.data
    }
  }

  try {
    const res = await fetch(RAW_URL)
    if (!res.ok) throw new Error(`GitLab responded ${res.status}`)
    const blobId = res.headers.get('X-Gitlab-Blob-Id')
    const data = trimBall(parse(await res.text()))
    writeCache({ blobId, fetchedAtMs: Date.now(), data })
    return data
  } catch (err) {
    if (cached) return cached.data // stale beats broken
    throw err
  }
}

/* ── Trimming (the full ball is ~2 MB; we keep what the tracker needs) ──── */

interface RawBall {
  cats?: Record<string, { name?: unknown; rarity?: unknown }>
  gacha?: Record<
    string,
    { cats?: unknown; rate?: unknown; series_id?: unknown; name?: unknown }
  >
  events?: Record<
    string,
    {
      start_on?: unknown
      end_on?: unknown
      name?: unknown
      id?: unknown
      rare?: unknown
      supa?: unknown
      uber?: unknown
      guaranteed?: unknown
      step_up?: unknown
      /** godfat's capsule marker, see GodfatEvent.capsule. */
      platinum?: unknown
    }
  >
}

const dateStr = (v: unknown): string =>
  v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '')

/**
 * How many of the newest non-capsule events the readability check looks at,
 * and how many of those may match no known rate set before we stop trusting
 * the kinds. Measured on the real balls (2026-08 to 2026-12): 2 to 3 of the
 * newest 200 match nothing (about 1%; over the whole history it's 6%, mostly
 * 2021-2025 "double the Uber" weeks at 64.4/25/10). A format change that hides
 * the rates reads as 100%. Newest by the ball's own dates, never "today", so
 * the same ball always gives the same answer.
 */
const KIND_SAMPLE = 200
const MAX_UNMATCHED_SHARE = 0.25

/** Tag values godfat's table defines; anything else is ignored (see bannerKind). */
const KNOWN_TAGS: ReadonlySet<string> = new Set(PREDEFINED_RATES.map(([name]) => name))
/** Every capsule marker value godfat's TsvReader#gacha can emit. */
const KNOWN_MARKERS: ReadonlySet<string> = new Set(['platinum', 'legend', 'dl-100m'])

function assessKinds(
  events: GodfatEvent[],
  taggedSets: number,
  unknownTags: number,
  markedCapsules: number,
): BannerKinds {
  const newest = events
    .filter((e) => !isCapsule(e))
    .sort((a, b) => b.startOn.localeCompare(a.startOn) || b.key.localeCompare(a.key))
    .slice(0, KIND_SAMPLE)
  const unmatched = newest.filter((e) => e.rate === '').length
  const ratesReadable = newest.length > 0 && unmatched / newest.length <= MAX_UNMATCHED_SHARE
  return {
    source: taggedSets > 0 ? 'tags' : 'events',
    markedCapsules,
    sampled: newest.length,
    unmatched,
    ratesReadable,
    // No tag and no marker anywhere means nothing in the ball says which
    // events are capsules, even if the rate table happens to match a few. A
    // marker or tag outside godfat's known vocabulary means the format moved
    // again (renamed markers would quietly turn both capsules into other
    // capsules; a renamed tag set would erase every fest), and a ball with no
    // Platinum or no Legend capsule at all has never existed.
    readable:
      ratesReadable &&
      (taggedSets > 0 || markedCapsules > 0) &&
      unknownTags === 0 &&
      events.every((e) => e.capsule === null || KNOWN_MARKERS.has(e.capsule)) &&
      events.some(isPlatinum) &&
      events.some(isLegendCapsule),
  }
}

export function trimBall(ball: RawBall): GodfatData {
  const cats: Record<number, GodfatCat> = {}
  for (const [id, cat] of Object.entries(ball.cats ?? {})) {
    cats[Number(id)] = {
      name: Array.isArray(cat.name) ? cat.name.map(String) : [],
      rarity: Number(cat.rarity ?? -1),
    }
  }

  const gacha: Record<number, number[]> = {}
  const gachaRate: Record<number, GachaRate> = {}
  let taggedSets = 0
  let unknownTags = 0
  for (const [id, set] of Object.entries(ball.gacha ?? {})) {
    if (Array.isArray(set.cats)) gacha[Number(id)] = set.cats.map(Number)
    if (set.rate != null) {
      const tag = String(set.rate)
      if (KNOWN_TAGS.has(tag)) {
        gachaRate[Number(id)] = tag as GachaRate
        taggedSets++
      } else unknownTags++
    }
  }

  let markedCapsules = 0
  const events: GodfatEvent[] = Object.entries(ball.events ?? {}).map(
    ([key, e]) => {
      const id = Number(e.id ?? -1)
      const rare = Number(e.rare ?? 0)
      const supa = Number(e.supa ?? 0)
      const uber = Number(e.uber ?? 0)
      const marker = e.platinum == null ? null : String(e.platinum)
      if (marker !== null) markedCapsules++
      const rate = bannerKind(marker, gachaRate[id], { rare, supa, uber })
      return {
        key,
        startOn: dateStr(e.start_on),
        endOn: dateStr(e.end_on),
        name: String(e.name ?? key),
        id,
        rare,
        supa,
        uber,
        guaranteed: Boolean(e.guaranteed),
        stepUp: Boolean(e.step_up),
        rate,
        capsule: marker ?? (rate === 'platinum' || rate === 'legend' ? rate : null),
      }
    },
  )

  return {
    cats,
    gacha,
    gachaRate,
    events,
    kinds: assessKinds(events, taggedSets, unknownTags, markedCapsules),
    fetchedAt: new Date().toISOString(),
  }
}

/* ── Event grouping + pool building ─────────────────────────────────────── */

export interface GroupedEvents {
  ongoing: GodfatEvent[]
  upcoming: GodfatEvent[]
  /** Recently-ended banners (excludes capsules), capped by PAST_WINDOW_DAYS. */
  past: GodfatEvent[]
  /** Just the current Platinum Capsule (0 or 1), its pool barely changes. */
  platinum: GodfatEvent[]
  /** Just the current Legend Capsule (0 or 1). */
  legend: GodfatEvent[]
  /**
   * Every other capsule godfat marks (e.g. 'dl-100m', the 100M download
   * celebration capsule): bought with its own ticket, so never a cat-food
   * banner and not in the planner (we don't know how many you hold). Unlike
   * Platinum / Legend it is time-limited, so it is listed only while running.
   * Oldest first.
   */
  otherCapsules: GodfatEvent[]
}

/**
 * How far back the "Past banners" list reaches. Freddy's ask: regular banners
 * show all upcoming but only ~1 month of history so the list stays scannable.
 */
export const PAST_WINDOW_DAYS = 35

/**
 * The single "current" capsule from a pool's whole history. Platinum and Legend
 * capsule pools stay essentially the same between refreshes (godfat lists one
 * dated event per pool tweak, back to 2017), so showing every one just clutters
 * the picker, Freddy's call. We surface the one running now, or failing that the
 * most recently started (the pool persists even when no event window is open).
 */
function currentCapsule(events: GodfatEvent[], today: string): GodfatEvent[] {
  if (events.length === 0) return []
  const byNewest = (a: GodfatEvent, b: GodfatEvent) => b.startOn.localeCompare(a.startOn)
  const running = events.filter((e) => e.startOn <= today && e.endOn >= today)
  const started = events.filter((e) => e.startOn <= today)
  const pick =
    [...running].sort(byNewest)[0] ??
    [...started].sort(byNewest)[0] ??
    [...events].sort(byNewest)[0]
  return [pick]
}

export function groupEvents(data: GodfatData, today = todayStr()): GroupedEvents {
  const ongoing: GodfatEvent[] = []
  const upcoming: GodfatEvent[] = []
  const past: GodfatEvent[] = []
  const platinumAll: GodfatEvent[] = []
  const legendAll: GodfatEvent[] = []
  const otherCapsules: GodfatEvent[] = []

  const cutoff = daysAgoStr(PAST_WINDOW_DAYS, today)

  for (const e of data.events) {
    if (!(e.id in data.gacha)) continue // no pool data, can't simulate

    // Platinum / Legend capsules are near-static ticket pools: collect them
    // aside and later keep only the current one so the picker isn't 5 years long.
    if (isPlatinum(e)) {
      platinumAll.push(e)
      continue
    }
    if (isLegendCapsule(e)) {
      legendAll.push(e)
      continue
    }
    // Any other capsule is bought with its own ticket: never cat food.
    if (isCapsule(e)) {
      if (e.startOn <= today && e.endOn >= today) otherCapsules.push(e)
      continue
    }

    if (e.endOn < today) {
      if (e.endOn >= cutoff) past.push(e) // only the last ~month of banners
    } else if (e.startOn > today) upcoming.push(e)
    else ongoing.push(e)
  }

  ongoing.sort((a, b) => a.startOn.localeCompare(b.startOn))
  upcoming.sort((a, b) => a.startOn.localeCompare(b.startOn))
  past.sort((a, b) => b.startOn.localeCompare(a.startOn))
  otherCapsules.sort((a, b) => a.startOn.localeCompare(b.startOn))

  return {
    ongoing,
    upcoming,
    past,
    platinum: currentCapsule(platinumAll, today),
    legend: currentCapsule(legendAll, today),
    otherCapsules,
  }
}

const todayStr = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** "YYYY-MM-DD" `days` before `from`, used for the past-banner cutoff. */
const daysAgoStr = (days: number, from = todayStr()): string => {
  const d = new Date(`${from}T00:00:00`)
  d.setDate(d.getDate() - days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Builds the tracker pool for an event: rate bands + ordered slots grouped by
 * rarity (gacha_pool.rb#slots, order within each rarity preserves the gacha
 * set's order, which the seed indexes).
 */
/**
 * The "Simulate guaranteed" choices, verbatim from godfat's find_cat.erb
 * (`[nil, 2, 7, 11, 15]`). 0 = off, i.e. use whatever the banner really runs.
 */
export const SIMULATE_GUARANTEED = [0, 2, 7, 11, 15] as const

export function buildPool(
  data: GodfatData,
  event: GodfatEvent,
  /**
   * godfat's `force_guaranteed` URL param: pretend the banner runs a guaranteed
   * set of this many rolls even when it doesn't. route.rb#guaranteed_rolls -
   * zero means "use the event's own", anything else overrides it outright.
   * Useful because BC usually ships a guaranteed counterpart of a banner later,
   * and you want to know now whether it's worth waiting for.
   */
  forceGuaranteedRolls = 0,
): TrackerPool | null {
  const setCats = data.gacha[event.id]
  if (!setCats || setCats.length === 0) return null

  const slots: Record<GodfatRarity, number[]> = {
    [RARE]: [],
    [SUPA]: [],
    [UBER]: [],
    [LEGEND]: [],
  }
  for (const id of setCats) {
    const rarity = data.cats[id]?.rarity
    if (rarity === RARE || rarity === SUPA || rarity === UBER || rarity === LEGEND) {
      slots[rarity].push(id)
    }
  }
  if (Object.values(slots).every((s) => s.length === 0)) return null

  // gacha_pool.rb#guaranteed_rolls: guaranteed → 11, step-up → 15, else 0 -
  // unless the caller forced one, exactly as route.rb#guaranteed_rolls does.
  const guaranteedRolls =
    forceGuaranteedRolls > 0
      ? forceGuaranteedRolls
      : event.guaranteed
        ? 11
        : event.stepUp
          ? 15
          : 0

  return {
    rare: event.rare,
    supa: event.supa,
    uber: event.uber,
    legend: RARITY_BASE - event.rare - event.supa - event.uber,
    slots,
    guaranteedRolls,
  }
}
