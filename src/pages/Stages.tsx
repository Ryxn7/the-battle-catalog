import { useEffect, useMemo, useRef, useState } from 'react'
import {
  cats,
  countTrackedClears,
  stageCategories,
  stageEnemyInfo,
  stagesData,
  subChapterById,
  trackedSubChapterTotal,
} from '../data/loader'
import type { StageCategory, StageSubChapter } from '../data/types'
import { THREAT_CHECKPOINTS } from '../lib/optimizer'
import { useUserStages } from '../hooks/useUserStages'
import { useUserCats } from '../hooks/useUserCats'
import LoadoutPanel from '../components/LoadoutPanel'
import { Biohazard, Check, ChevronDown, Close, Crown } from '../components/icons'
import {
  Badge,
  Explainer,
  Footnote,
  LoadFailed,
  LoadingState,
  Meter,
  PageHeader,
  PageStack,
  Panel,
  SectionHeading,
  SubHeading,
  SyncError,
} from '../components/ui'

export default function Stages() {
  const { cleared, getStars, isCleared, setStars, setMany, ...progress } = useUserStages()
  const { rows, ...collection } = useUserCats()
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [detail, setDetail] = useState<{ sub: StageSubChapter; categoryName: string } | null>(null)

  const ownedCats = useMemo(() => cats.filter((c) => rows.get(c.id)?.owned), [rows])

  // Discontinued sub-chapters are still listed (crossed out) but can't be
  // cleared any more, so they sit outside the total.
  const total = trackedSubChapterTotal
  const retiredCount = useMemo(
    () => stageCategories.reduce((n, c) => n + c.subChapters.filter((s) => s.retired).length, 0),
    [],
  )

  // Overlay categories (Zombie Outbreaks) aren't sections of their own, they
  // render as a toggle on the category they take over, the way the outbreak
  // appears over the normal map in game.
  const { sections, overlays, grouped } = useMemo(() => {
    const overlays = new Map<string, StageCategory>()
    const grouped = new Map<string, StageCategory[]>()
    const sections: StageCategory[] = []
    for (const c of stageCategories) {
      if (c.overlayOn) overlays.set(c.overlayOn, c)
      else if (c.groupUnder) {
        const list = grouped.get(c.groupUnder) ?? []
        list.push(c)
        grouped.set(c.groupUnder, list)
      } else sections.push(c)
    }
    return { sections, overlays, grouped }
  }, [])

  const threats = useMemo(() => {
    const seen = new Map<string, { threat: string; label: string; active: boolean }>()
    for (const [threat, cp] of Object.entries(THREAT_CHECKPOINTS)) {
      if (!seen.has(threat))
        seen.set(threat, { threat, label: cp.label, active: cleared.has(cp.stageId) })
    }
    return [...seen.values()]
  }, [cleared])

  if (progress.loading) {
    return <LoadingState>Loading stage progress&hellip;</LoadingState>
  }
  if (progress.loadError) {
    return <LoadFailed title="Stages" sources={[progress, collection]} />
  }

  const toggleOpen = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })

  const activeThreats = threats.filter((t) => t.active).length

  return (
    <PageStack>
      <PageHeader
        title="Stages"
        lead="Tick off what you've cleared, then open any sub-chapter to see the fight one stage at a time."
      />

      <Explainer summary="Marking clears is not just a record. It is what unlocks resist-talent advice in the Optimizer. Hit “Stages” on any sub-chapter for its enemies, strength multipliers and the wiki's own strategy.">
        Tick off the sub-chapters you&rsquo;ve cleared. Legend chapters track{' '}
        <span className="text-amber-300">crown stars</span>: 4 throughout Stories of Legend and
        Uncanny Legends, but only 2 in Zero Legends, dropping to 1 from Candy Paradise on. You only
        ever see the crowns that sub-chapter actually has. Beyond a record, this{' '}
        <span className="text-zinc-100">feeds the Optimizer</span>, because resist talents stay held
        until you&rsquo;ve reached the content where that threat appears. Hit{' '}
        <span className="rounded bg-white/10 px-1 text-zinc-200">Stages</span> on any sub-chapter to
        step through its stages one at a time, with each stage&rsquo;s enemies and their strength
        multipliers, plus the wiki community&rsquo;s strategy and unit picks for that exact stage.
        Main Story has a <span className="text-fuchsia-300">Zombies</span> toggle that reveals the
        Zombie Outbreak taking over each chapter, tracked separately. Sub-chapters PONOS has
        removed from the game stay listed but <span className="text-zinc-200">crossed out</span>,
        so an old clear keeps its context; they no longer count toward any total.
      </Explainer>

      {collection.loadError && (
        <SyncError message={collection.loadError} onRetry={collection.retryLoad} />
      )}

      {/* Threat-gating status, the reason this page matters to the rest of the app. */}
      <Panel>
        <SectionHeading
          meta={`${countTrackedClears(cleared)} of ${total} sub-chapters cleared · ${activeThreats} of ${threats.length} threats reached`}
        >
          Resist recommendations
        </SectionHeading>
        <div className="flex flex-wrap gap-1.5">
          {threats.map((t) => (
            <Badge
              key={t.threat}
              tone={t.active ? 'success' : 'neutral'}
              className="capitalize"
              title={
                t.active
                  ? `You've reached ${t.label}, so ${t.threat} resists are no longer held.`
                  : `Held until you clear ${t.label}.`
              }
            >
              {t.threat} · {t.active ? 'active' : 'held'}
            </Badge>
          ))}
        </div>
      </Panel>

      {/* Collapsible category sections */}
      <div className="space-y-2.5" data-tour="stage-list">
        {sections.map((cat) => (
          <CategorySection
            key={cat.key}
            cat={cat}
            overlay={overlays.get(cat.key)}
            grouped={grouped.get(cat.key)}
            open={open.has(cat.key)}
            onToggleOpen={() => toggleOpen(cat.key)}
            getStars={getStars}
            isCleared={isCleared}
            setStars={setStars}
            setMany={setMany}
            onShowLoadout={(sub, categoryName) => setDetail({ sub, categoryName })}
          />
        ))}
      </div>

      <Footnote>
        {total} sub-chapters
        {retiredCount > 0 && ` (+${retiredCount} discontinued)`} · {stagesData.source.split('/').pop()}
      </Footnote>

      {detail && (
        <LoadoutPanel
          sub={detail.sub}
          categoryName={detail.categoryName}
          ownedCats={ownedCats}
          onClose={() => setDetail(null)}
        />
      )}
    </PageStack>
  )
}

