import { ABILITY_INFO, abilitiesFor, ANTI_TRAIT_ABILITIES, TRAIT_LABEL, wikiFileUrl } from '../data/loader'
import TraitChips from './TraitChips'

/**
 * A cat's full ability profile: the traits it targets, its base attack type,
 * then its ability icons (the game's encyclopedia icons) each with a hover
 * tooltip. Anti-trait abilities (Strong/Massive/…) name their targets in the
 * tooltip. Unknown abilities and broken icons are skipped/hidden.
 */
export default function AbilityIcons({
  catId,
  size = 18,
  showTraits = true,
}: {
  catId: number
  size?: number
  showTraits?: boolean
}) {
  const data = abilitiesFor(catId)
  if (!data) return null
  const targets = data.targets.map((t) => TRAIT_LABEL[t] ?? t).join(', ')
  const nothing = data.abilities.length === 0 && data.targets.length === 0 && !data.attackType
  if (nothing) return null

  return (
    <div className="flex flex-wrap items-center gap-1">
      {showTraits && <TraitChips traits={data.targets} />}

      {data.attackType && (
        <span
          title={data.attackType === 'Area' ? 'Area Attack: hits all enemies in range' : 'Single Target'}
          className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-zinc-400"
        >
          {data.attackType}
        </span>
      )}

      {data.abilities.map((key) => {
        const info = ABILITY_INFO[key]
        if (!info) return null
        const tip =
          ANTI_TRAIT_ABILITIES.has(key) && targets ? `${info.label}: ${targets}` : info.label
        return (
          <img
            key={key}
            src={wikiFileUrl(info.icon, 48)}
            alt={info.label}
            title={tip}
            loading="lazy"
            style={{ height: size, width: size }}
            className="shrink-0 rounded-sm"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        )
      })}
    </div>
  )
}

/**
 * The same abilities as labelled lines, for touch screens. The icon row above
 * relies on hover titles; a phone has no hover, so where there's room (an
 * opened card) this spells each one out, anti-trait targets included.
 */
export function AbilityLegend({ catId, className = '' }: { catId: number; className?: string }) {
  const data = abilitiesFor(catId)
  if (!data || data.abilities.length === 0) return null
  const targets = data.targets.map((t) => TRAIT_LABEL[t] ?? t).join(', ')
  return (
    <ul className={`grid grid-cols-1 gap-1 min-[420px]:grid-cols-2 ${className}`}>
      {data.abilities.map((key) => {
        const info = ABILITY_INFO[key]
        if (!info) return null
        return (
          <li key={key} className="flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-400">
            <img
              src={wikiFileUrl(info.icon, 48)}
              alt=""
              loading="lazy"
              className="h-4 w-4 shrink-0 rounded-sm"
              onError={(e) => {
                e.currentTarget.style.display = 'none'
              }}
            />
            <span className="min-w-0 truncate">
              {info.label}
              {ANTI_TRAIT_ABILITIES.has(key) && targets ? ` (${targets})` : ''}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
