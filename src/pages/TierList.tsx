import { useMemo, useState } from 'react'
import {
  catById,
  catIconUrl,
  RARITY_CSS_VAR,
  tierListData,
  tierPlacements,
  tierRankValue,
  TIER_LIST_COLOR,
  TIER_LIST_ORDER,
} from '../data/loader'
import type { TierPlacement, TierRank } from '../data/types'
import Growing from '../components/Growing'
import { useUserCats } from '../hooks/useUserCats'
import {
  Explainer,
  FilterBar,
  Footnote,
  PageHeader,
  PageStack,
  SearchInput,
  Segmented,
  SyncError,
} from '../components/ui'

type View = 'base' | 'best'
type Owned = 'all' | 'owned' | 'missing'

const VIEW_OPTIONS = [
  ['best', 'Ultra ceiling'],
  ['base', 'Base form'],
] as const

const OWNED_OPTIONS = [
  ['all', 'All'],
  ['owned', 'Owned'],
  ['missing', 'Missing'],
] as const

/** What investment (if any) the *shown* tier is gated behind. */
type Req = 'base' | 'uf' | 'ut'

interface Placed {
  id: number
  name: string
  tier: TierRank
  /** The form that achieves the shown tier at the least investment. */
  req: Req
  p: TierPlacement
}

const REQ_LABEL: Record<Exclude<Req, 'base'>, string> = {
  uf: 'UF',
  ut: 'UT',
}
const REQ_FULL: Record<Exclude<Req, 'base'>, string> = {
  uf: 'Ultra Form',
  ut: 'Ultra Talent',
}

/** Which form yields `tier` for placement `p`, cheapest-investment first. */
function reqFor(tier: TierRank, p: TierPlacement): Req {
  if (p.base === tier) return 'base'
  if (p.uf === tier) return 'uf'
  if (p.ut === tier) return 'ut'
  return 'base'
}

function CatChip({ placed, owned }: { placed: Placed; owned: boolean }) {
  const { id, name, req, p } = placed
  const cat = catById.get(id)
  const icon = cat?.forms.at(-1)?.icon ?? cat?.forms[0]?.icon
  const ring = cat ? RARITY_CSS_VAR[cat.rarity] : 'var(--color-rarity-uber)'

  // Ceiling hint for the base view: does a higher tier exist behind investment?
  const ceilingGated =
    p.best && p.base && tierRankValue(p.best) < tierRankValue(p.base)
      ? reqFor(p.best, p)
      : 'base'

  const title =
    req !== 'base'
      ? `${name}: only reaches this tier with its ${REQ_FULL[req]} (heavy material investment)`
      : ceilingGated !== 'base'
        ? `${name}: base form here, climbs to ${p.best} with its ${REQ_FULL[ceilingGated]}`
        : `${name}${owned ? ' (owned)' : ''}`

  return (
    <div
      title={title}
      className={`flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs transition ${
        owned ? 'bg-white/[0.04]' : 'opacity-45 grayscale'
      }`}
    >
      {icon && (
        <img
          src={catIconUrl(icon)}
          alt=""
          loading="lazy"
          className="sprite h-8 w-8 shrink-0 rounded-md bg-zinc-800 object-contain"
          style={{ boxShadow: `inset 0 0 0 1.5px ${ring}` }}
        />
      )}
      <span className="max-w-[9rem] truncate text-zinc-300">{name}</span>
      {/* Shown tier is gated behind Ultra investment (ceiling view). */}
      {req !== 'base' && (
        <span
          className="shrink-0 rounded-md bg-amber-400/15 px-1 py-px text-[11px] font-bold leading-tight tracking-wide text-amber-300 ring-1 ring-inset ring-amber-400/30"
          title={`Needs ${REQ_FULL[req]}`}
        >
          {REQ_LABEL[req]}
        </span>
      )}
      {/* Base view: flag that a higher ceiling exists with investment. */}
      {req === 'base' && ceilingGated !== 'base' && (
        <span
          className="shrink-0 rounded-md bg-white/[0.06] px-1 py-px text-[11px] font-medium leading-tight tabular-nums text-amber-300/70"
          title={`Ceiling ${p.best} with ${REQ_FULL[ceilingGated]}`}
        >
          ↑{p.best}
        </span>
      )}
    </div>
  )
}

