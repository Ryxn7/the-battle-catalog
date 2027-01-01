import { memo, useState } from 'react'
import type { CatData } from '../data/types'
import { abilitiesFor, catIconUrl, FORM_LABEL, RARITY_CSS_VAR } from '../data/loader'
import type { UserCat, UserCatPatch } from '../hooks/useUserCats'
import TraitChips from './TraitChips'
import { CatThumb, Meter } from './ui'
import { Check, Plus } from './icons'

interface Props {
  cat: CatData
  row: UserCat | undefined
  update: (catId: number, patch: UserCatPatch) => void
  /** Talent completion 0..100 for owned cats that have talents; null otherwise. */
  talentPct: number | null
  /** Whether this card's details are open (one card at a time, owned by the page). */
  expanded: boolean
  onToggle: (catId: number) => void
  /** Lets a guided tour point here (data/tours.ts). */
  tour?: string
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * A number field with its unit label, used for level and plus level. The text
 * stays local while you type and only whole numbers are committed: committing a
 * cleared field as `min` wrote "1" back under the caret, so retyping 45 into
 * the Level box saved 145, clamped to 60.
 */
function NumberField({
  label,
  ariaLabel,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  ariaLabel: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <label className="flex flex-1 items-center gap-1.5 rounded-lg bg-zinc-800 px-2.5 py-1.5 transition focus-within:ring-zinc-600">
      <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={draft ?? value}
        onChange={(e) => {
          const text = e.target.value
          const n = parseInt(text, 10)
          if (Number.isNaN(n)) {
            setDraft(text) // empty mid-edit: commit nothing yet
            return
          }
          const next = clamp(n, min, max)
          setDraft(next === n ? text : String(next))
          if (next !== value) onChange(next)
        }}
        onBlur={() => setDraft(null)}
        className="w-full min-w-0 bg-transparent text-sm tabular-nums text-zinc-100 outline-none"
        aria-label={ariaLabel}
      />
    </label>
  )
}

function CatCard({ cat, row, update, talentPct, expanded, onToggle, tour }: Props) {
  const owned = row?.owned ?? false
  const form = clamp(row?.form ?? 0, 0, cat.forms.length - 1)
  const displayForm = owned ? form : 0
  const color = RARITY_CSS_VAR[cat.rarity]

  return (
    <div
      data-tour={tour}
      className={`cv-auto rounded-xl p-3.5 ring-1 transition-colors ${
        owned ? 'bg-zinc-900 ring-white/10' : 'bg-zinc-900 ring-white/5 hover:bg-zinc-900'
      }`}
    >
      <div className="flex items-center gap-3">
        {/* The whole identity block toggles the details, so the resting grid can
            stay quiet, form, level and talents live behind this click. */}
        <button
          onClick={() => onToggle(cat.id)}
          aria-expanded={expanded}
          aria-label={`${cat.forms[displayForm].name}: ${expanded ? 'hide' : 'show'} details`}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <CatThumb
            src={catIconUrl(cat.forms[displayForm].icon, 128)}
            rarityColor={color}
            owned={owned}
            size={52}
          />

          {/* Just the name at rest. Rarity is already carried by the section
              header and the icon's ring, and the traits live in the details -
              repeating them on 875 cards is what made the grid feel busy.
              Collapsed cards truncate to keep the grid even; an open card is the
              one you're actually reading, so it wraps to show the whole name. */}
          <div className="min-w-0 flex-1">
            <p
              className={`font-display text-sm font-semibold text-zinc-100 ${expanded ? '' : 'truncate'}`}
              title={cat.forms[displayForm].name}
            >
              {cat.forms[displayForm].name}
            </p>
          </div>
        </button>

        {/* Owned toggle, deliberately low-contrast. The card already signals
            owned through the icon's colour, so this only needs to be legible,
            not loud. */}
        <button
          onClick={() => update(cat.id, { owned: !owned })}
          aria-pressed={owned}
          aria-label={owned ? 'Owned, click to unmark' : 'Not owned, click to mark owned'}
          title={owned ? 'Owned' : 'Mark owned'}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition touch:h-10 touch:w-10 ${
            owned
              ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-inset ring-emerald-500/30 hover:bg-emerald-500/20'
              : 'text-zinc-600 ring-1 ring-inset ring-zinc-700 hover:text-zinc-200 hover:ring-zinc-500'
          }`}
        >
          {owned ? <Check size={15} /> : <Plus size={15} />}
        </button>
      </div>

      {expanded && (
        <div className="reveal mt-3.5 space-y-2.5 border-t border-white/5 pt-3.5">
          {/* Traits live here now, useful when you're looking at one cat, noise
              when it's 875 of them at once. */}
          {(abilitiesFor(cat.id)?.targets ?? []).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Targets
              </span>
              <TraitChips traits={abilitiesFor(cat.id)?.targets ?? []} compact />
            </div>
          )}

          {!owned ? (
            <p className="text-xs leading-relaxed text-zinc-500">
              Not in your collection yet. Mark it owned with the{' '}
              <Plus size={11} className="inline align-[-1px] text-zinc-400" /> to track form and
              level.
            </p>
          ) : (
            <>
              {/* Form selector, segmented, only the forms this cat has. */}
              <div
                className="flex gap-0.5 rounded-lg bg-zinc-800 p-0.5"
                role="group"
                aria-label="Current form"
              >
                {cat.forms.map((f, i) => (
                  <button
                    key={i}
                    onClick={() => update(cat.id, { form: i })}
                    title={f.name}
                    aria-pressed={i === form}
                    className={`flex-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition touch:py-2 ${
                      i === form
                        ? 'bg-zinc-100 text-zinc-900'
                        : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                    }`}
                  >
                    {FORM_LABEL[i]}
                  </button>
                ))}
              </div>

              {/* Level + plus level. */}
              <div className="flex items-center gap-2">
                <NumberField
                  label="Lv"
                  ariaLabel="Level"
                  value={row?.level ?? 1}
                  min={1}
                  max={60}
                  onChange={(n) => update(cat.id, { level: n })}
                />
                <NumberField
                  label="+"
                  ariaLabel="Plus level"
                  value={row?.plus_level ?? 0}
                  min={0}
                  max={120}
                  onChange={(n) => update(cat.id, { plus_level: n })}
                />
              </div>

              {talentPct !== null && (
                <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                  <span className="shrink-0">Talents</span>
                  <Meter
                    pct={talentPct}
                    color="var(--color-rarity-legend)"
                    className="h-1 flex-1"
                  />
                  <span className="shrink-0 tabular-nums">{Math.round(talentPct)}%</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

// Only the edited cat's row changes identity, so memo keeps the other ~874
// cards from re-rendering on each edit.
export default memo(CatCard)
