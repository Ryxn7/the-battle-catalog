import { useMemo, useState } from 'react'
import {
  abilitiesFor,
  cats,
  dataMeta,
  groupByPool,
  hasTalents,
  POOLED_RARITIES,
  RARITY_CSS_VAR,
  RARITY_LABEL,
  RARITY_ORDER,
} from '../data/loader'
import type { RarityCode } from '../data/types'
import { useUserCats } from '../hooks/useUserCats'
import { useUserTalents } from '../hooks/useUserTalents'
import TalentCard from '../components/TalentCard'
import TraitFilter from '../components/TraitFilter'
import Growing from '../components/Growing'
import { previewPools } from '../components/ShowMore'
import {
  Chip,
  EmptyState,
  Explainer,
  FilterBar,
  Footnote,
  LoadFailed,
  LoadingState,
  PageHeader,
  PageStack,
  SearchInput,
  Segmented,
  ShowMoreButton,
  SubHeading,
} from '../components/ui'

// Cats that have any talent data, in in-game guide order (rarity, then id).
const talentedCats = cats
  .filter((c) => hasTalents(c.id))
  .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || a.id - b.id)

const searchIndex = new Map(
  talentedCats.map((c) => [c.id, c.forms.map((f) => f.name).join(' ').toLowerCase()]),
)

// Only rarities that actually have talented cats, no dead filter buttons.
const TALENT_RARITIES = RARITY_ORDER.filter((r) => talentedCats.some((c) => c.rarity === r))

const SCOPE_OPTIONS = [
  ['owned', 'Owned'],
  ['all', 'All with talents'],
] as const

// Preview size before the "show more" control. These cards are wider (2–3 per
// row), so 12 is ~6 rows. Pooled rarities fill the same budget with whole pools.
const SECTION_PREVIEW = 12