export default function TierList() {
  const { rows, ...collection } = useUserCats()
  const [view, setView] = useState<View>('best')
  const [owned, setOwned] = useState<Owned>('all')
  const [query, setQuery] = useState('')

  // Group cats into tiers for the selected view (base gacha form vs. ceiling).
  const byTier = useMemo(() => {
    const map = new Map<TierRank, Placed[]>()
    const q = query.trim().toLowerCase()
    for (const [idStr, p] of Object.entries(tierPlacements)) {
      const id = Number(idStr)
      const tier = view === 'base' ? p.base : p.best
      if (!tier) continue
      const isOwned = rows.get(id)?.owned ?? false
      if (owned === 'owned' && !isOwned) continue
      if (owned === 'missing' && isOwned) continue
      if (q && !p.name.toLowerCase().includes(q)) continue
      if (!map.has(tier)) map.set(tier, [])
      map.get(tier)!.push({ id, name: p.name, tier, req: reqFor(tier, p), p })
    }
    for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name))
    return map
  }, [view, owned, query, rows])

  const total = useMemo(
    () => [...byTier.values()].reduce((n, l) => n + l.length, 0),
    [byTier],
  )

  return (
    <PageStack>
      <PageHeader
        title="Tier List"
        lead="The community uber and legend ranking, mapped against what you already own."
      />

      <Explainer summary="Many cats are only strong after heavy investment, so each has two placements: the base gacha form, and its ceiling after Ultra Form / Ultra Talent. A UF or UT badge means that tier is only reached with that investment.">
        Uber and Legend Rare tier list, the community reference for which units are worth chasing.
        Many cats are only strong <em>after</em> heavy investment: Cosmo, for instance, is middling
        until his Ultra Form. So each cat has two placements. Switch between the{' '}
        <span className="text-zinc-200">base</span> gacha form (what you get straight from the
        capsule) and its <span className="text-zinc-200">ceiling</span> after Ultra Form /
        Ultra Talent investment. A{' '}
        <span className="rounded bg-amber-400/15 px-1 py-px text-[11px] font-bold text-amber-300 ring-1 ring-inset ring-amber-400/30">
          UF
        </span>{' '}
        /{' '}
        <span className="rounded bg-amber-400/15 px-1 py-px text-[11px] font-bold text-amber-300 ring-1 ring-inset ring-amber-400/30">
          UT
        </span>{' '}
        badge means that tier is <span className="text-amber-300">only reached</span> with that
        investment; in the base view, a <span className="text-amber-300/70">↑tier</span> tag flags a
        higher ceiling. The Seed Tracker&rsquo;s roll planner judges &ldquo;ticket-worthy&rdquo; off
        the <span className="text-zinc-200">base</span> tier only, so it never assumes investment
        you haven&rsquo;t made.
      </Explainer>

      {collection.loadError && (
        <SyncError message={collection.loadError} onRetry={collection.retryLoad} />
      )}

      {/* Controls */}
      <FilterBar
        count={`${total} cats`}
        primary={
          <>
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search cat…"
              className="w-full sm:w-56"
            />
            <Segmented
              options={VIEW_OPTIONS}
              value={view}
              onChange={setView}
              ariaLabel="Which placement"
            />
            <Segmented
              options={OWNED_OPTIONS}
              value={owned}
              onChange={setOwned}
              ariaLabel="Show"
            />
          </>
        }
      />

      {/* Tiers */}
      <div className="space-y-1.5" data-tour="tiers">
        <Growing items={TIER_LIST_ORDER} first={3} itemKey={(tier) => tier}>
          {(tier) => {
          const list = byTier.get(tier)
          if (!list || list.length === 0) return null
          return (
            <section
              key={tier}
              aria-label={`Tier ${tier}`}
              className="flex gap-3 rounded-xl bg-zinc-900 p-2.5"
            >
              <div
                className="flex w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-zinc-950 sm:w-14"
                style={{ backgroundColor: TIER_LIST_COLOR[tier] }}
              >
                {tier}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {list.map((c) => (
                  <CatChip key={c.id} placed={c} owned={rows.get(c.id)?.owned ?? false} />
                ))}
              </div>
            </section>
          )
        }}
        </Growing>
      </div>

      {/* Attribution */}
      <Footnote>
        Tier placements from{' '}
        <a
          href={tierListData.url}
          target="_blank"
          rel="noreferrer"
          className="text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
        >
          The Battle Cats Tier List
        </a>{' '}
        by {tierListData.author} (transcribed {tierListData.fetchedOn}). All ranking credit is
        theirs; we only map names to cat icons. (UF)/(UT) placements are folded into the
        &ldquo;Ultra ceiling&rdquo; view.
      </Footnote>
    </PageStack>
  )
}