/**
 * Opens the per-stage panel. Was a bare uppercase micro-label that read as
 * decoration; it's the most valuable control on the row, so it now looks like a
 * button and clears the 44px touch target with its padding.
 */
function LoadoutButton({ onClick, name }: { onClick: () => void; name: string }) {
  return (
    <button
      onClick={onClick}
      title={`Stage-by-stage enemies and strategy for ${name}`}
      className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-accent hover:ring-1 hover:ring-inset hover:ring-accent/40 touch:-my-1.5 touch:px-2.5 touch:py-2.5"
    >
      Stages
    </button>
  )
}

/**
 * The per-stage panel needs an entry in stageEnemies.json; sub-chapters newer
 * than that data (Zombie Outbreaks, Aku Realms, Filibuster, the freshest Zero
 * Legends) have none, so the button is hidden rather than opening an empty panel.
 */
const hasStageData = (id: string) => Boolean(stageEnemyInfo(id))

type DisplayGroup = { key: string; name: string; subs: StageSubChapter[] }

/**
 * A category's display groups (`StageCategory.groups`, the Catamin maps split by
 * stage type) resolved to its own sub-chapters, or null to draw the flat grid.
 * Also null unless the groups cover every sub-chapter exactly once: the fetch
 * script aborts on that, so only a hand-edited stages.json could break it, and a
 * row must never vanish from the tab because of how it was grouped.
 */
