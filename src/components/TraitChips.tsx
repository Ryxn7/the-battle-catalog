import { TRAIT_COLOR, TRAIT_LABEL, TRAIT_ORDER } from '../data/loader'

/**
 * Target-trait chips for a cat (the traits its anti-trait abilities act on).
 * The wiki has no per-trait icon files, so these use the game's color language
 * as labelled chips, which also reads clearly next to the trait filter.
 */
export default function TraitChips({ traits, compact = false }: { traits: string[]; compact?: boolean }) {
  if (traits.length === 0) return null
  const ordered = [...traits].sort(
    (a, b) => TRAIT_ORDER.indexOf(a as never) - TRAIT_ORDER.indexOf(b as never),
  )
  return (
    <>
      {ordered.map((t) => {
        const color = TRAIT_COLOR[t] ?? '#a1a1aa'
        return (
          <span
            key={t}
            title={`Targets ${TRAIT_LABEL[t] ?? t} enemies`}
            /* 11px is the floor across the app, 9 and 10px chips were a
               contrast failure on a phone held at arm's length, and stacking
               three sizes of chip was half of why these rows looked busy. */
            className={`shrink-0 rounded-md font-medium ${compact ? 'px-1.5 py-px text-[11px]' : 'px-1.5 py-0.5 text-[11px]'}`}
            style={{ color, backgroundColor: `${color}22`, border: `1px solid ${color}55` }}
          >
            {TRAIT_LABEL[t] ?? t}
          </span>
        )
      })}
    </>
  )
}
