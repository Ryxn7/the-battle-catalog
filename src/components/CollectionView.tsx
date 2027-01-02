import { useMemo } from 'react'
import { catById, catIconUrl, FORM_LABEL, RARITY_CSS_VAR, RARITY_LABEL, RARITY_ORDER } from '../data/loader'
import type { SharedCollection as Shared } from '../lib/sharing'
import Growing from './Growing'
import OwnedSummary, { countOwned } from './OwnedSummary'
import { CatThumb, EmptyState } from './ui'

/** Best first: this page is for showing off. */
const RARITIES = [...RARITY_ORDER].reverse()

/** Another player's owned cats, read-only. */
export default function CollectionView({ shared }: { shared: Shared }) {
  const { summary, sections } = useMemo(() => {
    // A cat this copy of the site doesn't know yet is left out of both.
    const known = shared.cats.flatMap(([id, form, level, plus]) => {
      const cat = catById.get(id)
      return cat ? [{ cat, form: Math.min(form, cat.forms.length - 1), level, plus }] : []
    })
    const ids = new Set(known.map(({ cat }) => cat.id))
    return {
      summary: countOwned((id) => ids.has(id)),
      sections: RARITIES.map((r) => ({ rarity: r, cats: known.filter(({ cat }) => cat.rarity === r) })).filter(
        (s) => s.cats.length > 0,
      ),
    }
  }, [shared])

  return (
    <>
      <OwnedSummary summary={summary} />
      {sections.length === 0 && <EmptyState>No cats marked as owned yet.</EmptyState>}
      {sections.map(({ rarity, cats }) => (
        <section key={rarity} aria-label={RARITY_LABEL[rarity]}>
          <h2
            className="mb-3 flex items-baseline gap-2.5 text-base font-semibold"
            style={{ color: RARITY_CSS_VAR[rarity] }}
          >
            {RARITY_LABEL[rarity]}
            <span className="text-xs font-normal tabular-nums text-zinc-500">{cats.length}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <Growing items={cats} first={12} itemKey={({ cat }) => cat.id}>
              {({ cat, form, level, plus }) => (
                <li className="cv-auto flex items-center gap-3 rounded-xl bg-zinc-900 p-3.5 ring-1 ring-white/10">
                  <CatThumb
                    src={catIconUrl(cat.forms[form].icon, 128)}
                    rarityColor={RARITY_CSS_VAR[rarity]}
                    size={52}
                  />
                  <div className="min-w-0">
                    <p
                      className="truncate font-display text-sm font-semibold text-zinc-100"
                      title={cat.forms[form].name}
                    >
                      {cat.forms[form].name}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-zinc-400">
                      Lv {level}
                      {plus > 0 && `+${plus}`} · {FORM_LABEL[form]}
                    </p>
                  </div>
                </li>
              )}
            </Growing>
          </ul>
        </section>
      ))}
    </>
  )
}