function resolveGroups(cat: StageCategory): DisplayGroup[] | null {
  if (!cat.groups?.length) return null
  const own = new Map(cat.subChapters.map((s) => [s.id, s]))
  const placed = new Set<string>()
  const groups: DisplayGroup[] = []
  for (const g of cat.groups) {
    const subs: StageSubChapter[] = []
    for (const id of g.ids) {
      const s = own.get(id)
      if (!s || placed.has(id)) return null
      placed.add(id)
      subs.push(s)
    }
    groups.push({ key: g.key, name: g.name, subs })
  }
  return placed.size === own.size ? groups : null
}

/** Static data, so each category's groups are resolved once, keyed by category key. */
const displayGroups = new Map(stageCategories.map((c) => [c.key, resolveGroups(c)]))

/**
 * A sub-chapter PONOS removed from the game (EN 15.2 retired Growing Yellow to
 * Green). It stays listed so a saved clear keeps its context, but it is crossed
 * out, faded and read-only: nobody can clear it any more, so it sits outside
 * every total and Mark all skips it. The X is drawn corner to corner across the
 * stage row; the tag and the Stages button sit above it so they stay legible,
 * and the per-stage panel stays available as history. Phones get a written-out
 * note under the row, since they never show the hover title.
 */
function RetiredRow({
  s,
  stars,
  categoryName,
  onShowLoadout,
}: {
  s: StageSubChapter
  stars: number
  categoryName: string
  onShowLoadout: (sub: StageSubChapter, categoryName: string) => void
}) {
  const done = stars > 0
  const since = s.retired?.since
  const replacement = s.retired?.replacedBy ? subChapterById.get(s.retired.replacedBy)?.name : undefined
  const note =
    `Removed from the game${since ? ` in EN ${since}` : ''}` +
    (replacement ? ` and replaced by ${replacement}.` : '.') +
    (done ? ' Your saved clear is kept, but' : ' It') +
    ' no longer counts toward any total.'
  const phoneNote =
    `Removed${since ? ` in EN ${since}` : ' from the game'}` +
    (replacement ? `, replaced by ${replacement}.` : '.')
  return (
    <div
      title={note}
      className={`overflow-hidden rounded-xl ring-1 ring-inset ${
        done ? 'bg-emerald-500/[0.04] ring-emerald-500/10' : 'bg-zinc-800/35 ring-white/[0.04]'
      }`}
    >
      {/* The stage row. The X crosses this row only, so the phone note under
          it reads on clean ground. */}
      <div className="relative flex items-center gap-2 pr-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 opacity-50">
          {s.maxStars > 1 ? (
            <span className="flex shrink-0 gap-0.5 text-zinc-500" aria-hidden>
              {Array.from({ length: s.maxStars }, (_, i) => (
                <Crown key={i} size={13} filled={i < Math.min(stars, s.maxStars)} />
              ))}
            </span>
          ) : (
            <span
              className={`grid h-4 w-4 shrink-0 place-items-center rounded ring-1 ${
                done ? 'bg-zinc-500 text-zinc-950 ring-zinc-500' : 'ring-zinc-600'
              }`}
              aria-hidden
            >
              {done && <Check size={11} strokeWidth={3} />}
            </span>
          )}
          {/* No strikethrough: the X already crosses the tile, and a third line
              through the name only made it harder to read. */}
          <span className="truncate text-[13px] text-zinc-300">{s.name}</span>
          <span className="sr-only">
            {done ? ', cleared before it was removed' : ', not cleared'}. {note}
          </span>
        </div>
        {/* The X over the stage. Non-scaling strokes keep it a hairline however
            wide the tile is; it never takes pointer events. */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full text-zinc-500/45"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <line x1="0" y1="0" x2="100" y2="100" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
          <line x1="100" y1="0" x2="0" y2="100" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="relative shrink-0 rounded-md bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-zinc-400 ring-1 ring-inset ring-zinc-700">
          Discontinued
        </span>
        {hasStageData(s.id) && (
          <span className="relative">
            <LoadoutButton onClick={() => onShowLoadout(s, categoryName)} name={s.name} />
          </span>
        )}
      </div>
      {/* Phones never show the title tooltip, so the facts are written out.
          Screen readers already get the full note from the sr-only text. */}
      <p
        className="px-3 pb-2 text-[11px] leading-snug text-zinc-400 sm:hidden"
        aria-hidden
      >
        {phoneNote}
      </p>
    </div>
  )
}

/** Cleared/not rows for a set of sub-chapters (the non-crown layout). */
function SubChapterGrid({
  subs,
  zombie,
  categoryName,
  isCleared,
  setStars,
  onShowLoadout,
}: {
  subs: StageSubChapter[]
  zombie: boolean
  categoryName: string
  isCleared: (id: string) => boolean
  setStars: (id: string, n: number) => void
  onShowLoadout: (sub: StageSubChapter, categoryName: string) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
      {subs.map((s) => {
        const done = isCleared(s.id)
        if (s.retired)
          return (
            <RetiredRow
              key={s.id}
              s={s}
              stars={done ? 1 : 0}
              categoryName={categoryName}
              onShowLoadout={onShowLoadout}
            />
          )
        return (
          <div
            key={s.id}
            className={`flex items-center gap-2 rounded-xl pr-1.5 ring-1 ring-inset transition ${
              done
                ? zombie
                  ? 'bg-fuchsia-500/10 ring-fuchsia-500/30'
                  : 'bg-emerald-500/10 ring-emerald-500/25'
                : 'bg-zinc-800 ring-white/5'
            }`}
          >
            <button
              onClick={() => setStars(s.id, done ? 0 : 1)}
              aria-pressed={done}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-l-xl px-3 py-2 text-left transition hover:bg-white/[0.04]"
            >
              <span
                className={`grid h-4 w-4 shrink-0 place-items-center rounded ring-1 transition ${
                  done
                    ? zombie
                      ? 'bg-fuchsia-500 text-zinc-950 ring-fuchsia-500'
                      : 'bg-emerald-500 text-zinc-950 ring-emerald-500'
                    : 'ring-zinc-600'
                }`}
              >
                {done && <Check size={11} strokeWidth={3} />}
              </span>
              <span className={`truncate text-[13px] ${done ? 'text-zinc-100' : 'text-zinc-400'}`}>
                {s.name}
              </span>
            </button>
            {hasStageData(s.id) && (
              <LoadoutButton onClick={() => onShowLoadout(s, categoryName)} name={s.name} />
            )}
          </div>
        )
      })}
    </div>
  )
}

function CategorySection({
  cat,
  overlay,
  grouped,
  open,
  onToggleOpen,
  getStars,
  isCleared,
  setStars,
  setMany,
  onShowLoadout,
}: {
  cat: StageCategory
  /** Layered variant of this category, e.g. Zombie Outbreaks over Main Story. */
  overlay?: StageCategory
  /** Categories listed inside this one, e.g. Aku Realms under Main Story. */
  grouped?: StageCategory[]
  open: boolean
  onToggleOpen: () => void
  getStars: (id: string) => number
  isCleared: (id: string) => boolean
  setStars: (id: string, n: number) => void
  setMany: (ids: string[], n: number) => void
  onShowLoadout: (sub: StageSubChapter, categoryName: string) => void
}) {
  const [showOverlay, setShowOverlay] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const confirmRef = useRef<HTMLSpanElement>(null)

  // Switching layers changes what "all" means (9 zombie chapters vs the 12 rows
  // under Main Story), so drop a pending confirm rather than let it apply to a
  // different set than the one the user was looking at.
  useEffect(() => setConfirming(false), [showOverlay])

  // Clicking anywhere else, or Escape, dismisses the prompt, so an accidental
  // press doesn't leave an armed button sitting there waiting to be cancelled.
  useEffect(() => {
    if (!confirming) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!confirmRef.current?.contains(e.target as Node)) setConfirming(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setConfirming(false)
    // mousedown (not click) so the dismissal lands before any other button's
    // click handler runs.
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [confirming])

  // Everything below reads from the layer currently on top, so clearing,
  // counting and "mark all" all act on what you can actually see.
  const active = showOverlay && overlay ? overlay : cat
  const zombie = active !== cat
  // Display-only split of the layer on top (the Catamin maps by stage type).
  // Counting, the meter and Mark all below still read `active.subChapters`.
  const groups = displayGroups.get(active.key) ?? null

  // Grouped categories are shown inside this section, so they count toward its
  // progress and are swept by "Mark all", except under the zombie layer, which
  // replaces the chapter list entirely. Discontinued sub-chapters are listed but
  // never counted or swept: nobody can clear them any more.
  const tracked = (
    zombie ? active.subChapters : [...active.subChapters, ...(grouped ?? []).flatMap((g) => g.subChapters)]
  ).filter((s) => !s.retired)
  const done = tracked.filter((s) => isCleared(s.id)).length
  const allDone = done === tracked.length
  const pct = tracked.length ? (done / tracked.length) * 100 : 0

  // Only the sub-chapters the button would actually change: the ones still to
  // do when marking, the cleared ones when clearing. Leaving already-cleared
  // rows alone also protects their crown counts, sweeping every id to 1 star
  // would quietly knock a 4-crown Legend sub-chapter back down to 1.
  const pending = tracked.filter((s) => isCleared(s.id) === allDone)

  return (
    <section
      className={`overflow-hidden rounded-xl transition-colors ${
        zombie ? 'bg-fuchsia-950/20 ring-1 ring-fuchsia-500/30' : 'bg-zinc-900'
      }`}
    >
      <div className="flex items-center gap-3 p-3.5">
        <button
          onClick={onToggleOpen}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronDown
            size={16}
            className={`shrink-0 text-zinc-500 transition-transform duration-200 ${
              open ? '' : '-rotate-90'
            }`}
          />
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline gap-2 text-sm font-semibold text-zinc-100">
              <span className="truncate">{zombie ? active.name : cat.name}</span>
              <span className="shrink-0 text-xs font-normal tabular-nums text-zinc-500">
                {done}/{tracked.length}
              </span>
            </p>
            <Meter
              pct={pct}
              color={zombie ? 'var(--color-fuchsia-500)' : 'var(--color-emerald-500)'}
              className="mt-1.5 h-1"
            />
          </div>
        </button>
        {overlay && (
          <button
            onClick={() => setShowOverlay((v) => !v)}
            aria-pressed={showOverlay}
            title={
              showOverlay
                ? `Back to the normal ${cat.name} map`
                : `Reveal the ${overlay.name} that take over ${cat.name}`
            }
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              showOverlay
                ? 'bg-fuchsia-500/20 text-fuchsia-300 ring-1 ring-inset ring-fuchsia-500/40'
                : 'text-zinc-400 ring-1 ring-inset ring-zinc-800 hover:text-zinc-100 hover:ring-zinc-600'
            }`}
          >
            <Biohazard size={14} />
            <span className="hidden sm:inline">Zombies</span>
          </button>
        )}
        {/* Two-step, because a stray tap either wipes a whole category's clears
            or marks stages you haven't done, and the only way back is ticking
            every sub-chapter again by hand. */}
        {!confirming ? (
          <button
            onClick={() => setConfirming(true)}
            className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-400 ring-1 ring-inset ring-zinc-800 transition hover:text-zinc-100 hover:ring-zinc-600 touch:py-2.5"
          >
            {allDone ? 'Clear all' : 'Mark all'}
          </button>
        ) : (
          <span ref={confirmRef} className="flex shrink-0 items-center gap-1">
            <button
              onClick={() => {
                setMany(
                  pending.map((s) => s.id),
                  allDone ? 0 : 1,
                )
                setConfirming(false)
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-950 transition touch:py-2.5 ${
                allDone ? 'bg-red-500 hover:bg-red-300' : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              {allDone ? `Clear ${pending.length}?` : `Mark ${pending.length}?`}
            </button>
            <button
              onClick={() => setConfirming(false)}
              aria-label="Cancel"
              className="rounded-lg p-1.5 text-zinc-400 transition hover:text-zinc-200 touch:p-2.5"
            >
              <Close size={14} />
            </button>
          </span>
        )}
      </div>

      {open && (
        <div className="reveal border-t border-white/5 p-3.5">
          {active.maxStars > 1 ? (
            <div className="grid grid-cols-1 gap-1.5 lg:grid-cols-2">
              {active.subChapters.map((s) => {
                // Crowns are PER SUB-CHAPTER, not per category. Zero Legends
                // caps at 2 for sub-chapters 1–11 and 1 from there on, while
                // SoL and UL really are 4 throughout, stages.json has carried
                // the real number since the crown-limit fix, but this grid drew
                // a fixed [1,2,3,4] and offered ZL two crowns nobody can earn.
                const max = s.maxStars
                // A star saved above the cap can only have come from that bug;
                // show the truth rather than a filled star that doesn't exist.
                const stars = Math.min(getStars(s.id), max)
                if (s.retired)
                  return (
                    <RetiredRow
                      key={s.id}
                      s={s}
                      stars={stars}
                      categoryName={active.name}
                      onShowLoadout={onShowLoadout}
                    />
                  )
                return (
                  <div
                    key={s.id}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 ring-1 ring-inset transition ${
                      stars > 0 ? 'bg-emerald-500/10 ring-emerald-500/25' : 'bg-zinc-800 ring-white/5'
                    }`}
                  >
                    <span
                      className={`min-w-0 flex-1 truncate text-[13px] ${
                        stars > 0 ? 'text-zinc-100' : 'text-zinc-400'
                      }`}
                    >
                      {s.name}
                    </span>
                    {hasStageData(s.id) && (
                      <LoadoutButton onClick={() => onShowLoadout(s, active.name)} name={s.name} />
                    )}
                    {/* 28px crowns 2px apart are easy to over/undershoot by a
                        finger, so touch gets 32px and a wider gap. */}
                    <div className="flex shrink-0 gap-0.5 touch:gap-1">
                      {Array.from({ length: max }, (_, i) => i + 1).map((k) => (
                        <button
                          key={k}
                          onClick={() => setStars(s.id, stars === k ? k - 1 : k)}
                          aria-label={`${s.name} ${k} of ${max} crown${max === 1 ? '' : 's'}`}
                          aria-pressed={k <= stars}
                          className={`grid h-7 w-7 place-items-center rounded-lg transition touch:h-8 touch:w-8 ${
                            k <= stars
                              ? 'text-amber-400 hover:bg-white/[0.06]'
                              : 'text-zinc-700 hover:bg-white/[0.06] hover:text-zinc-500'
                          }`}
                        >
                          <Crown size={15} filled={k <= stars} />
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : groups ? (
            // One labelled grid per stage type, in stage-type order. The count
            // leaves out discontinued rows like the header does; a group with
            // nothing left to clear just says how many it lists.
            groups.map((g, i) => {
              const live = g.subs.filter((s) => !s.retired)
              const cleared = live.filter((s) => isCleared(s.id)).length
              return (
                <div key={g.key} className={i > 0 ? 'mt-5' : undefined}>
                  <SubHeading
                    meta={
                      <span className="tabular-nums">
                        {live.length ? `${cleared}/${live.length}` : g.subs.length}
                      </span>
                    }
                  >
                    {g.name}
                  </SubHeading>
                  <SubChapterGrid
                    subs={g.subs}
                    zombie={zombie}
                    categoryName={active.name}
                    isCleared={isCleared}
                    setStars={setStars}
                    onShowLoadout={onShowLoadout}
                  />
                </div>
              )
            })
          ) : (
            <SubChapterGrid
              subs={active.subChapters}
              zombie={zombie}
              categoryName={active.name}
              isCleared={isCleared}
              setStars={setStars}
              onShowLoadout={onShowLoadout}
            />
          )}

          {/* Content that hangs off this campaign rather than earning its own
              section, The Aku Realms and Filibuster under Main Story. Hidden
              while the zombie layer is up, since neither is part of it. */}
          {!zombie &&
            grouped?.map((g) => (
              <div key={g.key} className="mt-5">
                <SubHeading meta={g.subChapters.length}>{g.name}</SubHeading>
                <SubChapterGrid
                  subs={g.subChapters}
                  zombie={false}
                  categoryName={g.name}
                  isCleared={isCleared}
                  setStars={setStars}
                  onShowLoadout={onShowLoadout}
                />
              </div>
            ))}
        </div>
      )}
    </section>
  )
}
