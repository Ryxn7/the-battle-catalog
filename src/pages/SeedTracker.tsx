import { useEffect, useMemo, useState } from 'react'
import { wikiCdnUrl } from '../lib/wikiCdn'
import { useUserCats } from '../hooks/useUserCats'
import RollPlanner from '../components/RollPlanner'
import { useSeedSession } from '../hooks/useSeedSession'
import { isTooBig, parseSeed, setDeviceState } from '../lib/seedState'
import {
  bannerNotice,
  buildPool,
  groupEvents,
  loadGodfatData,
  SIMULATE_GUARANTEED,
  type GodfatData,
  type GodfatEvent,
} from '../lib/godfat'
import {
  buildTracks,
  catNumber,
  computePickLabels,
  firstRolled,
  LEGEND,
  RARE,
  SUPA,
  UBER,
  type PickedLabel,
  type TrackCat,
  type TrackRow,
} from '../lib/seedTracker'
import { ExternalLink, Reset, Trace, Undo } from '../components/icons'
import {
  Badge,
  EmptyState,
  Explainer,
  Footnote,
  GhostButton,
  LoadFailed,
  LoadingState,
  PageHeader,
  PageStack,
  Panel,
  Segmented,
  SyncError,
} from '../components/ui'

/** godfat rarity code → our theme's rarity CSS variable. */
const RARITY_VAR: Record<number, string> = {
  [RARE]: 'var(--color-rarity-rare)',
  [SUPA]: 'var(--color-rarity-super)',
  [UBER]: 'var(--color-rarity-uber)',
  [LEGEND]: 'var(--color-rarity-legend)',
}

const RARITY_WORD: Record<number, string> = {
  [RARE]: 'Rare',
  [SUPA]: 'Super Rare',
  [UBER]: 'Uber Rare',
  [LEGEND]: 'Legend Rare',
}

const COUNT_OPTIONS = [
  ['50', '50'],
  ['100', '100'],
  ['200', '200'],
] as const

/** Cat icon straight off the wiki CDN: godfat id − 1 = uni number. */
function CatIcon({ godfatId, size = 30 }: { godfatId: number; size?: number }) {
  const [failed, setFailed] = useState(false)
  if (godfatId <= 0 || failed) return null
  const uni = String(godfatId - 1).padStart(3, '0')
  return (
    <img
      src={wikiCdnUrl(`Uni${uni} f00.png`)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="sprite shrink-0 rounded-md bg-zinc-800 object-contain"
      style={{ height: size, width: size }}
    />
  )
}

/** Highlight class for a pick-path label (matches godfat's picked_label roles). */
function pickClass(label?: PickedLabel): string {
  switch (label) {
    // Kept light because these washes stack on an Uber row's own white/3 tint,
    // and the purple Uber name has the least contrast to spare. Measured on that
    // stack: /8 next = 4.6:1, /6 picked = 4.8:1, amber /8 = 4.6:1. The previous
    // washes (/20 next, /10 picked and amber) measure 3.5:1 and 4.4:1 now that
    // the accent is cyan (about twice as luminous as vermilion). The ring is
    // what sets "next" apart from "picked".
    case 'next_position':
      return 'bg-accent/8 ring-1 ring-inset ring-accent/50'
    case 'picked':
      return 'bg-accent/6'
    case 'picked_consecutively':
      return 'bg-amber-400/8'
    default:
      return ''
  }
}

/**
 * The path-trace action, split out from the cat itself. godfat has both on
 * every cell, the cell background traces the rolls leading to it, the cat's
 * own name/art is a link that actually rolls, so keeping them as two controls
 * preserves the trace while making a click on the cat do the obvious thing.
 */
function TraceButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Trace the rolls that lead here"
      title="Trace the rolls that lead here. Highlights only, your seed does not move."
      // 24px is fine for a mouse, but on touch it sits right beside the cat,
      // which ROLLS (moves your seed), so a near miss costs a real action.
      className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-zinc-600 transition hover:bg-white/[0.08] hover:text-accent touch:h-10 touch:w-10"
    >
      <Trace size={14} />
    </button>
  )
}

