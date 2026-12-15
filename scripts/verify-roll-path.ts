/**
 * Exercises the roll-path planner, the two primitives it stands on, and the
 * banner-kind reader under all of them.
 *   Run: node scripts/run-ts.mjs scripts/verify-roll-path.ts [seed] [catFood]
 *
 * Four things get checked, in order of how badly a bug in them would hurt:
 *
 *  0. Banner kinds. The planner only knows a Platinum Capsule from a cat-food
 *     banner because godfat's ball says so, and godfat changed how it says so
 *     on 2026-11-29 (commit 50504612 dropped the gacha-set `rate` tag). For two
 *     weeks every capsule was planned as a cat-food banner and nothing failed.
 *     So: the port is checked against the last tagged ball, and the live ball
 *     gets shape assertions that fail loudly the next time the format moves.
 *  1. `seedAfter` round-trip — the whole click-to-roll feature and every step
 *     of the planner assume that re-simulating from a cell's slotSeed reproduces
 *     the rest of the original sequence exactly. That is godfat's uri_to_roll
 *     rule; if it were wrong, every plan past step one would be fiction. We
 *     re-roll from each of the first 12 positions and demand the remaining cat
 *     ids match the original walk.
 *  2. `rollSequence` vs the grid — the sequence must be the `next` chain, not
 *     column A read downwards, or dupe rerolls silently desynchronise it.
 *  3. The planner itself — printed as a readable itinerary so the advice can be
 *     eyeballed. Numbers here are only as good as the tier snapshot behind them.
 *
 * Two balls, on purpose:
 *  - PINNED (build/bc-en.yaml at a fixed godfat commit) for every check whose
 *    verdict depends on which banners exist: the regression seeds and the 2019
 *    guaranteed era. The era check reads a horizon of seven years of banners,
 *    so against master it drifted as godfat published more, from a pass to a
 *    fail with no code change. Pinned, the same input always gives the same
 *    answer, and a failure means our code changed.
 *  - LIVE (master) for "this week": the planner is about which banner is live
 *    when, so those sections still have to see the real schedule.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'
import {
  BANNER_KINDS_NOTICE,
  BANNER_RATES_NOTICE,
  bannerNotice,
  buildPool,
  groupEvents,
  isCapsule,
  isFest,
  isLegendCapsule,
  isPlatinum,
  trimBall,
  type GodfatData,
  type GodfatEvent,
  type GroupedEvents,
} from '../src/lib/godfat.ts'
import {
  buildTracks,
  catNumber,
  firstRolled,
  guaranteedSet,
  rollSequence,
  seedAfter,
  type TrackCat,
} from '../src/lib/seedTracker.ts'
import {
  planRollPath,
  surveyBanners,
  PRIORITY_LABEL,
  type PlanStep,
  type RollPath,
} from '../src/lib/rollPath.ts'

const here = dirname(fileURLToPath(import.meta.url))
const ballPath = join(here, '..', '..', 'battle-cats-rolls', 'build', 'bc-en.yaml')
const RAW_API =
  'https://gitlab.com/api/v4/projects/godfat%2Fbattle-cats-rolls/repository/files/build%2Fbc-en.yaml/raw'
const HEADERS = { 'User-Agent': 'bc-companion-data-script' }

/**
 * godfat 130a4d11 ("Update app data", 2026-12-08): the newest data update when
 * the planner was fixed for the tagless format, so the deterministic checks run
 * on the format the app actually reads today. Bump it deliberately, and only
 * after re-reading every check's output, never to make a failure go away.
 *
 * Know that the guaranteed-era check ("the planner will actually fire a
 * guaranteed set") sits on a knife edge: it plans from 2019-07-22 across every
 * banner the ball holds, so its verdict moves with the horizon in both
 * directions. With the current code it passes on this pin and on a135a4a8 (the
 * 2026-11-24 ball), but FAILS on the 2026-08 ball; the old code was the
 * reverse. If a pin bump flips it, read the itinerary before calling it a
 * regression, and never pick a pin because it passes.
 */