export default function Talents() {
  const { rows, ...collection } = useUserCats()
  const { getLevel, setLevel, ...talents } = useUserTalents()
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'owned' | 'all'>('owned')
  const [traits, setTraits] = useState<Set<string>>(new Set())
  const [rarityFilter, setRarityFilter] = useState<Set<RarityCode>>(new Set())

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return talentedCats.filter((cat) => {
      if (scope === 'owned' && !rows.get(cat.id)?.owned) return false
      if (rarityFilter.size > 0 && !rarityFilter.has(cat.rarity)) return false
      if (q && !searchIndex.get(cat.id)!.includes(q)) return false
      if (traits.size > 0) {
        const t = abilitiesFor(cat.id)?.targets ?? []
        if (!t.some((x) => traits.has(x))) return false
      }
      return true
    })
  }, [query, scope, rows, traits, rarityFilter])

  const toggleTrait = (t: string) =>
    setTraits((prev) => {
      const next = new Set(prev)
      next.has(t) ? next.delete(t) : next.add(t)
      return next
    })

  const toggleRarity = (r: RarityCode) =>
    setRarityFilter((prev) => {
      const next = new Set(prev)
      next.has(r) ? next.delete(r) : next.add(r)
      return next
    })

  // Rarity sections opened up in full.
  const [openSections, setOpenSections] = useState<Set<RarityCode>>(new Set())
  const toggleSection = (r: RarityCode) =>
    setOpenSections((prev) => {
      const next = new Set(prev)
      next.has(r) ? next.delete(r) : next.add(r)
      return next
    })

  // An active filter is a specific question, show everything that matches.
  const filtersActive = query.trim() !== '' || rarityFilter.size > 0 || traits.size > 0

  if (collection.loading || talents.loading) {
    return <LoadingState>Loading talents&hellip;</LoadingState>
  }
  if (talents.loadError || collection.loadError) {
    return <LoadFailed title="Talents & Abilities" sources={[talents, collection]} />
  }

  const cardGrid = 'grid grid-cols-1 items-start gap-2.5 lg:grid-cols-2 2xl:grid-cols-3'

  return (
    <PageStack>
      <PageHeader
        title="Talents & Abilities"
        lead="What each cat can already do, and what you can still buy it with NP."
      />

      <Explainer summary="Open a cat to see its talent tree and spend NP level by level. The icons on each card are the abilities it already has.">
        Each cat shows the <span className="font-medium text-zinc-200">traits it targets</span>, its
        attack type, and its <span className="font-medium text-zinc-200">abilities</span> (
        <span className="hidden sm:inline">hover an icon for what it does</span>
        <span className="sm:hidden">open a cat to see what each icon does</span>).{' '}
        <span className="text-zinc-300">Click a cat</span> to open its
        talent tree and level each talent with NP.{' '}
        <span className="text-fuchsia-300">Ultra Talents</span> are a separate, later system:
        certain Uber Rares unlock 1 to 3 extra talents and a second Talent Orb slot at Level 60.
      </Explainer>

      <FilterBar
        facetCount={rarityFilter.size + traits.size}
        count={`${visible.length} ${visible.length === 1 ? 'cat' : 'cats'}`}
        primary={
          <>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search cats with talents…"
              className="w-full sm:w-60"
            />
            <Segmented
              options={SCOPE_OPTIONS}
              value={scope}
              onChange={setScope}
              ariaLabel="Which cats"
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
            {TALENT_RARITIES.map((r) => (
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
        <TraitFilter selected={traits} onToggle={toggleTrait} onClear={() => setTraits(new Set())} />
      </FilterBar>

      {visible.length === 0 ? (
        <EmptyState>
          {scope === 'owned'
            ? 'No owned cats match. Mark cats owned in the Collection tab, or switch to “All with talents”.'
            : 'No cats match these filters.'}
        </EmptyState>
      ) : (
        // Sectioned by rarity, like the in-game Cat Guide.
        <div className="space-y-10">
          <Growing items={RARITY_ORDER} first={2} step={1} restartOn={query} itemKey={(r) => r}>
            {(r) => {
            const section = visible.filter((c) => c.rarity === r)
            if (section.length === 0) return null
            const isPooled = POOLED_RARITIES.includes(r)
            const groups = isPooled ? groupByPool(section) : null
            const previewGroups = groups ? previewPools(groups, SECTION_PREVIEW) : null
            const hiddenCount = isPooled
              ? section.length - previewGroups!.reduce((n, g) => n + g.cats.length, 0)
              : Math.max(0, section.length - SECTION_PREVIEW)
            const showAll = filtersActive || openSections.has(r)
            const renderCard = (cat: (typeof section)[number]) => (
              <TalentCard
                key={cat.id}
                cat={cat}
                catLevel={rows.get(cat.id)?.level}
                getLevel={getLevel}
                setLevel={setLevel}
              />
            )
            return (
              <section key={r} aria-label={RARITY_LABEL[r]}>
                <div className="mb-3 flex items-center gap-3">
                  <h2 className="flex items-baseline gap-2.5 text-base font-semibold text-zinc-100">
                    <span
                      aria-hidden
                      className="inline-block h-2 w-2 shrink-0 translate-y-px rounded-full"
                      style={{ backgroundColor: RARITY_CSS_VAR[r] }}
                    />
                    {RARITY_LABEL[r]}
                    <span className="text-xs font-normal tabular-nums text-zinc-500">
                      {section.length}
                    </span>
                  </h2>
                  <div className="h-px flex-1 bg-white/5" />
                </div>
                {isPooled ? (
                  // Ubers/Legends get a second layer: grouped by gacha pool.
                  <div className="space-y-6">
                    <Growing items={showAll ? groups! : previewGroups!} first={2} restartOn={query} itemKey={(g) => g.pool}>
                    {(g) => (
                      <div>
                        <SubHeading meta={g.cats.length}>{g.pool}</SubHeading>
                        <div className={cardGrid}>{g.cats.map(renderCard)}</div>
                      </div>
                    )}
                    </Growing>
                  </div>
                ) : (
                  <div className={cardGrid}>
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

      <Footnote>
        Talent data:{' '}
        {dataMeta.talents
          ? `${dataMeta.talents.catsWithTalents} cats (${dataMeta.talents.catsWithUltraTalents} with Ultra Talents) · ${dataMeta.talents.source}`
          : 'unavailable'}
      </Footnote>
    </PageStack>
  )
}