type RollHandler = (cat: TrackCat, name: string) => void

function CatCell({
  cat,
  data,
  label,
  onPick,
  onRoll,
}: {
  cat: TrackCat
  data: GodfatData
  label?: PickedLabel
  onPick: (marker: string) => void
  onRoll: RollHandler
}) {
  const nameOf = (id: number) => data.cats[id]?.name[0] ?? (id === -1 ? 'N/A' : `#${id}`)
  const name = nameOf(cat.id)
  const color = RARITY_VAR[cat.rarity]
  const big = cat.rarity === UBER || cat.rarity === LEGEND

  // On a dupe you don't keep this cat, the game rerolls it, so rolling this
  // cell lands you on the rerolled cat and its seed, not this one's.
  const rolled = cat.rerolled ?? cat
  const rolledName = nameOf(rolled.id)

  return (
    <div className={`flex w-full flex-col gap-1 rounded-lg px-1.5 py-1 transition ${pickClass(label)}`}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onRoll(rolled, rolledName)}
          title={`${name}. ${RARITY_WORD[cat.rarity]}, score ${cat.score}. Click to roll here: your seed moves to just after this pull${
            cat.rerolled ? `, keeping ${rolledName}` : ''
          }.`}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left transition hover:bg-white/[0.06]"
        >
          <CatIcon godfatId={cat.id} />
          <span
            className={`min-w-0 truncate text-sm ${big ? 'font-semibold' : 'text-zinc-300'}`}
            style={big ? { color } : undefined}
          >
            {name}
          </span>
        </button>
        <TraceButton onClick={() => onPick(catNumber(cat))} />
        <span className="shrink-0 text-[11px] tabular-nums text-zinc-600">{cat.score}</span>
      </div>
      {cat.rerolled && (
        <p className="pl-1 text-[11px] leading-tight text-amber-300/90">
          Dupe, becomes <span className="font-medium">{rolledName}</span>
          {cat.rerolled.next && (
            <span className="text-zinc-500"> · you land at {catNumber(cat.rerolled.next)}</span>
          )}
        </p>
      )}
    </div>
  )
}

