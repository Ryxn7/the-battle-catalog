import { useState, type ComponentProps } from 'react'

/** The largest count an integer column can store. Anything above it would never save. */
export const MAX_COUNT = 2_147_483_647

type Props = Omit<
  ComponentProps<'input'>,
  'type' | 'value' | 'onChange' | 'onBlur' | 'min' | 'max'
> & {
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
  /** What a cleared field saves. Left out, clearing it saves nothing. */
  emptyAs?: number
}

/**
 * The site's only whole-number field. What you type stays on screen until you
 * leave, and only the number it stands for, kept within the limits, is saved.
 * Writing the saved number back while you type puts it under the caret: clear
 * the field, get "3" back, type 5, and 35 is saved.
 */
export default function NumberInput({
  value,
  onChange,
  min = 0,
  max = MAX_COUNT,
  emptyAs,
  ...rest
}: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={draft ?? value}
      onChange={(e) => {
        const text = e.target.value
        const typed = parseInt(text, 10)
        const n = Number.isNaN(typed) ? emptyAs : typed
        // Too small may be the start of a longer number. Too large never is.
        setDraft(typed > max ? String(max) : text)
        if (n === undefined) return
        const next = Math.min(max, Math.max(min, n))
        if (next !== value) onChange(next)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
