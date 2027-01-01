import { useMemo, useState } from 'react'
import { catById, catIconUrl, combos, combosData, dataMeta, FORM_LABEL } from '../data/loader'
import {
  comboStatus,
  comboRank,
  comboTier,
  TIER_META,
  type ComboStatus,
  type ComboTier,
} from '../lib/combos'
import Growing from '../components/Growing'
import { useUserCats } from '../hooks/useUserCats'
import ComboCard from '../components/ComboCard'
import {
  Badge,
  EmptyState,
  Explainer,
  FilterBar,
  Footnote,
  LoadFailed,
  LoadingState,
  PageHeader,
  PageStack,
  Row,
  SearchInput,
  SectionHeading,
  Segmented,
  ShowMoreButton,
  Stat,
} from '../components/ui'

type Filter = 'all' | 'formable' | 'almost'

const FILTER_OPTIONS = [
  ['all', 'All'],
  ['formable', 'Can form'],
  ['almost', '1–2 away'],
] as const

/** Tier sections, best first. */
const TIER_ORDER: ComboTier[] = [1, 2, 3, 4]

/**
 * Every combo, most useful first, then by name (the data's own order). That never changes, so it is
 * worked out once. The sorts below are stable: they only need to compare what
 * differs between players.
 */
const combosByUse = combos
  .map((combo) => ({ combo, rank: comboRank(combo), tier: comboTier(combo) }))
  .sort((a, b) => b.rank - a.rank)

// ~5 rows at the 3-column layout, so each tier reads as a preview.
const SECTION_PREVIEW = 15

