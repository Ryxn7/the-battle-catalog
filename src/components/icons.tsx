/**
 * The app's icon set, drawn, not typed.
 *
 * The UI used to reach for whatever glyph was closest to hand: ✓ + ✕ › ▾ ★ ☆ ⤳
 * ☣ ↻ 🐾 🐱. Those come from a dozen different type designers, so they never
 * shared a stroke weight, an optical size or a baseline, and a row of them read
 * as noise. These are all drawn on a 24-unit grid at a 1.75 stroke so a check
 * next to a chevron next to a crown looks like one family.
 *
 * All of them inherit `currentColor` and take their size from `size` (px), so
 * they colour and scale with the text they sit in.
 */
import type { SVGProps } from 'react'

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number
}

/** Shared stroke geometry. Filled icons override `fill`/`stroke` themselves. */
function Svg({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const ChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 5l7 7-7 7" />
  </Svg>
)

export const ChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 9l7 7 7-7" />
  </Svg>
)

export const Check = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12.5l5 5 10-11" />
  </Svg>
)

export const Plus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)

export const Minus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14" />
  </Svg>
)

export const Close = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)

export const Search = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16l4.5 4.5" />
  </Svg>
)

export const Filters = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M7 12h10M10 17h4" />
  </Svg>
)

export const Menu = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
)

/** Crown, for Legend-chapter clear stars. Filled when earned. */
export const Crown = ({ filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <Svg {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="M4 17.5h16M4.5 7.5l3.5 3 4-5.5 4 5.5 3.5-3-1.5 8h-12z" />
  </Svg>
)

/**
 * The trace action on the seed tracker: follow a path to a destination without
 * moving. An arrow that curves to a point reads as "show me the way there",
 * where the old ⤳ read as a stray dingbat.
 */
export const Trace = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 17c5.5 0 8-2.5 8-6.5" />
    <path d="M9 6.5l3-2.5 3 2.5" />
    <circle cx="19" cy="17" r="2" />
    <path d="M12 17h5" />
  </Svg>
)

export const Undo = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9h11a5 5 0 010 10h-6" />
    <path d="M7.5 5.5L4 9l3.5 3.5" />
  </Svg>
)

export const Reset = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12a7.5 7.5 0 107.5-7.5c-2.6 0-4.9 1.3-6.2 3.3" />
    <path d="M4 4.5V9h4.5" />
  </Svg>
)

/** Zombie Outbreak overlay, the game's own biohazard cue, drawn to match. */
export const Biohazard = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="2.5" />
    <path d="M12 9.5a4.5 4.5 0 01-2.2-4.3M9.9 13.3a4.5 4.5 0 01-4.7 1.1M14.1 13.3a4.5 4.5 0 004.7 1.1" />
    <path d="M12 3.2a5 5 0 013 8.3M6.2 18.6a5 5 0 01.6-8.8M17.8 18.6a5 5 0 00-.6-8.8M8.6 19.6a5 5 0 006.8 0" />
  </Svg>
)

export const ExternalLink = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 4h6v6" />
    <path d="M20 4l-8.5 8.5" />
    <path d="M18 14.5V19a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 014 19V8a1.5 1.5 0 011.5-1.5H10" />
  </Svg>
)

export const Info = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.5" />
    <path d="M12 7.8v.4" />
  </Svg>
)

export const ArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 12h15" />
    <path d="M13.5 6.5L19 12l-5.5 5.5" />
  </Svg>
)

export const Warning = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 4.5l8.5 15h-17z" />
    <path d="M12 10v4" />
    <path d="M12 16.8v.4" />
  </Svg>
)

/**
 * The app mark. A paw drawn as one shape at the same weight as the icon set,
 * replacing the 🐾 emoji, which rendered as a different picture on every OS and
 * was the one piece of the identity we didn't control.
 */
export const Paw = ({ size = 20, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    <ellipse cx="7" cy="8.2" rx="2.1" ry="2.7" />
    <ellipse cx="12" cy="6.6" rx="2.2" ry="2.9" />
    <ellipse cx="17" cy="8.2" rx="2.1" ry="2.7" />
    <path d="M12 11.4c2.9 0 5.6 2.2 5.6 4.8 0 2-1.6 3.2-3.6 3.2-1 0-1.4-.35-2-.35s-1 .35-2 .35c-2 0-3.6-1.2-3.6-3.2 0-2.6 2.7-4.8 5.6-4.8z" />
  </svg>
)

/** Cat silhouette, for icon-art fallbacks where the CDN has no sprite. */
export const CatGlyph = ({ size = 20, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    <path d="M5.5 5.2l1.1 3.4A7.4 7.4 0 0112 7.2c1.9 0 3.7.5 5.4 1.4l1.1-3.4a.6.6 0 011.05.2l.9 4.4c.6 1 .95 2.1.95 3.3 0 3.4-3.3 6.1-7.4 6.1s-7.4-2.7-7.4-6.1c0-1.2.35-2.3.95-3.3l.9-4.4a.6.6 0 011.05-.2z" />
  </svg>
)
