import { memo, useState } from 'react'
import type { CatData, TalentData } from '../data/types'
import {
  abilitiesFor,
  catIconUrl,
  RARITY_CSS_VAR,
  TALENT_TYPE_COLOR,
  TALENT_TYPE_LABEL,
  talentsFor,
  ultraTalentsFor,
} from '../data/loader'
import AbilityIcons, { AbilityLegend } from './AbilityIcons'
import TraitChips from './TraitChips'
import { CatThumb, Meter } from './ui'
import { ChevronDown, Minus, Plus } from './icons'

interface Props {
  cat: CatData
  /** Tracked level of the cat (from the collection), for the Ultra Lv60 gate. */
  catLevel: number | undefined
  getLevel: (catId: number, talentId: number) => number
  setLevel: (catId: number, talentId: number, level: number) => void
}

/** The −/+ stepper shared by every talent row. */
function Step({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void
  disabled: boolean
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-zinc-300 transition hover:bg-white/[0.12] hover:text-zinc-100 disabled:opacity-25 disabled:hover:bg-white/[0.06] touch:h-9 touch:w-9"
    >
      {children}
    </button>
  )
}

function TalentRow({
  catId,
  talent,
  level,
  setLevel,
}: {
  catId: number
  talent: TalentData
  level: number
  setLevel: (catId: number, talentId: number, level: number) => void
}) {
  const pct = (Math.min(level, talent.maxLevel) / talent.maxLevel) * 100
  const color = TALENT_TYPE_COLOR[talent.type]
  const dec = () => setLevel(catId, talent.id, Math.max(0, level - 1))
  const inc = () => setLevel(catId, talent.id, Math.min(talent.maxLevel, level + 1))

  return (
    <div className="flex items-center gap-2.5 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className="min-w-0 truncate text-[13px] text-zinc-200" title={talent.description || talent.name}>
            {talent.name}
          </p>
          {/* The talent's type used to be a fixed-width coloured plate at the
              start of the row, which put a colour block before every name and
              made the list read as a table of chips. It's a qualifier, so it
              trails the name at label size. */}
          <span
            className="shrink-0 text-[11px] font-medium uppercase tracking-wide"
            style={{ color }}
            title={TALENT_TYPE_LABEL[talent.type]}
          >
            {TALENT_TYPE_LABEL[talent.type]}
          </span>
        </div>
        {/* Desktop reads the description from the hover title; on a phone
            it's written out, clamped so a long one doesn't swamp the row. */}
        {talent.description && talent.description !== talent.name && (
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-zinc-500 sm:hidden">
            {talent.description}
          </p>
        )}
        <Meter pct={pct} color={color} className="mt-1 h-1" />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Step onClick={dec} disabled={level <= 0} label={`Decrease ${talent.name}`}>
          <Minus size={14} />
        </Step>
        <span className="w-11 text-center text-xs tabular-nums text-zinc-400">
          {level}/{talent.maxLevel}
        </span>
        <Step onClick={inc} disabled={level >= talent.maxLevel} label={`Increase ${talent.name}`}>
          <Plus size={14} />
        </Step>
      </div>
    </div>
  )
}

function TalentCard({ cat, catLevel, getLevel, setLevel }: Props) {
  const [open, setOpen] = useState(false)
  const regular = talentsFor(cat.id)
  const ultra = ultraTalentsFor(cat.id)
  const all = [...regular, ...ultra]

  let cur = 0
  let max = 0
  for (const t of all) {
    cur += Math.min(getLevel(cat.id, t.id), t.maxLevel)
    max += t.maxLevel
  }
  const pct = max ? Math.round((cur / max) * 100) : 0

  const trueName = cat.forms[2]?.name ?? cat.forms[cat.forms.length - 1].name
  const trueIcon = cat.forms[2]?.icon ?? cat.forms[cat.forms.length - 1].icon
  const ultraLocked = ultra.length > 0 && (catLevel ?? 0) < 60

  return (
    <div
      className={`cv-auto overflow-hidden rounded-xl bg-zinc-900 ring-1 transition-colors ${
        open ? 'ring-white/10' : 'ring-white/5'
      }`}
    >
      {/* Collapsed header, click to expand the talent tree */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-3.5 text-left transition hover:bg-white/[0.03]"
      >
        <CatThumb src={catIconUrl(trueIcon, 96)} rarityColor={RARITY_CSS_VAR[cat.rarity]} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-semibold text-zinc-100">{trueName}</p>
          <div className="mt-1">
            <AbilityIcons catId={cat.id} showTraits={false} />
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-semibold tabular-nums leading-none text-zinc-100">{pct}%</p>
          <p className="mt-1 text-[11px] tabular-nums text-zinc-500">
            {cur}/{max} levels
          </p>
        </div>
        <ChevronDown
          size={16}
          className={`shrink-0 text-zinc-500 transition-transform duration-200 ${
            open ? '' : '-rotate-90'
          }`}
        />
      </button>

      {/* Expanded talent tree */}
      {open && (
        <div className="reveal border-t border-white/5 px-3.5 pb-3.5 pt-2">
          {(abilitiesFor(cat.id)?.targets ?? []).length > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Targets
              </span>
              <TraitChips traits={abilitiesFor(cat.id)?.targets ?? []} compact />
            </div>
          )}
          {/* Phones only: the header's ability icons explain themselves in a
              hover title, which touch never shows. */}
          <AbilityLegend catId={cat.id} className="mb-2 sm:hidden" />
          <div className="divide-y divide-white/5">
            {regular.map((t) => (
              <TalentRow
                key={t.id}
                catId={cat.id}
                talent={t}
                level={getLevel(cat.id, t.id)}
                setLevel={setLevel}
              />
            ))}
          </div>

          {ultra.length > 0 && (
            <div className="mt-3 rounded-xl bg-fuchsia-500/[0.07] px-3 py-2 ring-1 ring-inset ring-fuchsia-500/20">
              <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-fuchsia-300">
                  Ultra Talents
                </span>
                {ultraLocked && (
                  <span className="text-[11px] text-zinc-500">
                    Unlocks at Lv 60 (a 2nd Talent Orb too)
                  </span>
                )}
              </div>
              <div className={`divide-y divide-white/5 ${ultraLocked ? 'opacity-60' : ''}`}>
                {ultra.map((t) => (
                  <TalentRow
                    key={t.id}
                    catId={cat.id}
                    talent={t}
                    level={getLevel(cat.id, t.id)}
                    setLevel={setLevel}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default memo(TalentCard)
