import { cats, RARITY_CSS_VAR, RARITY_LABEL, RARITY_ORDER } from '../data/loader'
import { Meter, Panel } from './ui'

/** How many cats of each rarity, and in all, `owns` says yes to. */
export function countOwned(owns: (catId: number) => boolean) {
  const per = new Map(RARITY_ORDER.map((r) => [r, { owned: 0, total: 0 }]))
  let owned = 0
  for (const cat of cats) {
    const s = per.get(cat.rarity)!
    s.total++
    if (owns(cat.id)) {
      s.owned++
      owned++
    }
  }
  return { per, owned, total: cats.length }
}

/** Where a collection stands. One panel: the headline number leads, the
 *  per-rarity detail supports it, and nothing else competes. */
export default function OwnedSummary({ summary }: { summary: ReturnType<typeof countOwned> }) {
  const overallPct = Math.round((summary.owned / summary.total) * 100)
  return (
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
                <span className="truncate text-xs font-medium" style={{ color: RARITY_CSS_VAR[r] }}>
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
  )
}
