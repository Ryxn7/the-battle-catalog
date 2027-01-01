import { useCallback, useMemo, useState } from 'react'
import {
  abilitiesFor,
  cats,
  dataMeta,
  groupByPool,
  POOLED_RARITIES,
  RARITY_CSS_VAR,
  RARITY_LABEL,
  RARITY_ORDER,
  talentCompletion,
} from '../data/loader'
import type { CatData, RarityCode } from '../data/types'
import { useUserCats } from '../hooks/useUserCats'
import { useUserTalents } from '../hooks/useUserTalents'
import CatCard from '../components/CatCard'
import TraitFilter from '../components/TraitFilter'
import Growing from '../components/Growing'
import { previewPools } from '../components/ShowMore'
import {
  Chip,
  EmptyState,
  FilterBar,
  LoadFailed,
  LoadingState,
  Meter,
  PageHeader,
  PageStack,
  Panel,
  SearchInput,
  Segmented,
  ShowMoreButton,
  SubHeading,
  SyncError,
  Footnote,
} from '../components/ui'

type OwnedFilter = 'all' | 'owned' | 'missing'

const OWNED_OPTIONS = [
  ['all', 'All'],
  ['owned', 'Owned'],
  ['missing', 'Missing'],
] as const

// How much of a rarity section to show before the "show more" control. 24 cards
// is ~6 rows at 4 columns and ~8 at 3, so the section reads as a preview rather
// than an endless wall. Pooled rarities (Uber/Legend) fill the same budget with
// whole gacha pools, so a pool is never shown half-empty under its own count.
const SECTION_PREVIEW = 24

// Pre-built lowercase search haystack per cat (all form names).
const searchIndex = new Map(
  cats.map((c) => [c.id, c.forms.map((f) => f.name).join(' ').toLowerCase()]),
)

/**
 * Per-section "Select all owned" with a two-step confirm so a stray tap can't
 * mark a whole rarity by accident. Confirm state is local to each section.
 */
function SelectAllOwned({ toMark, onConfirm }: { toMark: number; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false)
  if (toMark === 0) return null

  if (!confirming) {
    return (
      <button
        onClick={() => setConfirming(true)}
        className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-500 ring-1 ring-inset ring-zinc-800 transition hover:text-zinc-100 hover:ring-zinc-600 touch:py-2"
      >
        Select all owned
      </button>
    )
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span className="text-xs text-zinc-400">Mark {toMark} owned?</span>
      <button
        onClick={() => {
          onConfirm()
          setConfirming(false)
        }}
        className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 touch:px-3.5 touch:py-2"
      >
        Yes
      </button>
      <button
        onClick={() => setConfirming(false)}
        className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:text-zinc-200 touch:px-3 touch:py-2"
      >
        Cancel
      </button>
    </span>
  )
}

/**
 * Clears the owned flag across the whole collection. Destructive and not
 * undoable, so it takes the same two-step confirm as the per-section bulk
 * action, and it only touches `owned`, leaving each cat's level and form
 * intact in case the reset was a mistake.
 */
function ResetCollection({ ownedCount, onConfirm }: { ownedCount: number; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false)
  if (ownedCount === 0) return null

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/5 pt-6">
      {!confirming ? (
        <button
          onClick={() => setConfirming(true)}
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-red-300/80 ring-1 ring-inset ring-red-900/70 transition hover:bg-red-950/40 hover:text-red-300"
        >
          Reset collection
        </button>
      ) : (
        <>
          <span className="text-xs text-zinc-400">
            Unmark all {ownedCount} owned {ownedCount === 1 ? 'cat' : 'cats'}? Levels and forms are
            kept.
          </span>
          <button
            onClick={() => {
              onConfirm()
              setConfirming(false)
            }}
            className="rounded-lg bg-red-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-red-300"
          >
            Yes, reset
          </button>
          <button
            onClick={() => setConfirming(false)}
            className="rounded-lg px-2 py-1 text-xs text-zinc-400 transition hover:text-zinc-200"
          >
            Cancel
          </button>
        </>
      )}
    </div>
  )
}

