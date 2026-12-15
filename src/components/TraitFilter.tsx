import { TRAIT_COLOR, TRAIT_LABEL, TRAIT_ORDER } from '../data/loader'
import { Chip } from './ui'

/**
 * Target-trait facet.
 *
 * This used to be a button that opened an absolutely-positioned popover, a
 * third interaction pattern in a toolbar that already had pills and a segmented
 * switch, and one that clipped awkwardly at the right edge on a phone. It is now
 * a plain labelled chip group that lives inside the page's own "Filters" panel,
 * so every facet on the page opens and reads the same way.
 */
export default function TraitFilter({
  selected,
  onToggle,
  onClear,
}: {
  selected: Set<string>
  onToggle: (trait: string) => void
  onClear: () => void
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Target trait</p>
        {selected.size > 0 && (
          <button
            onClick={onClear}
            className="text-xs text-zinc-500 underline underline-offset-2 transition hover:text-zinc-300"
          >
            Clear {selected.size}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TRAIT_ORDER.map((t) => (
          <Chip
            key={t}
            active={selected.has(t)}
            onClick={() => onToggle(t)}
            color={TRAIT_COLOR[t]}
            title={`Cats whose abilities target ${TRAIT_LABEL[t]} enemies`}
          >
            {TRAIT_LABEL[t]}
          </Chip>
        ))}
      </div>
    </div>
  )
}