const PINNED_SHA = '130a4d11e024f5da3974a2b96009cfd87e4e97d2'
/** The day the pinned ball was current, standing in for "today" against it. */
const PINNED_DAY = '2026-12-08'
/**
 * godfat a135a4a8 ("Update event data", 2026-11-24): the last ball that still
 * carried the gacha-set rate tags. Our tag-free reading is checked against it.
 */
const TAGGED_SHA = 'a135a4a8b2178325cecab41c689d2ef79ea7e794'

// run-ts.mjs puts the entry path in argv[2], plain `node --experimental-strip-types`
// does not — take the numeric arguments wherever they land.
const args = process.argv.slice(2).filter((a) => /^\d+$/.test(a))
const seed = Number(args[0] ?? 3717163605)
const catFood = Number(args[1] ?? 9000)
if (!Number.isFinite(seed) || seed <= 0) throw new Error(`bad seed: ${args[0]}`)

async function fetchBall(ref: string): Promise<string> {
  const res = await fetch(`${RAW_API}?ref=${ref}`, { headers: HEADERS })
  if (!res.ok) throw new Error(`GitLab responded ${res.status} for ref ${ref}`)
  return await res.text()
}

/**
 * The live sections have to see the live schedule — the sibling clone's
 * checked-out ball goes stale the moment godfat's team ships a new one, which
 * would silently leave the ongoing/upcoming lists empty and make every plan
 * look like "hold everything". The clone stays as a last resort, with a warning.
 */
async function loadLiveBall(): Promise<string> {
  try {
    return await fetchBall('master')
  } catch (err) {
    console.warn(`! live fetch failed (${String(err)}); falling back to the clone at ${ballPath}`)
    return readFileSync(ballPath, 'utf8')
  }
}

type RawBall = Parameters<typeof trimBall>[0]
const [pinnedText, taggedText, liveText] = await Promise.all([
  fetchBall(PINNED_SHA),
  fetchBall(TAGGED_SHA),
  loadLiveBall(),
])
const pinnedRaw = parse(pinnedText) as RawBall
const taggedRaw = parse(taggedText) as RawBall
const liveRaw = parse(liveText) as RawBall

const pinned = trimBall(pinnedRaw)
const live = trimBall(liveRaw)
const grouped = groupEvents(live)
const nameOf = (id: number) => live.cats[id]?.name[0] ?? pinned.cats[id]?.name[0] ?? `#${id}`