export default function Collection() {
  const { rows, update, markManyOwned, ...collection } = useUserCats()
  const { getLevel, ...talents } = useUserTalents()
  const [query, setQuery] = useState('')
  const [rarityFilter, setRarityFilter] = useState<Set<RarityCode>>(new Set())
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>('all')
  const [traits, setTraits] = useState<Set<string>>(new Set())
  // One card's details open at a time, so the grid stays calm at rest.
  const [expandedId, setExpandedId] = useState<number | null>(null)
  // Stable identity keeps CatCard's memo effective across the ~875 cards.
  const toggleExpanded = useCallback(
    (catId: number) => setExpandedId((cur) => (cur === catId ? null : catId)),
    [],
  )
  // Rarity sections the user has opened up in full.
  const [openSections, setOpenSections] = useState<Set<RarityCode>>(new Set())
  const toggleSection = useCallback(
    (r: RarityCode) =>
      setOpenSections((prev) => {
        const next = new Set(prev)
        next.has(r) ? next.delete(r) : next.add(r)
        return next
      }),
    [],
  )

  const summary = useMemo(() => {
    const per = new Map(RARITY_ORDER.map((r) => [r, { owned: 0, total: 0 }]))
    for (const cat of cats) {
      const s = per.get(cat.rarity)!
      s.total++
      if (rows.get(cat.id)?.owned) s.owned++
    }
    let owned = 0
    for (const s of per.values()) owned += s.owned
    return { per, owned, total: cats.length }
  }, [rows])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cats.filter((cat) => {
      if (q && !searchIndex.get(cat.id)!.includes(q)) return false
      if (rarityFilter.size > 0 && !rarityFilter.has(cat.rarity)) return false
      const owned = rows.get(cat.id)?.owned ?? false
      if (ownedFilter === 'owned' && !owned) return false
      if (ownedFilter === 'missing' && owned) return false
      if (traits.size > 0) {
        const t = abilitiesFor(cat.id)?.targets ?? []
        if (!t.some((x) => traits.has(x))) return false
      }
      return true
    })
  }, [query, rarityFilter, ownedFilter, rows, traits])

  const toggleRarity = (r: RarityCode) =>
    setRarityFilter((prev) => {
      const next = new Set(prev)
      if (next.has(r)) next.delete(r)
      else next.add(r)
      return next
    })

  if (collection.loading || talents.loading) {
    return <LoadingState>Loading your collection&hellip;</LoadingState>
  }
  if (collection.loadError) {
    return <LoadFailed title="Collection" sources={[collection, talents]} />
  }

  const talentPctFor = (catId: number, owned: boolean): number | null => {
    if (!owned || talents.loadError) return null
    const c = talentCompletion(catId, (tid) => getLevel(catId, tid))
    return c ? c.pct : null
  }

  const overallPct = Math.round((summary.owned / summary.total) * 100)

  // Any active filter means the user asked a specific question, show every
  // matching cat rather than making them expand each section again.
  const filtersActive =
    query.trim() !== '' || rarityFilter.size > 0 || ownedFilter !== 'all' || traits.size > 0

  // The first card on the page, which the welcome tour points at.
  const firstId = RARITY_ORDER.map((r) => visible.find((c) => c.rarity === r)).find(Boolean)?.id

  // `items-start` matters: without it grid rows stretch every card to match the
  // tallest one, so expanding a card would visually inflate its whole row.
  const grid = 'grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'

  return (
    <PageStack>
      <PageHeader
        title="Collection"
        lead="Every cat in the game. Mark what you own, then set its form, level and plus level. Everything else in the app reads from this."
      />

      {talents.loadError && (
        <SyncError message={talents.loadError} onRetry={talents.retryLoad} />
      )}

      {/* Where you stand. One panel: the headline number leads, the per-rarity
          detail supports it, and nothing else competes. */}
      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div>
            <p className="text-xs font-medium text-zinc-500">Cats owned</p>
            <p className="mt-1 flex items-baseline gap-2.5">
              <span className="text-4xl font-semibold tabular-nums tracking-tight text-zinc-100">
                {overallPct}%
              </span>
              <span className="text-sm text-zinc-500">
                {summary.owned} of {summary.total}
              </span>
            </p>
          </div>
          <Meter pct={overallPct} className="h-1.5 w-full max-w-xs sm:w-56" />
        </div>

        <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {RARITY_ORDER.map((r) => {
            const s = summary.per.get(r)!
            const pct = s.total ? (s.owned / s.total) * 100 : 0
            return (
              <div key={r}>
                <div className="flex items-baseline justify-between gap-1">
                  <span
                    className="truncate text-xs font-medium"
                    style={{ color: RARITY_CSS_VAR[r] }}
                  >
                    {RARITY_LABEL[r]}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                    {s.owned}/{s.total}
                  </span>
                </div>
                <Meter pct={pct} color={RARITY_CSS_VAR[r]} className="mt-1.5 h-1" />
              </div>
            )
          })}
        </div>
      </Panel>

      <FilterBar
        facetCount={rarityFilter.size + traits.size}
        count={`${visible.length} of ${cats.length} cats`}
        primary={
          <>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search any form name…"
              className="w-full sm:w-64"
            />
            <Segmented
              options={OWNED_OPTIONS}
              value={ownedFilter}
              onChange={setOwnedFilter}
              ariaLabel="Show"
            />
          </>
        }
      >
        <div>
          <div className="mb-2 flex items-baseline gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Rarity</p>
            {rarityFilter.size > 0 && (
              <button
                onClick={() => setRarityFilter(new Set())}
                className="text-xs text-zinc-500 underline underline-offset-2 transition hover:text-zinc-300"
              >
                Clear {rarityFilter.size}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {RARITY_ORDER.map((r) => (
              <Chip
                key={r}
                active={rarityFilter.has(r)}
                onClick={() => toggleRarity(r)}
                color={RARITY_CSS_VAR[r]}
              >
                {RARITY_LABEL[r]}
              </Chip>
            ))}
          </div>
        </div>
        <TraitFilter
          selected={traits}
          onToggle={(t) =>
            setTraits((prev) => {
              const next = new Set(prev)
              next.has(t) ? next.delete(t) : next.add(t)
              return next
            })
          }
          onClear={() => setTraits(new Set())}
        />
      </FilterBar>

      {/* Card grid, sectioned by rarity like the in-game Cat Guide */}
      {visible.length === 0 ? (
        <EmptyState>No cats match these filters.</EmptyState>
      ) : (
        <div className="space-y-10">
          <Growing items={RARITY_ORDER} first={2} step={1} restartOn={query} itemKey={(r) => r}>
            {(r) => {
            const section = visible.filter((cat) => cat.rarity === r)
            if (section.length === 0) return null
            const ownedHere = section.filter((cat) => rows.get(cat.id)?.owned).length
            const toMark = section.filter((cat) => !rows.get(cat.id)?.owned).map((c) => c.id)
            const isPooled = POOLED_RARITIES.includes(r)
            const groups = isPooled ? groupByPool(section) : null
            // How many cards the collapsed view withholds, computed from the
            // collapsed slice regardless of current state, so the label is stable.
            const previewGroups = groups ? previewPools(groups, SECTION_PREVIEW) : null
            const hiddenCount = isPooled
              ? section.length - previewGroups!.reduce((n, g) => n + g.cats.length, 0)
              : Math.max(0, section.length - SECTION_PREVIEW)
            const showAll = filtersActive || openSections.has(r)
            const renderCard = (cat: CatData) => (
              <CatCard
                key={cat.id}
                cat={cat}
                row={rows.get(cat.id)}
                update={update}
                talentPct={talentPctFor(cat.id, rows.get(cat.id)?.owned ?? false)}
                expanded={expandedId === cat.id}
                onToggle={toggleExpanded}
                tour={cat.id === firstId ? 'first-cat' : undefined}
              />
            )
            return (
              <section key={r} aria-label={RARITY_LABEL[r]}>
                {/* The heading is set in the rarity's own colour (owner's call,
                    2026-12-12, as in the July look). All six rarity hues clear
                    4.5:1 on the page ground; the count stays neutral. */}
                {/* Wraps on a phone: heading + "Mark N owned? Yes Cancel" is
                    wider than 360px, and with no wrap the body's overflow-x guard
                    silently clipped Cancel off the edge. */}
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <h2
                    className="flex min-w-0 items-baseline gap-2.5 text-base font-semibold"
                    style={{ color: RARITY_CSS_VAR[r] }}
                  >
                    {RARITY_LABEL[r]}
                    <span className="text-xs font-normal tabular-nums text-zinc-500">
                      {ownedHere} / {section.length} shown
                    </span>
                  </h2>
                  <div className="h-px min-w-4 flex-1 bg-white/5" />
                  <SelectAllOwned
                    toMark={toMark.length}
                    onConfirm={() => markManyOwned(toMark, true)}
                  />
                </div>
                {isPooled ? (
                  // Ubers/Legends get a second layer: grouped by gacha pool.
                  <div className="space-y-6">
                    <Growing items={showAll ? groups! : previewGroups!} first={2} restartOn={query} itemKey={(g) => g.pool}>
                    {(g) => (
                      <div>
                        <SubHeading meta={g.cats.length}>{g.pool}</SubHeading>
                        <div className={grid}>{g.cats.map(renderCard)}</div>
                      </div>
                    )}
                    </Growing>
                  </div>
                ) : (
                  <div className={grid}>
                    <Growing
                      items={showAll ? section : section.slice(0, SECTION_PREVIEW)}
                      first={12}
                      restartOn={query}
                      itemKey={(cat) => cat.id}
                    >
                      {renderCard}
                    </Growing>
                  </div>
                )}
                {/* Filtering already narrows the list, so the cap only applies to
                    the unfiltered browse view. */}
                {!filtersActive && hiddenCount > 0 && (
                  <ShowMoreButton
                    hidden={hiddenCount}
                    expanded={openSections.has(r)}
                    onToggle={() => toggleSection(r)}
                  />
                )}
              </section>
            )
          }}
          </Growing>
        </div>
      )}

      <ResetCollection
        ownedCount={summary.owned}
        onConfirm={() =>
          markManyOwned(
            cats.filter((c) => rows.get(c.id)?.owned).map((c) => c.id),
            false,
          )
        }
      />

      <Footnote>
        Game data v{dataMeta.gameVersion} · {dataMeta.catCount} cats · fetched{' '}
        {dataMeta.fetchedAt.slice(0, 10)} from the Battle Cats Wiki (Miraheze)
      </Footnote>
    </PageStack>
  )
}