export default function Combos() {
  const { rows, ...collection } = useUserCats()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [hideSituational, setHideSituational] = useState(false)
  // Tier sections the user has opened up in full.
  const [openTiers, setOpenTiers] = useState<Set<ComboTier>>(new Set())
  const toggleTier = (t: ComboTier) =>
    setOpenTiers((prev) => {
      const next = new Set(prev)
      next.has(t) ? next.delete(t) : next.add(t)
      return next
    })

  // Searching or narrowing to can-form / 1–2-away is a specific question, so
  // show every match. "Hide situational" is a broad view toggle, not a filter,
  // so the per-tier preview still applies there.
  const filtersActive = query.trim() !== '' || filter !== 'all'

  const statuses = useMemo(
    () =>
      combosByUse.map(({ combo, rank, tier }) => ({
        ...comboStatus(combo, (id) => rows.get(id)),
        rank,
        tier,
      })),
    [rows],
  )

  const formableCount = useMemo(() => statuses.filter((s) => s.formable).length, [statuses])
  const almostCount = useMemo(
    () => statuses.filter((s) => !s.formable && s.missingCount <= 2).length,
    [statuses],
  )

  // "Complete next": almost-there combos (1-2 missing), most useful first, then
  // closest to done. Usefulness leads so it stops recommending niche event combos.
  const recommended = useMemo(
    () =>
      statuses
        .filter((s) => !s.formable && s.missingCount <= 2)
        .sort((a, b) => b.rank - a.rank || a.missingCount - b.missingCount)
        .slice(0, 8),
    [statuses],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (
      statuses
        .filter((s) => {
          if (filter === 'formable' && !s.formable) return false
          if (filter === 'almost' && (s.formable || s.missingCount > 2)) return false
          if (hideSituational && s.tier > 2) return false
          if (
            q &&
            !s.combo.name.toLowerCase().includes(q) &&
            !s.combo.buff.toLowerCase().includes(q)
          )
            return false
          return true
        })
        // Lead with the most useful combos; formable ones first within a tier.
        .sort((a, b) => b.rank - a.rank || Number(b.formable) - Number(a.formable))
    )
  }, [statuses, filter, query, hideSituational])

  if (collection.loading) {
    return <LoadingState>Loading combos&hellip;</LoadingState>
  }
  if (collection.loadError) {
    return <LoadFailed title="Combos" sources={[collection]} />
  }

  return (
    <PageStack>
      <PageHeader
        title="Combos"
        lead="Which Cat Combos your collection can already form, and which are one or two cats away."
      />

      <Explainer summary="A Cat Combo fires a passive buff when specific cats sit in the top row of your lineup, and a higher form than the one listed still counts.">
        <span className="font-medium text-zinc-200">Cat Combos</span> trigger a passive buff when
        specific cats sit in the top row of your lineup (up to 5 slots). A combo still activates if
        a required cat is in a <em>more advanced</em> form than listed, so owning a higher form
        always counts.
      </Explainer>

      <section aria-label="Combo totals" className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat
          label="Can form"
          value={String(formableCount)}
          meta="ready right now"
          pct={(formableCount / combos.length) * 100}
          color="var(--color-emerald-500)"
        />
        <Stat
          label="1–2 away"
          value={String(almostCount)}
          meta="within two cats"
          pct={(almostCount / combos.length) * 100}
          color="var(--color-amber-500)"
        />
        <Stat label="In the game" value={String(combos.length)} meta="combos total" />
      </section>

      {/* Complete next recommender */}
      {recommended.length > 0 && (
        <section aria-labelledby="complete-next">
          <SectionHeading id="complete-next" meta="closest and most useful first">
            Complete next
          </SectionHeading>
          <div className="space-y-1.5">
            {recommended.map((s) => (
              <RecommendRow key={s.combo.name} status={s} />
            ))}
          </div>
        </section>
      )}

      <FilterBar
        facetCount={hideSituational ? 1 : 0}
        count={`${visible.length} of ${combos.length}`}
        primary={
          <>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search combo or buff…"
              className="w-full sm:w-64"
            />
            <Segmented
              options={FILTER_OPTIONS}
              value={filter}
              onChange={setFilter}
              ariaLabel="Show"
            />
          </>
        }
      >
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
            Usefulness
          </p>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={hideSituational}
              onChange={() => setHideSituational((v) => !v)}
              className="h-4 w-4 rounded accent-[var(--color-accent)]"
            />
            Hide Situational and Niche combos, leaving only Meta and Strong
          </label>
        </div>
      </FilterBar>

      {/* Combo grid, sectioned by usefulness tier */}
      {visible.length === 0 ? (
        <EmptyState>No combos match these filters.</EmptyState>
      ) : (
        <div className="space-y-10">
          <Growing items={TIER_ORDER} first={1} restartOn={query} itemKey={(tier) => tier}>
            {(tier) => {
            const section = visible.filter((s) => s.tier === tier)
            if (section.length === 0) return null
            const meta = TIER_META[tier]
            const hiddenCount = Math.max(0, section.length - SECTION_PREVIEW)
            const showAll = filtersActive || openTiers.has(tier)
            return (
              <section key={tier} aria-label={meta.label}>
                <div className="mb-3 flex items-center gap-3">
                  <h2 className="flex items-center gap-2.5 text-base font-semibold text-zinc-100">
                    {meta.label}
                    <span className="text-xs font-normal tabular-nums text-zinc-500">
                      {section.length}
                    </span>
                  </h2>
                  <div className="h-px flex-1 bg-white/5" />
                </div>
                <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
                  <Growing
                    items={showAll ? section : section.slice(0, SECTION_PREVIEW)}
                    first={6}
                    restartOn={query}
                    itemKey={(s) => s.combo.name}
                  >
                    {(s) => <ComboCard status={s} />}
                  </Growing>
                </div>
                {!filtersActive && hiddenCount > 0 && (
                  <ShowMoreButton
                    hidden={hiddenCount}
                    expanded={openTiers.has(tier)}
                    onToggle={() => toggleTier(tier)}
                  />
                )}
              </section>
            )
          }}
          </Growing>
        </div>
      )}

      <Footnote>
        {combosData.count} combos in v{dataMeta.gameVersion} · {combosData.source}
      </Footnote>
    </PageStack>
  )
}

// One row in the "complete next" list: the buff + the exact cats you still need.
function RecommendRow({ status }: { status: ComboStatus }) {
  const missing = status.slots.filter((s) => s.status !== 'have')
  const meta = TIER_META[comboTier(status.combo)]
  return (
    <Row className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-zinc-100">{status.combo.name}</p>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>
        <p className="mt-0.5 truncate text-xs text-zinc-500">
          {status.combo.buff} <span className="text-zinc-600">({status.combo.size})</span>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {missing.map((s, i) => {
          const cat = catById.get(s.catId)
          const icon = cat?.forms[s.form]?.icon
          const name = cat?.forms[s.form]?.name ?? `Cat ${s.catId}`
          return (
            <div key={i} className="flex items-center gap-1.5" title={name}>
              {icon && (
                <img
                  src={catIconUrl(icon, 96)}
                  alt=""
                  loading="lazy"
                  className="sprite h-7 w-7 rounded-md bg-zinc-800 object-contain opacity-70"
                />
              )}
              <span className="hidden text-[11px] text-zinc-400 sm:inline">
                {s.status === 'missing' ? 'get' : FORM_LABEL[s.form]} {name}
              </span>
              {/* Phones: the full "get Name" doesn't fit, but what to DO does. */}
              <span className="text-[11px] text-zinc-400 sm:hidden">
                {s.status === 'missing' ? 'get' : FORM_LABEL[s.form]}
              </span>
            </div>
          )
        })}
      </div>
    </Row>
  )
}
