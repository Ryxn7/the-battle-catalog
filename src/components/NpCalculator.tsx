import { useMemo, useState } from 'react'
import { cats, hasTalents, talentsFor, ultraTalentsFor } from '../data/loader'
import { npForRange } from '../lib/optimizer'
import { Panel, SectionHeading } from './ui'

const calcCats = cats
  .filter((c) => hasTalents(c.id))
  .sort((a, b) => a.forms[a.forms.length - 1].name.localeCompare(b.forms[b.forms.length - 1].name))

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const fieldCls =
  'mt-1.5 w-full rounded-lg bg-zinc-800 px-2.5 py-2 text-sm text-zinc-100 transition hover:ring-zinc-700 focus:ring-zinc-600'

/** Standalone "current level -> target level = NP required" calculator. */
export default function NpCalculator() {
  const [catId, setCatId] = useState(calcCats[0]?.id ?? 0)
  const talents = useMemo(() => [...talentsFor(catId), ...ultraTalentsFor(catId)], [catId])
  const [talentId, setTalentId] = useState(talents[0]?.id ?? 0)
  const talent = talents.find((t) => t.id === talentId) ?? talents[0]
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(talent?.maxLevel ?? 1)

  const onCatChange = (id: number) => {
    setCatId(id)
    const first = [...talentsFor(id), ...ultraTalentsFor(id)][0]
    setTalentId(first?.id ?? 0)
    setFrom(0)
    setTo(first?.maxLevel ?? 1)
  }
  const onTalentChange = (id: number) => {
    setTalentId(id)
    const t = talents.find((x) => x.id === id)
    setFrom(0)
    setTo(t?.maxLevel ?? 1)
  }

  const max = talent?.maxLevel ?? 1
  const safeFrom = clamp(from, 0, max)
  const safeTo = clamp(to, safeFrom, max)
  const np = talent ? npForRange(talent.npCostPerLevel, safeFrom, safeTo) : 0

  return (
    <Panel>
      <SectionHeading meta="what any level range costs">NP calculator</SectionHeading>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-zinc-500">
          Cat
          <select
            value={catId}
            onChange={(e) => onCatChange(Number(e.target.value))}
            className={fieldCls}
          >
            {calcCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.forms[c.forms.length - 1].name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Talent
          <select
            value={talentId}
            onChange={(e) => onTalentChange(Number(e.target.value))}
            className={fieldCls}
          >
            {talents.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (max {t.maxLevel})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Current level
          <input
            type="number"
            min={0}
            max={max}
            value={safeFrom}
            onChange={(e) => setFrom(clamp(parseInt(e.target.value, 10) || 0, 0, max))}
            className={`${fieldCls} tabular-nums`}
          />
        </label>
        <label className="text-xs font-medium text-zinc-500">
          Target level
          <input
            type="number"
            min={safeFrom}
            max={max}
            value={safeTo}
            onChange={(e) => setTo(clamp(parseInt(e.target.value, 10) || 0, 0, max))}
            className={`${fieldCls} tabular-nums`}
          />
        </label>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-3 rounded-xl bg-zinc-800 px-4 py-3">
        <span className="text-xs tabular-nums text-zinc-500">
          Lv {safeFrom} → {safeTo}
        </span>
        <span className="text-xl font-semibold tabular-nums text-zinc-100">
          {np.toLocaleString()} <span className="text-sm font-normal text-zinc-500">NP</span>
        </span>
      </div>
    </Panel>
  )
}