let failures = 0
const check = (ok: boolean, label: string, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? ` — ${detail}` : ''}`)
}

/* ── 0: banner kinds ────────────────────────────────────────────────────── */

console.log(`\n=== banner kinds: our reading vs the last tagged ball (${TAGGED_SHA.slice(0, 8)}) ===`)

// Read the tagged ball twice: as-is (the tags win for non-capsules, exactly as
// before the fix) and with every tag stripped (what we now derive on our own).
const tagged = trimBall(taggedRaw)
const strippedRaw = structuredClone(taggedRaw)
for (const set of Object.values(strippedRaw.gacha ?? {})) delete set.rate
const derived = trimBall(strippedRaw)
const derivedByKey = new Map(derived.events.map((e) => [e.key, e]))

check(
  tagged.kinds.source === 'tags' && derived.kinds.source === 'events',
  'the tagged ball reads as tagged, and stripping the tags really removes them',
  `${tagged.kinds.source} / ${derived.kinds.source}`,
)

// Capsules: godfat's own `platinum` marker must reproduce every tag-era
// Platinum / Legend call, event for event. Not by reading the ball twice
// through trimBall: bannerKind takes the marker before the tag, so that would
// only compare the marker with itself. The tag era's call is read straight off
// the raw set instead. The one expected difference is the 100M download
// capsule: its set carried no tag, so the tag era read it as a cat-food
// banner, and its marker (dl-100m) now makes it an 'other' capsule.
const KNOWN_CAPSULE_DIVERGENCE = ['2025-03-14_961']
const capsuleKind = (e: GodfatEvent) =>
  isPlatinum(e) ? 'platinum' : isLegendCapsule(e) ? 'legend' : isCapsule(e) ? 'other' : 'banner'
const tagEraCall = (e: GodfatEvent) => {
  const tag = taggedRaw.gacha?.[String(e.id)]?.rate
  return tag === 'platinum' || tag === 'legend' ? tag : 'banner'
}
const capsuleDiffs = derived.events.filter((e) => capsuleKind(e) !== tagEraCall(e)).map((e) => e.key)
const agreeing = (kind: string) =>
  derived.events.filter((e) => tagEraCall(e) === kind && capsuleKind(e) === kind).length
check(
  capsuleDiffs.length === KNOWN_CAPSULE_DIVERGENCE.length &&
    capsuleDiffs.every((k) => KNOWN_CAPSULE_DIVERGENCE.includes(k)),
  'the event marker reproduces every tag-era Platinum / Legend call',
  `${agreeing('platinum')} Platinum and ${agreeing('legend')} Legend agree; differs only on ${capsuleDiffs.join(', ') || 'none'}`,
)

// Fests: the tag was per gacha SET, computed from that set's first event
// (crystal_ball.rb#find_or_most_similar), so a later event on the same set that
// ran different rates inherited the first one's tag. Reading each event's own
// rates differs from the tag on 105 events of this ball, and only ONE of those
// differences changes a fest or capsule decision: a Valentine set first run at
// 7000/2500/500 in 2023, re-run in March 2025 as "Uber Rare drop rate doubled"
// at 6500/2500/1000, which is godfat's own `superfest` rate set. The other 104
// move between non-fest kinds ('regular' / 'no_legend' vs '', rates godfat's
// table doesn't name: 64.4/25/10 "double the Uber" weeks, 2018 75/20/5 weeks),
// which nothing downstream tells apart.
const KNOWN_FEST_DIVERGENCE = ['2025-03-17_795']
const festDiffs = tagged.events
  .filter((e) => isFest(e) !== isFest(derivedByKey.get(e.key)!))
  .map((e) => e.key)
check(
  festDiffs.length === KNOWN_FEST_DIVERGENCE.length &&
    festDiffs.every((k) => KNOWN_FEST_DIVERGENCE.includes(k)),
  'deriving kinds from rates changes no fest decision except the one explained',
  festDiffs.join(', ') || 'none',
)
const kindDiffs = tagged.events.filter((e) => e.rate !== derivedByKey.get(e.key)!.rate).length
console.log(`       ${kindDiffs} events change kind label in total, ${festDiffs.length} of them a fest/capsule decision`)

/**
 * Shape assertions: what has to stay true of any ball for the planner's advice
 * to mean anything. Run on the pinned ball (deterministic) and the live one
 * (catches godfat moving the format again).
 */
function shapeChecks(label: string, raw: RawBall, data: GodfatData, g: GroupedEvents) {
  console.log(`\n=== banner kinds: ${label} ===`)
  const k = data.kinds
  console.log(
    `       source ${k.source} · ${k.markedCapsules} marked capsules · ${k.unmatched} of the newest ${k.sampled} banners match no known rate set`,
  )
  const taggedSets = Object.values(raw.gacha ?? {}).filter((s) => s.rate != null).length
  check(
    taggedSets > 0 || k.markedCapsules > 0,
    'the ball still says which events are capsules (rate tags or the platinum marker)',
    `${taggedSets} tagged sets, ${k.markedCapsules} marked events`,
  )
  check(
    k.readable,
    'banner kinds read as readable (no notice shown)',
    k.readable ? '' : k.ratesReadable ? 'the kinds notice would show' : 'the rates notice would show',
  )

  // Independent of the marker: a pool with no Rare and no Super slots is a
  // ticket capsule by definition, and must never be planned as cat food.
  const noRareNoSuper = data.events.filter((e) => e.rare === 0 && e.supa === 0)
  const missed = noRareNoSuper.filter((e) => !isCapsule(e))
  check(
    noRareNoSuper.length > 0 && missed.length === 0,
    'every Uber/Legend-only pool is classified a capsule',
    missed.length ? missed.slice(0, 4).map((e) => e.key).join(', ') : `${noRareNoSuper.length} of ${noRareNoSuper.length}`,
  )
  const inBannerLists = [...g.ongoing, ...g.upcoming, ...g.past].filter(isCapsule)
  check(
    inBannerLists.length === 0,
    'no capsule is listed as a cat-food banner',
    inBannerLists.slice(0, 4).map((e) => `${e.key} ${e.name.slice(0, 30)}`).join(', '),
  )
  check(
    g.platinum.length === 1 && g.legend.length === 1,
    'the current Platinum and Legend Capsules are found',
    `${g.platinum[0]?.key ?? 'none'} / ${g.legend[0]?.key ?? 'none'}`,
  )

  // Independent of the rates: PONOS's own set names ("UBERFEST", "EPICFEST",
  // "SUPERFEST", "Dynasty Fest", "Royalfest", carried by godfat since
  // 7f0ef841) and older event names that still say it.
  const FEST_NAME = /\b(uber|epic|super|dynasty|royal) ?fest\b/i
  const named = data.events.filter(
    (e) => FEST_NAME.test(String(raw.gacha?.[String(e.id)]?.name ?? '')) || FEST_NAME.test(e.name),
  )
  const notFest = named.filter((e) => !isFest(e))
  if (named.length === 0) {
    console.log('       (no event or set is named as a fest, so fest detection has nothing to compare against)')
  } else {
    check(
      notFest.length === 0,
      'every banner named as a fest is detected as one',
      notFest.length
        ? notFest.slice(0, 4).map((e) => `${e.key} kind '${e.rate}'`).join(', ')
        : `${named.length} of ${named.length}`,
    )
  }
}

shapeChecks(`pinned ball ${PINNED_SHA.slice(0, 8)} as of ${PINNED_DAY}`, pinnedRaw, pinned, groupEvents(pinned, PINNED_DAY))
shapeChecks('live ball (master), today', liveRaw, live, grouped)

// The notice says only what is true: when the rates themselves stop reading,
// the rolls are built from them, so it must not promise they are unaffected.
// Two simulated format changes on the pinned ball, one per notice.
{
  console.log('\n=== banner notices on simulated format changes ===')
  const noRates = structuredClone(pinnedRaw)
  for (const ev of Object.values(noRates.events ?? {})) {
    delete ev.rare
    delete ev.supa
    delete ev.uber
  }
  const renamedMarkers = structuredClone(pinnedRaw)
  for (const ev of Object.values(renamedMarkers.events ?? {})) {
    if (ev.platinum != null) ev.platinum = `x-${String(ev.platinum)}`
  }
  check(bannerNotice(pinned.kinds) === null, 'a clean ball shows no notice')
  check(
    bannerNotice(trimBall(noRates).kinds) === BANNER_RATES_NOTICE,
    'rate fields gone: the rates notice (rolls not vouched for)',
  )
  check(
    bannerNotice(trimBall(renamedMarkers).kinds) === BANNER_KINDS_NOTICE,
    'capsule markers renamed: the kinds notice (rolls unaffected)',
  )
}

/** The bug's own symptom: a plan that pays cat food or Rare Tickets for a capsule. */
const capsuleBoughtWithFood = (p: RollPath) =>
  p.steps.filter((s) => isCapsule(s.event) && s.kind !== 'platinum-ticket' && s.kind !== 'legend-ticket')

/* ── 1 + 2: the primitives ──────────────────────────────────────────────── */

/**
 * The three (seed, event) pairs the tracker port was originally verified
 * cell-for-cell against bc.godfat.org — plain, chained-reroll, and guaranteed.
 * The reroll one matters most here: a dupe burns extra seed advances and can
 * switch tracks, so it is the case where a naive "read column A downwards"
 * walk or a wrong seedAfter would diverge. A live banner often rolls 40 clean
 * pulls and proves nothing about it. Read from the pinned ball.
 */
const REGRESSION: { seed: number; event: string; why: string }[] = [
  { seed: 3717163605, event: '2026-07-11_1051', why: 'plain' },
  { seed: 2263031574, event: '2019-11-27_377', why: 'chained rerolls' },
  { seed: 2116007321, event: '2019-07-21_391', why: 'guaranteed set' },
]

type Probe = { seed: number; data: GodfatData; event: GodfatEvent; why: string }
const probe: Probe[] = []
for (const r of REGRESSION) {
  const event = pinned.events.find((e) => e.key === r.event)
  check(!!event, `regression event ${r.event} is in the pinned ball`)
  if (event) probe.push({ seed: r.seed, data: pinned, event, why: r.why })
}
for (const event of [...grouped.ongoing, ...grouped.upcoming, ...grouped.platinum].slice(0, 3)) {
  probe.push({ seed, data: live, event, why: 'live' })
}

console.log(`\n=== primitives (${probe.length} pools) ===`)

for (const { seed: probeSeed, data, event, why } of probe) {
  const pool = buildPool(data, event)
  if (!pool) continue
  const seq = rollSequence(pool, probeSeed, 40)
  console.log(`\n${event.key} [${why}] seed ${probeSeed} "${event.name.slice(0, 44)}"`)

  // 1. Re-rolling from position k must reproduce the tail of the walk.
  let roundTripOk = true
  let firstBad = ''
  for (let k = 1; k <= Math.min(12, seq.length - 1); k++) {
    const at = seedAfter(seq[k - 1])
    const tail = rollSequence(pool, at.seed, seq.length - k, at.lastId)
    if (tail.length !== seq.length - k) {
      roundTripOk = false
      firstBad ||= `after ${catNumber(seq[k - 1])}: walk ran short (${tail.length} of ${seq.length - k})`
    }
    for (let i = 0; i < tail.length; i++) {
      if (tail[i].id !== seq[k + i].id) {
        roundTripOk = false
        firstBad ||= `after ${catNumber(seq[k - 1])}: got ${nameOf(tail[i].id)} where the walk had ${nameOf(seq[k + i].id)} (offset ${i})`
        break
      }
    }
  }
  check(roundTripOk, 'seedAfter round-trip reproduces the walk', firstBad)

  // 1b. The feature contract, at the level the page actually renders: click a
  //     cat, and the re-anchored table's first roll is that cat's `next`. This
  //     is what "the seed changes, not just the highlight" has to mean.
  let anchorOk = true
  let anchorBad = ''
  for (let k = 1; k <= Math.min(12, seq.length - 1); k++) {
    const clicked = seq[k - 1]
    const at = seedAfter(clicked)
    const reRows = buildTracks(pool, at.seed, 20, at.lastId)
    const nowFirst = firstRolled(reRows, at.lastId)
    const expected = clicked.next
    if (!nowFirst || !expected || nowFirst.id !== expected.id) {
      anchorOk = false
      anchorBad ||= `clicking ${catNumber(clicked)} (${nameOf(clicked.id)}) re-anchored on ${
        nowFirst ? nameOf(nowFirst.id) : 'nothing'
      }, expected ${expected ? nameOf(expected.id) : 'nothing'}`
      break
    }
  }
  check(anchorOk, 'clicking a cat re-anchors the table on its next roll', anchorBad)

  // 2. The walk must follow `next`, which the grid's column A does not when a
  //    dupe reroll switches tracks. Recompute it independently and compare.
  const rows = buildTracks(pool, probeSeed, 60)
  const manual: TrackCat[] = []
  let cur: TrackCat | undefined = rows[0].a
  while (cur && manual.length < seq.length) {
    manual.push(cur)
    cur = cur.next
  }
  check(
    manual.length === seq.length && manual.every((c, i) => c.id === seq[i].id),
    'rollSequence === the `next` chain off the grid',
  )

  const rerolls = seq.filter((c) => c.extraLabel.includes('R')).length
  const offA = seq.filter((c) => c.track === 1).length
  console.log(
    `       ${seq.length} pulls walked · ${rerolls} landed on a reroll · ${offA} on track B` +
      ` · first 6: ${seq.slice(0, 6).map((c) => `${catNumber(c)} ${nameOf(c.id)}`).join(', ')}`,
  )

  if (pool.guaranteedRolls > 0) {
    const g = seq[0].guaranteed
    check(!!g, `guaranteed set resolves (${pool.guaranteedRolls} rolls)`,
      g ? `${nameOf(g.id)} at ${catNumber(g)}` : 'missing')

    // The claim the crossover feature rests on: a guaranteed set does not just
    // hand you an uber, it lands you on the OPPOSITE track — which is the only
    // move that gets you there. Checked two ways, because the planner reads the
    // `next` link while the player's seed actually moves via seedAfter.
    if (g) {
      const set = guaranteedSet(pool, probeSeed)
      const windowLast = set ? set.pulls[set.pulls.length - 1].next : undefined
      check(
        !!windowLast && !!g.next && g.next.track === ((windowLast.track ^ 1) as 0 | 1),
        'guaranteed set lands on the opposite track',
        windowLast && g.next
          ? `window ended ${catNumber(windowLast)}, set landed ${catNumber(g.next)}`
          : 'window or landing missing',
      )
      const at = seedAfter(g)
      const afterReal = rollSequence(pool, at.seed, 1, at.lastId)[0]
      check(
        !!afterReal && !!g.next && afterReal.id === g.next.id,
        'rolling the set moves the seed to that landing',
        afterReal && g.next
          ? `${nameOf(afterReal.id)} vs ${nameOf(g.next.id)}`
          : 'no landing',
      )
      const far: string[] = []
      let step = g.next
      for (let i = 0; step && i < 6; i++, step = step.next) far.push(nameOf(step.id))
      console.log(`       far track after the set: ${far.join(' → ')}`)
    }
  }
}

/* ── 3: the planner (live) ──────────────────────────────────────────────── */

// Nothing owned: the harshest case, since every uber counts as new and the
// search has the most to choose between.
const owned = new Set<number>()
const budget = {
  catFood,
  rareTickets: 10,
  platinumTickets: 2,
  legendTickets: 1,
}

console.log(`\n=== survey at seed ${seed} (live) ===`)
const survey = surveyBanners(live, grouped, seed, 0, owned)
for (const s of survey.slice(0, 8)) {
  const best = s.best
  console.log(
    ` ${(s.kind === 'banner' ? `${s.from}→${s.until}` : s.kind.padEnd(11)).padEnd(23)}` +
      ` ${best ? `roll ${String(best.roll).padStart(2)} ${PRIORITY_LABEL[best.priority].padEnd(11)} ${best.name}` : '(nothing new in range)'}` +
      `  [${s.prizes.length} new ubers]  ${s.event.name.slice(0, 34)}`,
  )
}
const surveyCapsuleBanners = survey.filter((s) => s.kind === 'banner' && isCapsule(s.event))
check(
  surveyCapsuleBanners.length === 0,
  'the survey lists no capsule as a cat-food banner',
  surveyCapsuleBanners.slice(0, 3).map((s) => s.event.key).join(', '),
)

console.time('plan')
const path = planRollPath(live, grouped, seed, 0, owned, budget)
console.timeEnd('plan')

console.log(`\n=== itinerary (${path.steps.length} steps, ${path.rolls} rolls) ===`)
console.log(
  `budget in: ${catFood} food, ${budget.rareTickets} rare, ${budget.platinumTickets} plat,` +
    ` ${budget.legendTickets} legend · schedule reaches ${path.scheduleEnd} · ${path.bannersConsidered} banners considered`,
)
if (path.note) console.log(`note: ${path.note}`)

const money = (s: PlanStep) =>
  [
    s.cost.catFood ? `${s.cost.catFood} food` : '',
    s.cost.rareTickets ? `${s.cost.rareTickets} rare tkt` : '',
    s.cost.platinumTickets ? `${s.cost.platinumTickets} plat tkt` : '',
    s.cost.legendTickets ? `${s.cost.legendTickets} legend tkt` : '',
  ].filter(Boolean).join(' + ') || 'free'

path.steps.forEach((s, i) => {
  console.log(
    `\n ${i + 1}. [${s.date}]${s.waited ? ' (wait)' : ''} ${s.kind} × ${s.rolls} — ${money(s)}`,
  )
  console.log(`     ${s.event.name.slice(0, 66)}`)
  console.log(`     ${s.note}`)
  if (s.target) {
    const tier = s.target.base && s.target.priority === 'legend' ? ` · tier ${s.target.base}` : ''
    console.log(`     → ${s.target.position} ${s.target.name} [${PRIORITY_LABEL[s.target.priority]}${tier}]`)
  }
  const extra = s.prizes.filter((p) => p !== s.target)
  if (extra.length) {
    console.log(`     also: ${extra.map((p) => `${p.name} (${PRIORITY_LABEL[p.priority]})`).join(', ')}`)
  }
  console.log(`     seed ${s.seedBefore} → ${s.seedAfter}`)
})

console.log(
  `\nspend: ${path.spend.catFood} food, ${path.spend.rareTickets} rare, ` +
    `${path.spend.platinumTickets} plat, ${path.spend.legendTickets} legend` +
    ` · left: ${path.remaining.catFood} food`,
)
console.log(`prizes: ${path.prizes.map((p) => `${p.name} (${PRIORITY_LABEL[p.priority]})`).join(', ') || 'none'}`)

// The plan must never spend more than it was given.
check(path.spend.catFood <= budget.catFood, 'plan stays inside the cat food budget')
check(path.spend.rareTickets <= budget.rareTickets, 'plan stays inside the rare ticket budget')
check(path.spend.platinumTickets <= budget.platinumTickets, 'plan stays inside the platinum budget')
check(path.spend.legendTickets <= budget.legendTickets, 'plan stays inside the legend budget')
// Steps are an itinerary: the clock only ever moves forward.
check(
  path.steps.every((s, i) => i === 0 || s.date >= path.steps[i - 1].date),
  'step dates are non-decreasing',
)
// Each step must start from where the previous one left the seed.
check(
  path.steps.every((s, i) => i === 0 || s.seedBefore === path.steps[i - 1].seedAfter),
  'each step resumes the shared stream where the last one left it',
)
const foodOnCapsule = capsuleBoughtWithFood(path)
check(
  foodOnCapsule.length === 0,
  'no step pays cat food or Rare Tickets for a capsule',
  foodOnCapsule.slice(0, 3).map((s) => `${s.kind} on ${s.event.key}`).join(', '),
)

/* ── 4: a week that actually had a guaranteed banner (pinned) ────────────── */
//
// EN's live schedule frequently has no guaranteed set at all (2026-08-03: none
// of the 9 published banners runs one), so a plan built against "now" can't
// exercise the guaranteed branch — or the crossover follow-through — at all.
// Re-grouping the ball around an old date makes every banner since then
// "upcoming", which is both the only way to get guaranteed sets into the search
// and the worst case for it: hundreds of banners over a seven-year horizon.
// That horizon is also why it runs on the PINNED ball: on master it grows every
// week, and this verdict was a close call that drifted with it.
const GUARANTEED_DAY = '2019-07-22'
const era = groupEvents(pinned, GUARANTEED_DAY)
const eraSeed = 2116007321
const eraGuaranteed = [...era.ongoing, ...era.upcoming].filter((e) => e.guaranteed || e.stepUp)

console.log(
  `\n=== horizon from ${GUARANTEED_DAY} on the pinned ball: ${eraGuaranteed.length} banner(s) with a set ===`,
)
for (const s of surveyBanners(pinned, era, eraSeed, 0, owned).slice(0, 10)) {
  if (s.guaranteedRolls === 0) continue
  console.log(
    ` ${s.guaranteedRolls}-pull · ${s.event.name.slice(0, 40)}\n` +
      `     set now: ${s.guaranteed?.name ?? '—'} [${s.guaranteed ? PRIORITY_LABEL[s.guaranteed.priority] : '—'}]` +
      `  ·  crosses to: ${s.crossover ? `${s.crossover.name} [${PRIORITY_LABEL[s.crossover.priority]}] ${s.crossover.at} pull(s) past the set` : 'nothing new in range'}`,
  )
}
check(eraGuaranteed.length > 0, 'the historical probe really has a guaranteed banner')

const eraPath = planRollPath(pinned, era, eraSeed, 0, owned, budget, { today: GUARANTEED_DAY })
console.log(`\n=== itinerary (${eraPath.steps.length} steps, ${eraPath.rolls} rolls) ===`)
eraPath.steps.forEach((s, i) => {
  console.log(` ${i + 1}. [${s.date}] ${s.kind} × ${s.rolls} (${s.purpose}) — ${money(s)}`)
  console.log(`     ${s.note}`)
  if (s.target) console.log(`     → ${s.target.position} ${s.target.name} [${PRIORITY_LABEL[s.target.priority]}]`)
})
check(
  eraPath.steps.some((s) => s.kind === 'guaranteed'),
  'the planner will actually fire a guaranteed set when one is available',
)
check(
  eraPath.steps.every((s, i) => i === 0 || s.seedBefore === eraPath.steps[i - 1].seedAfter),
  'the guaranteed-era plan keeps the stream continuous through the set',
)
check(
  eraPath.spend.catFood <= budget.catFood,
  'the guaranteed-era plan stays inside the cat food budget',
)
const eraFoodOnCapsule = capsuleBoughtWithFood(eraPath)
check(
  eraFoodOnCapsule.length === 0,
  'the guaranteed-era plan pays no cat food for a capsule',
  eraFoodOnCapsule.slice(0, 3).map((s) => `${s.kind} on ${s.event.key}`).join(', '),
)

/* ── 5: force_guaranteed ("Simulate guaranteed", live) ───────────────────── */
//
// godfat's route.rb#guaranteed_rolls: a non-zero `force_guaranteed` replaces the
// pool's own count outright, so a banner with no set can still be simulated —
// which is the point, since BC usually ships a guaranteed counterpart later and
// you want to know whether it's worth waiting for. Values come from
// find_cat.erb's select: 2, 7, 11, 15.
console.log('\n=== force_guaranteed ===')
const plain = [...grouped.ongoing, ...grouped.upcoming].find((e) => !e.guaranteed && !e.stepUp)
if (!plain) {
  console.log('  (no plain banner live to force a set onto — skipped)')
} else {
  const real = buildPool(live, plain)
  check(real?.guaranteedRolls === 0, 'the probe banner really has no set of its own')

  for (const n of [2, 7, 11, 15]) {
    const forced = buildPool(live, plain, n)
    const g = forced ? rollSequence(forced, seed, 1)[0]?.guaranteed : undefined
    const set = forced ? guaranteedSet(forced, seed) : null
    check(
      forced?.guaranteedRolls === n && !!g && !!set && set.pulls.length === n - 1,
      `force_guaranteed=${n} simulates an ${n}-roll set`,
      g ? `${nameOf(g.id)} at ${catNumber(g)}, lands ${g.next ? catNumber(g.next) : '—'}` : 'no set',
    )
  }

  // Forcing must not touch anything else about the stream: the same rolls, in
  // the same order, with only the guaranteed column added.
  const before = rollSequence(buildPool(live, plain)!, seed, 20).map((c) => c.id)
  const after = rollSequence(buildPool(live, plain, 11)!, seed, 20).map((c) => c.id)
  check(
    before.length === after.length && before.every((id, i) => id === after[i]),
    'forcing a set changes nothing about the ordinary pulls',
  )
}

// The live schedule usually has no guaranteed banner at all, so this is where a
// player would actually reach for the control: plan the same week as if one ran.
const forcedPath = planRollPath(live, grouped, seed, 0, owned, budget, { forceGuaranteed: 11 })
console.log(
  `\n=== same week, simulating 11-pulls (${forcedPath.steps.length} steps, ${forcedPath.rolls} rolls) ===`,
)
forcedPath.steps.forEach((s, i) => {
  console.log(
    ` ${i + 1}. [${s.date}] ${s.kind} × ${s.rolls}${s.simulated ? ' (SIMULATED)' : ''} — ${money(s)}`,
  )
  if (s.target) console.log(`     → ${s.target.position} ${s.target.name} [${PRIORITY_LABEL[s.target.priority]}]`)
})
check(
  forcedPath.steps.every((s) => s.kind !== 'guaranteed' || s.simulated),
  'every forced set on a plain banner is flagged simulated',
)
check(
  !path.steps.some((s) => s.simulated),
  'the unforced plan flags nothing as simulated',
)
check(
  forcedPath.spend.catFood <= budget.catFood,
  'the simulated plan stays inside the cat food budget',
)

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} CHECK(S) FAILED.`)
process.exit(failures === 0 ? 0 : 1)