function GuaranteedCell({
  cat,
  data,
  label,
  onPick,
  onRoll,
}: {
  cat: TrackCat | undefined
  data: GodfatData
  label?: PickedLabel
  onPick: (marker: string) => void
  onRoll: RollHandler
}) {
  if (!cat) return <span className="text-[11px] text-zinc-600">None</span>
  const name = data.cats[cat.id]?.name[0] ?? `#${cat.id}`
  return (
    <div className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-1 transition ${pickClass(label)}`}>
      <button
        type="button"
        onClick={() => onRoll(cat, name)}
        title={`${name}. Click to roll the whole guaranteed set: your seed moves to just after it.`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left transition hover:bg-white/[0.06]"
      >
        <CatIcon godfatId={cat.id} size={26} />
        <div className="min-w-0">
          <p
            className="truncate text-xs font-medium"
            style={{ color: RARITY_VAR[cat.rarity] }}
            title={name}
          >
            {name}
          </p>
          {cat.next && <p className="text-[11px] text-zinc-500">then {catNumber(cat.next)}</p>}
        </div>
      </button>
      <TraceButton onClick={() => onPick(catNumber(cat))} />
    </div>
  )
}

/**
 * Whether a banner runs a guaranteed set, for the picker's labels. godfat's
 * ball data carries the flag per event, so this is read, not inferred, and
 * it's worth seeing before you pick, because the guaranteed set is the only
 * move that crosses the seed to the other track.
 */
const setLabel = (e: GodfatEvent): string =>
  e.guaranteed ? ' · 11-pull guaranteed' : e.stepUp ? ' · 15-pull step-up' : ''

const selectCls =
  'w-full rounded-lg bg-zinc-800 px-3 py-2 text-sm text-zinc-100 transition hover:ring-zinc-700 focus:ring-zinc-600'

export default function SeedTracker() {
  const [data, setData] = useState<GodfatData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Owned cats (our ids) drive the roll planner's "don't own yet" logic.
  const { rows: ownedRows, ...collection } = useUserCats()
  const ownedOurIds = useMemo(() => {
    const s = new Set<number>()
    for (const [id, row] of ownedRows) if (row.owned) s.add(id)
    return s
  }, [ownedRows])

  // The seed session is shared with the Roll Plan tab, both have to agree on
  // where the stream currently sits, since rolling here moves it there too.
  const { seedInput, lastId, eventKey, count, forceGuaranteed, history, deviceSeed, ...session } =
    useSeedSession()

  useEffect(() => {
    loadGodfatData()
      .then(setData)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : String(err)))
  }, [])

  const grouped = useMemo(() => (data ? groupEvents(data) : null), [data])

  const seed = useMemo(() => parseSeed(seedInput), [seedInput])

  const event: GodfatEvent | null = useMemo(() => {
    if (!data || !grouped) return null
    // The one picked earlier may since have left godfat's data.
    const picked = data.events.find((e) => e.key === eventKey && e.id in data.gacha)
    if (picked) return picked
    return grouped.ongoing[0] ?? grouped.upcoming[0] ?? null
  }, [data, grouped, eventKey])

  const pool = useMemo(
    () => (data && event ? buildPool(data, event, forceGuaranteed) : null),
    [data, event, forceGuaranteed],
  )

  /** True when the guaranteed columns are a what-if, not this banner's offer. */
  const simulated = forceGuaranteed > 0 && !!event && !event.guaranteed && !event.stepUp

  // `lastId` matters: if row 1A dupes the cat you actually rolled last, the
  // whole track shifts. Rolling through the table keeps it accurate for free.
  const rows: TrackRow[] | null = useMemo(
    () => (pool && seed !== null ? buildTracks(pool, seed, count, lastId) : null),
    [pool, seed, count, lastId],
  )

  // Which future roll the user clicked to trace a path to (godfat's `pick`).
  const [pick, setPick] = useState('')
  // A pick marker only means something for the current seed/banner/length.
  useEffect(() => setPick(''), [seed, event?.key, count, lastId])

  /**
   * godfat's `finish_picking` walks the chain from `gacha.last_roll`, so the
   * trace needs the same stand-in for your real previous roll that buildTracks
   * builds internally, otherwise a dupe on row 1A anchors the path one cell
   * off. `firstRolled` resolves the cell that roll leads to, dupe and all.
   */
  const lastRoll = useMemo<TrackCat | null>(() => {
    if (!rows || !lastId) return null
    const next = firstRolled(rows, lastId)
    if (!next) return null
    return {
      id: lastId,
      rarity: RARE,
      raritySeed: 0,
      score: 0,
      slotSeed: 0,
      slot: null,
      sequence: 0,
      track: 0,
      extraLabel: '',
      next,
    }
  }, [rows, lastId])

  const pickLabels = useMemo(
    () => (rows ? computePickLabels(rows, pick, pool?.guaranteedRolls ?? 0, lastRoll) : null),
    [rows, pick, pool, lastRoll],
  )

  if (loadError && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-xl bg-zinc-900 p-8 text-center">
        <p className="text-sm text-red-300">Couldn&rsquo;t load banner data: {loadError}</p>
        <p className="mt-2 text-xs text-zinc-500">
          Banner data streams from godfat&rsquo;s battle-cats-rolls project on GitLab. Check your
          connection and reload.
        </p>
      </div>
    )
  }

  if (!data || !grouped) {
    return (
      <LoadingState>Loading live banner data from godfat&rsquo;s battle-cats-rolls&hellip;</LoadingState>
    )
  }

  if (session.loading) return <LoadingState>Loading your seed&hellip;</LoadingState>
  if (session.loadError) return <LoadFailed title="Seed Tracker" sources={[session, collection]} />

  const hasGuaranteed = (pool?.guaranteedRolls ?? 0) > 0
  const notice = bannerNotice(data.kinds)

  const listed = Object.values(grouped).some((events: GodfatEvent[]) =>
    events.some((e) => e.key === event?.key),
  )
  const bannerOptions = (
    <>
      {/* A list without the banner on screen would name another one as picked. */}
      {event && !listed && (
        <optgroup label="Picked earlier">
          <option value={event.key}>
            {event.startOn} · {event.name}
            {setLabel(event)}
          </option>
        </optgroup>
      )}
      {grouped.ongoing.length > 0 && (
        <optgroup label="Ongoing">
          {grouped.ongoing.map((e) => (
            <option key={e.key} value={e.key}>
              {e.startOn} · {e.name}
              {setLabel(e)}
            </option>
          ))}
        </optgroup>
      )}
      {grouped.upcoming.length > 0 && (
        <optgroup label="Upcoming">
          {grouped.upcoming.map((e) => (
            <option key={e.key} value={e.key}>
              {e.startOn} · {e.name}
              {setLabel(e)}
            </option>
          ))}
        </optgroup>
      )}
      {grouped.past.length > 0 && (
        <optgroup label="Past (recent)">
          {grouped.past.map((e) => (
            <option key={e.key} value={e.key}>
              {e.startOn} · {e.name}
              {setLabel(e)}
            </option>
          ))}
        </optgroup>
      )}
      {(grouped.platinum.length > 0 ||
        grouped.legend.length > 0 ||
        grouped.otherCapsules.length > 0) && (
        <optgroup label="Special capsules (current)">
          {[...grouped.platinum, ...grouped.legend, ...grouped.otherCapsules].map((e) => (
            <option key={e.key} value={e.key}>
              {e.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  )

  return (
    <PageStack>
      <PageHeader
        title="Seed Tracker"
        lead="Your save's hidden seed decides every future rare-capsule roll. Here is what it holds."
      />

      <Explainer summary="Your seed only changes when you roll, so every pull ahead is already decided. Track A is your current path; B is the parallel one you shift onto after a duplicate reroll or a guaranteed set.">
        Your game save carries a hidden <span className="text-zinc-100">seed</span> that fully
        determines every future rare-capsule roll, and it only changes when you roll. Track{' '}
        <span className="text-zinc-100">A</span> is your current path;{' '}
        <span className="text-zinc-100">B</span> is the parallel path you shift onto when a{' '}
        <span className="text-amber-300">duplicate rare</span> gets rerolled or a{' '}
        <span className="text-zinc-100">guaranteed uber</span> set ends. A{' '}
        <span className="text-zinc-100">slot</span> is the position a roll lands on in the
        banner&rsquo;s ordered cat list, and a{' '}
        <span className="text-zinc-100">guaranteed step</span> is the pull in a set that always
        yields an uber. Don&rsquo;t know your seed?{' '}
        <a
          href="https://bc-seek.godfat.org/seek"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-accent underline underline-offset-2 hover:brightness-125"
        >
          Find it with godfat&rsquo;s seeker
          <ExternalLink size={11} />
        </a>{' '}
        (roll about 10 rare capsules and note what you got), then paste the seed, or the whole
        result URL, below.
      </Explainer>

      {/* godfat's data format is theirs to change. When it stops telling us
          which events are capsules or fests (or its rates stop reading), say so
          above the tracks and the plan rather than let a guess pass silently. */}
      {notice && <SyncError tone="caution" message={notice} />}

      {/* Controls. The seed and the banner are what you actually change; the
          two what-if switches sit under them at label weight rather than
          competing in one undifferentiated row of five controls. */}
      <Panel tour="seed">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Your seed
            </span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Seed (or paste a godfat URL)…"
              value={seedInput}
              onChange={(e) =>
                session.setSeedInput(e.target.value, (key) => data.events.some((ev) => ev.key === key))
              }
              className={`${selectCls} tabular-nums placeholder:text-zinc-600`}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Banner
            </span>
            <select
              value={event?.key ?? ''}
              onChange={(e) => setDeviceState({ eventKey: e.target.value })}
              className={selectCls}
              aria-label="Gacha banner"
            >
              {bannerOptions}
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/5 pt-4">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-zinc-500">Rolls shown</span>
            <Segmented
              options={COUNT_OPTIONS}
              value={String(count) as '50' | '100' | '200'}
              onChange={(v) => setDeviceState({ count: Number(v) })}
              ariaLabel="How many rolls to show"
            />
          </div>
          {/* godfat's "Simulate guaranteed" (force_guaranteed). BC usually ships
              a guaranteed counterpart of a banner later, so this answers "is it
              worth waiting for one?", and it's the only way to see the track
              crossover on a banner that doesn't run a set yet. */}
          <label className="flex items-center gap-2.5">
            <span
              className="text-xs font-medium text-zinc-500"
              title="Show a guaranteed set even when this banner doesn't run one. Useful when you expect a guaranteed counterpart to show up later."
            >
              Simulate guaranteed
            </span>
            <select
              value={forceGuaranteed}
              onChange={(e) => setDeviceState({ forceGuaranteed: Number(e.target.value) })}
              className="rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs tabular-nums text-zinc-200 transition hover:ring-zinc-700 focus:ring-zinc-600"
              aria-label="Simulate a guaranteed set of this many rolls"
            >
              {SIMULATE_GUARANTEED.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Off' : `${n} rolls`}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Banner facts, attached to the banner that produced them. */}
        {event && pool && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/5 pt-4 text-xs text-zinc-500">
            <span className="font-medium text-zinc-300">{event.name}</span>
            <span className="tabular-nums">
              {event.startOn} to {event.endOn}
            </span>
            <span>
              Rates: <span style={{ color: RARITY_VAR[RARE] }}>{pool.rare / 100}%</span> /{' '}
              <span style={{ color: RARITY_VAR[SUPA] }}>{pool.supa / 100}%</span> /{' '}
              <span style={{ color: RARITY_VAR[UBER] }}>{pool.uber / 100}%</span>
              {pool.legend > 0 && (
                <>
                  {' '}
                  / <span style={{ color: RARITY_VAR[LEGEND] }}>{pool.legend / 100}%</span>
                </>
              )}
            </span>
            {hasGuaranteed &&
              (simulated ? (
                <Badge
                  tone="success"
                  title="This banner does not run a guaranteed set. You are looking at what one would do from here, including the track crossover, not at something you can buy today."
                >
                  Simulating a {pool.guaranteedRolls}-roll set. This banner has none
                </Badge>
              ) : (
                <Badge tone="caution">Guaranteed uber every {pool.guaranteedRolls} rolls</Badge>
              ))}
          </div>
        )}
      </Panel>

      {deviceSeed && (
        <section
          aria-label="Another seed in this browser"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-amber-500/12 px-4 py-3 text-xs text-amber-300"
        >
          <span className="min-w-0 flex-1 basis-60 leading-relaxed">
            This browser also has its own seed from before seeds were synced,{' '}
            <span className="font-semibold tabular-nums">{deviceSeed.seedInput}</span>
            {deviceSeed.history.length > 0 &&
              ` (${deviceSeed.history.length} roll${deviceSeed.history.length === 1 ? '' : 's'} in)`}
            . The one above is saved to your account.
          </span>
          <GhostButton onClick={session.keepDeviceSeed}>Use that one</GhostButton>
          <GhostButton onClick={session.dropDeviceSeed}>Forget it</GhostButton>
        </section>
      )}

      {/* Rolls clicked this session. The seed really moved, so there has to be
          a way back, godfat relies on the browser's back button for this. */}
      {history.length > 0 && (
        <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-accent/[0.07] px-4 py-3 text-xs ring-1 ring-inset ring-accent/25">
          <span className="text-zinc-300">
            Rolled <span className="font-semibold text-accent">{history.length}</span> time
            {history.length === 1 ? '' : 's'} from your original seed
          </span>
          <span className="min-w-0 flex-1 truncate text-zinc-500">
            {history.map((h) => `${h.from} ${h.name}`).join(' → ')}
          </span>
          <GhostButton onClick={session.undoRoll}>
            <Undo size={13} />
            Undo
          </GhostButton>
          <GhostButton onClick={session.resetRolls}>
            <Reset size={13} />
            Back to start
          </GhostButton>
        </section>
      )}

      {/* The first steps of the route, from the same engine as /plan. */}
      {collection.loadError ? (
        <SyncError message={collection.loadError} onRetry={collection.retryLoad} />
      ) : seed !== null && (
        <RollPlanner
          data={data}
          grouped={grouped}
          seed={seed}
          lastId={lastId}
          ownedOurIds={ownedOurIds}
        />
      )}

      {/* Tracks */}
      {seed === null ? (
        <EmptyState>
          {isTooBig(seedInput)
            ? 'That number is too big to be a seed. The largest one is 4294967295, so check for an extra digit.'
            : 'Enter your seed above to see your future rolls.'}
        </EmptyState>
      ) : !rows ? (
        <EmptyState>This banner has no pool data to simulate.</EmptyState>
      ) : (
        <section className="space-y-2.5" aria-label="Upcoming rolls">
          <div className="flex flex-wrap items-center gap-2 text-xs leading-relaxed text-zinc-500">
            {pick ? (
              <>
                <span className="text-accent-2">
                  Tracing path to {pick}. Highlighted rolls are the ones you&rsquo;d spend to get
                  there.
                </span>
                <GhostButton onClick={() => setPick('')}>Clear</GhostButton>
              </>
            ) : (
              <span>
                Tip: click a cat to <span className="text-zinc-200">roll to it</span>. Your seed
                moves to just after that pull and the table re-anchors, so row 1 becomes your next
                roll. Use the{' '}
                <Trace size={12} className="inline align-[-1px] text-zinc-400" /> button instead to
                just trace the rolls that lead there, leaving the seed alone.
              </span>
            )}
          </div>

          {/* Desktop: the four columns side by side, which is how the two tracks
              are meant to be compared. */}
          {/* overflow-x-auto, not hidden: between md and ~1000px (phone landscape,
              iPad portrait) long names widen the columns and the last one was
              being cut off with no way to reach it. */}
          <div className="hidden overflow-x-auto rounded-xl bg-zinc-900 md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-white/5 text-[11px] uppercase tracking-wide text-zinc-500">
                  <th className="w-10 px-3 py-2.5 text-right font-medium">#</th>
                  <th className="px-3 py-2.5 font-medium">Track A</th>
                  {hasGuaranteed && <th className="w-44 px-3 py-2.5 font-medium">A guaranteed</th>}
                  <th className="px-3 py-2.5 font-medium">Track B</th>
                  {hasGuaranteed && <th className="w-44 px-3 py-2.5 font-medium">B guaranteed</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => {
                  const uberRow = row.a.rarity >= UBER || row.b.rarity >= UBER
                  return (
                    <tr
                      key={i}
                      className={`border-b border-white/[0.03] transition-colors hover:bg-white/[0.02] ${
                        uberRow ? 'bg-white/[0.03]' : ''
                      }`}
                    >
                      <td className="px-3 py-2 text-right align-top text-xs tabular-nums text-zinc-600">
                        {i + 1}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <CatCell
                          cat={row.a}
                          data={data}
                          label={pickLabels?.get(row.a)}
                          onPick={setPick}
                          onRoll={session.rollTo}
                        />
                      </td>
                      {hasGuaranteed && (
                        <td className="px-3 py-2 align-top">
                          <GuaranteedCell
                            cat={row.a.guaranteed}
                            data={data}
                            label={row.a.guaranteed ? pickLabels?.get(row.a.guaranteed) : undefined}
                            onPick={setPick}
                            onRoll={session.rollTo}
                          />
                        </td>
                      )}
                      <td className="px-3 py-2 align-top">
                        <CatCell
                          cat={row.b}
                          data={data}
                          label={pickLabels?.get(row.b)}
                          onPick={setPick}
                          onRoll={session.rollTo}
                        />
                      </td>
                      {hasGuaranteed && (
                        <td className="px-3 py-2 align-top">
                          <GuaranteedCell
                            cat={row.b.guaranteed}
                            data={data}
                            label={row.b.guaranteed ? pickLabels?.get(row.b.guaranteed) : undefined}
                            onPick={setPick}
                            onRoll={session.rollTo}
                          />
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Phone: the same four cells per roll, stacked and labelled. The table
              carried a 640px minimum, so on a phone the tracks could only be read
              by dragging sideways, on the one surface players open mid-game. */}
          <ol className="space-y-2 md:hidden">
            {rows.map((row, i) => {
              const uberRow = row.a.rarity >= UBER || row.b.rarity >= UBER
              return (
                <li
                  key={i}
                  // Uber cards are SOLID: the desktop row's zinc-900 + white/3, mixed
                  // here because a see-through tint let the page's cyan glow show
                  // through and pushed highlighted Uber names under 4.5:1.
                  className={`rounded-xl p-2.5 ring-1 ring-inset ${
                    uberRow
                      ? 'bg-[color-mix(in_srgb,var(--color-zinc-900),white_3%)] ring-white/10'
                      : 'bg-zinc-900 ring-white/5'
                  }`}
                >
                  <p className="mb-1.5 text-[11px] font-semibold tabular-nums text-zinc-600">
                    Roll {i + 1}
                  </p>
                  <div className="space-y-1.5">
                    <div>
                      <p className="mb-0.5 px-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                        Track A
                      </p>
                      <CatCell
                        cat={row.a}
                        data={data}
                        label={pickLabels?.get(row.a)}
                        onPick={setPick}
                        onRoll={session.rollTo}
                      />
                      {hasGuaranteed && (
                        <div className="mt-1 pl-3">
                          <p className="mb-0.5 px-1.5 text-[11px] text-zinc-600">A guaranteed</p>
                          <GuaranteedCell
                            cat={row.a.guaranteed}
                            data={data}
                            label={row.a.guaranteed ? pickLabels?.get(row.a.guaranteed) : undefined}
                            onPick={setPick}
                            onRoll={session.rollTo}
                          />
                        </div>
                      )}
                    </div>
                    <div className="border-t border-white/5 pt-1.5">
                      <p className="mb-0.5 px-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                        Track B
                      </p>
                      <CatCell
                        cat={row.b}
                        data={data}
                        label={pickLabels?.get(row.b)}
                        onPick={setPick}
                        onRoll={session.rollTo}
                      />
                      {hasGuaranteed && (
                        <div className="mt-1 pl-3">
                          <p className="mb-0.5 px-1.5 text-[11px] text-zinc-600">B guaranteed</p>
                          <GuaranteedCell
                            cat={row.b.guaranteed}
                            data={data}
                            label={row.b.guaranteed ? pickLabels?.get(row.b.guaranteed) : undefined}
                            onPick={setPick}
                            onRoll={session.rollTo}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {/* Attribution, required by Apache 2.0, and deserved. */}
      <Footnote>
        Roll simulation ported from{' '}
        <a
          href="https://gitlab.com/godfat/battle-cats-rolls"
          target="_blank"
          rel="noreferrer"
          className="text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
        >
          battle-cats-rolls
        </a>{' '}
        © 2018-2026 Lin Jen-Shin (godfat), licensed under the{' '}
        <a
          href="https://www.apache.org/licenses/LICENSE-2.0"
          target="_blank"
          rel="noreferrer"
          className="text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
        >
          Apache License 2.0
        </a>
        . Banner data streams live from their project, so new banners appear here as soon as their
        team ships them. Visit{' '}
        <a
          href="https://bc.godfat.org"
          target="_blank"
          rel="noreferrer"
          className="text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
        >
          bc.godfat.org
        </a>{' '}
        for the original.
      </Footnote>
    </PageStack>
  )
}
