/**
 * The layout system.
 *
 * One rule governs everything here: **colour is information**. The blue-black
 * ramp carries structure, near-white carries emphasis, and a hue only appears
 * when it means something the reader can act on. The cyan brand accent is
 * allowed the active tab, the primary action and the focus ring, and nothing
 * else; the page backdrop's faint glow is the one place colour is atmosphere.
 * (The palette is the July one, restored 2026-12-11 at the owner's request on
 * top of this structure; see the @theme block in index.css.)
 *
 * The second rule: **a card is a claim that something is a discrete object.**
 * Most groups are not. A queue of talent recommendations is a list, so it is a
 * ruled list; a cat you can level is an object, so it gets a surface. Wrapping
 * every group in a floating rounded rectangle is what made the old build read
 * as one texture from top to bottom.
 *
 * - **Two surfaces, never three.** `Panel` is a lit object on the page ground.
 *   `Row` is a line in a list and has no container at all. A panel inside a
 *   panel is always a mistake.
 * - **Depth from light, not from glow.** `.raised` is a top-edge highlight plus
 *   an offset shadow, which is how a lit object looks. See index.css.
 * - **A type scale with real steps**: 36/30/17/14/13/11. Fredoka for headings
 *   and names (font-display), Nunito for text and every number. 11px is the floor.
 * - **Rhythm from contrast**: tight inside a group, generous between them, and
 *   more space above a heading than below it.
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  CatGlyph,
  ChevronDown,
  Close,
  Filters as FiltersIcon,
  Info,
  Search as SearchIcon,
  Warning,
} from './icons'

/* ── Page frame ──────────────────────────────────────────────────────────── */

/**
 * Every page opens the same way: a title at display scale, then one line of
 * what this is for. The old build started cold on a filter bar, so the only
 * "where am I" signal was which tab looked active.
 */
export function PageHeader({
  title,
  lead,
  actions,
}: {
  title: string
  lead?: string
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-[30px] font-semibold leading-[1.05] text-zinc-100 sm:text-[38px]">
          {title}
        </h1>
        {lead && (
          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-zinc-400">{lead}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/**
 * The inline jargon explanation every page carries.
 *
 * Explaining the terms in place is a product commitment, so none of this text
 * may disappear. But a six-line paragraph at the top of every page pushed the
 * tool below the fold on a phone and was read once, ever. The plain-language
 * sentence stays visible always; the term-by-term depth is one tap away.
 */
export function Explainer({ summary, children }: { summary: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()

  return (
    <section aria-label="About this page">
      <div className="flex items-start gap-3 border-l border-zinc-700 pl-4">
        <Info size={15} className="mt-[3px] shrink-0 text-zinc-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-relaxed text-zinc-400">{summary}</p>
          {children && (
            <>
              <button
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-controls={id}
                className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-zinc-300 transition hover:text-zinc-100 touch:-mb-2 touch:py-2"
              >
                {open ? 'Hide the details' : 'How this works'}
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
                />
              </button>
              {open && (
                <div id={id} className="reveal mt-3 text-sm leading-relaxed text-zinc-400">
                  {children}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

/* ── Surfaces ────────────────────────────────────────────────────────────── */

/**
 * A lit object on the page ground. Use it for something genuinely discrete: a
 * summary, a group of controls, one cat. Not for "a list lives here".
 */
export function Panel({
  children,
  className = '',
  padded = true,
  style,
  tour,
}: {
  children: ReactNode
  className?: string
  padded?: boolean
  /** e.g. a rarity wash as backgroundImage; the zinc-900 fill still shows beneath. */
  style?: CSSProperties
  /** Lets a guided tour point here (data/tours.ts). */
  tour?: string
}) {
  return (
    <section
      className={`raised rounded-xl bg-zinc-900 ${padded ? 'p-4 sm:p-5' : ''} ${className}`}
      style={style}
      data-tour={tour}
    >
      {children}
    </section>
  )
}

/**
 * One line in a list. No container, no fill, no radius: a hairline separates it
 * from the next line and alignment does the rest. Stacking twenty of these
 * reads as a table, which is what the data actually is.
 *
 * `boxed` opts into a real surface for the cases that are genuinely a cell in a
 * grid rather than a row in a list. `style` carries per-row paint that classes
 * can't express, e.g. the rarity wash on the Optimizer's queue (rarityGradient).
 * The last row drops only its bottom hairline (last:border-b-0), so a side edge
 * such as that rarity stripe survives on the final row too.
 */
export function Row({
  children,
  className = '',
  interactive = false,
  boxed = false,
  style,
}: {
  children: ReactNode
  className?: string
  interactive?: boolean
  boxed?: boolean
  style?: CSSProperties
}) {
  if (boxed) {
    return (
      <div
        className={`rounded-lg bg-zinc-900 ${interactive ? 'transition hover:bg-zinc-800' : ''} ${className}`}
        style={style}
      >
        {children}
      </div>
    )
  }
  return (
    <div
      className={`border-b border-white/[0.055] last:border-b-0 ${
        interactive ? 'transition hover:bg-white/[0.025]' : ''
      } ${className}`}
      style={style}
    >
      {children}
    </div>
  )
}

/** Wraps a set of `Row`s so the group reads as one ruled table. */
export function RowList({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`border-t border-white/[0.055] ${className}`}>{children}</div>
}

/**
 * A section title. `meta` carries the count or qualifier that used to be jammed
 * into the heading itself at a different weight; `action` is the one secondary
 * control a section is allowed.
 */
export function SectionHeading({
  children,
  meta,
  action,
  id,
}: {
  children: ReactNode
  meta?: ReactNode
  action?: ReactNode
  id?: string
}) {
  return (
    <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="flex items-baseline gap-2.5 text-[17px] font-semibold text-zinc-100">
        {children}
        {meta != null && <span className="text-[13px] font-normal text-zinc-500">{meta}</span>}
      </h2>
      {action}
    </div>
  )
}

/** A sub-heading inside a section (gacha pool, form group, tier). */
export function SubHeading({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  return (
    <h3 className="mb-2.5 flex items-baseline gap-2 text-[13px] font-medium text-zinc-400">
      {children}
      {meta != null && <span className="text-xs font-normal text-zinc-600">{meta}</span>}
    </h3>
  )
}

/* ── Controls ────────────────────────────────────────────────────────────── */

/**
 * Search and the one or two switches you reach for constantly, with every other
 * facet folded into a drawer.
 *
 * The old bars laid five control groups into one wrapping flex row. On a phone
 * that wrapped to four ragged lines of differently-shaped controls before you
 * saw a single cat. Rarity and trait are real facets, so they stay one tap away
 * with a live count; they just no longer cost four lines of the viewport to not
 * use.
 */
export function FilterBar({
  primary,
  count,
  facetCount = 0,
  children,
}: {
  primary: ReactNode
  count?: ReactNode
  /** Number of active facets inside the drawer, shown on the trigger. */
  facetCount?: number
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {primary}
        {children && (
          <button
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={id}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition ${
              facetCount > 0
                ? 'bg-zinc-100 text-zinc-900'
                : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
            }`}
          >
            <FiltersIcon size={14} />
            Filters
            {facetCount > 0 && <span className="tabular-nums">{facetCount}</span>}
          </button>
        )}
        {count != null && (
          <p className="ml-auto shrink-0 text-[13px] tabular-nums text-zinc-500">{count}</p>
        )}
      </div>
      {open && children && (
        <div id={id} className="reveal raised space-y-5 rounded-xl bg-zinc-900 p-4">
          {children}
        </div>
      )}
    </div>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className = 'w-full sm:w-64',
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  className?: string
}) {
  return (
    <div className={`relative ${className}`}>
      <SearchIcon
        size={15}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-lg bg-zinc-900 pl-9 pr-8 text-sm text-zinc-100 transition placeholder:text-zinc-600 hover:bg-zinc-800 focus:bg-zinc-800"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 transition hover:text-zinc-200 touch:right-0.5 touch:p-2.5"
        >
          <Close size={13} />
        </button>
      )}
    </div>
  )
}

/**
 * A segmented switch for mutually exclusive views. One control, one shape:
 * these used to be three different button treatments across three pages doing
 * exactly the same job.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (v: T) => void
  ariaLabel: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex h-9 shrink-0 items-center gap-0.5 rounded-lg bg-zinc-900 p-0.5"
    >
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`h-8 whitespace-nowrap rounded-[7px] px-3 text-[13px] transition ${
            value === v
              ? 'bg-zinc-100 font-medium text-zinc-900'
              : 'text-zinc-400 hover:text-zinc-100'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** A toggle-on-itself filter pill. `color` tints it when active (rarity, trait). */
export function Chip({
  active,
  onClick,
  color,
  title,
  children,
}: {
  active: boolean
  onClick: () => void
  color?: string
  title?: string
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`shrink-0 rounded-md px-2.5 py-1 text-[13px] font-medium transition touch:py-2 ${
        active ? 'text-zinc-950' : 'bg-zinc-800 text-zinc-400 hover:text-zinc-100'
      }`}
      style={active ? { backgroundColor: color ?? 'var(--color-zinc-100)' } : undefined}
    >
      {children}
    </button>
  )
}

/** A neutral secondary button: the same shape everywhere it appears. */
export function GhostButton({
  onClick,
  children,
  title,
  className = '',
  ...rest
}: {
  onClick: () => void
  children: ReactNode
  title?: string
  className?: string
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'title' | 'className'>) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-[13px] font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-zinc-100 ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

/* ── Signals ─────────────────────────────────────────────────────────────── */

export type Tone = 'neutral' | 'accent' | 'success' | 'caution' | 'danger' | 'talent' | 'info'

/**
 * Badge tones are flat text on a low-alpha wash of their own hue. No borders,
 * no rings: a badge is a label, and giving each one an outline is what turned a
 * queue row into a strip of buttons.
 */
const TONE: Record<Tone, string> = {
  neutral: 'bg-white/[0.07] text-zinc-300',
  accent: 'bg-accent/15 text-accent-2',
  success: 'bg-emerald-500/15 text-emerald-300',
  caution: 'bg-amber-500/15 text-amber-300',
  danger: 'bg-red-500/15 text-red-300',
  talent: 'bg-fuchsia-500/15 text-fuchsia-300',
  // Indigo, not the rare blue: with a cyan accent the two washes were
  // indistinguishable, and "Dark only" sits right next to an accent "Bundle".
  info: 'bg-rarity-super/15 text-rarity-super',
}

export function Badge({
  tone = 'neutral',
  children,
  title,
  className = '',
  style,
}: {
  tone?: Tone
  children: ReactNode
  title?: string
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <span
      title={title}
      style={style}
      className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium leading-[1.45] ${TONE[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

/** A thin progress bar. `color` is a CSS colour so rarity vars pass straight in. */
export function Meter({
  pct,
  color = 'var(--color-zinc-100)',
  className = 'h-1',
}: {
  pct: number
  color?: string
  className?: string
}) {
  return (
    <div className={`overflow-hidden rounded-full bg-white/[0.08] ${className}`}>
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out"
        style={{ width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color }}
      />
    </div>
  )
}

/**
 * A headline number with its label. The figure is the point, so it gets display
 * scale and tabular figures; everything around it stays at label weight.
 */
export function Stat({
  label,
  value,
  meta,
  pct,
  color,
  to,
  text = false,
}: {
  label: string
  value: string
  meta: string
  pct?: number
  color?: string
  to?: string
  /** The value is a phrase, not a figure: sized for reading, not for scanning. */
  text?: boolean
}) {
  const body = (
    <>
      <p className="text-[13px] font-medium text-zinc-500 transition group-hover:text-zinc-400">
        {label}
      </p>
      <p
        className={`mt-1.5 font-semibold text-zinc-100 ${
          text ? 'text-[15px] leading-snug' : 'text-[28px] leading-none tabular-nums'
        }`}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[13px] leading-snug text-zinc-500">{meta}</p>
      {pct != null && <Meter pct={pct} color={color} className="mt-3.5 h-[3px]" />}
    </>
  )
  // p-3 on a phone: three tiles across 360px left ~70px each and the meta line broke into 3 rows.
  const cls = 'group block rounded-xl bg-zinc-900 raised p-3 transition hover:bg-zinc-800 sm:p-4'
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/**
 * A cat sprite framed by its rarity.
 *
 * Rarity used to be carried by a 3px coloured `border-left` on the row, which
 * put a hard stripe of saturated colour at the start of every line: six of them
 * stacked read as a barcode, and the colour sat furthest from the thing it
 * described. Here the rarity rings the art it belongs to.
 */
export function CatThumb({
  src,
  rarityColor,
  size = 36,
  owned = true,
  alt = '',
  className = '',
}: {
  src: string
  rarityColor?: string
  size?: number
  owned?: boolean
  alt?: string
  className?: string
}) {
  // Keyed to the source: a card that switches form reuses this thumb, and one
  // failed icon must not hide the next.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = failedSrc === src
  return (
    <span
      /* Recessed below its card, never lighter than it: the sprite sits in a
         well, which is what makes the art read as the object and the tile as
         the frame. */
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-lg bg-zinc-950 ${className}`}
      style={{
        height: size,
        width: size,
        boxShadow: rarityColor
          ? owned
            ? `inset 0 0 0 1.5px ${rarityColor}`
            : `inset 0 0 0 1px color-mix(in srgb, ${rarityColor} 35%, transparent)`
          : 'inset 0 0 0 1px rgb(255 255 255 / 0.07)',
      }}
    >
      {failed ? (
        <CatGlyph size={Math.round(size * 0.5)} className="text-zinc-700" />
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
          className={`sprite h-full w-full object-contain p-px ${owned ? '' : 'opacity-35 grayscale'}`}
        />
      )}
    </span>
  )
}

/* ── Disclosure ──────────────────────────────────────────────────────────── */

/**
 * The one expander shape, for secondary detail that must stay reachable but
 * should not occupy the resting page: spawn timings, provenance, long lists.
 */
export function Disclosure({
  summary,
  meta,
  children,
  defaultOpen = false,
}: {
  summary: ReactNode
  meta?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <div className="rounded-xl bg-zinc-900">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[13px] font-medium text-zinc-300 transition hover:text-zinc-100"
      >
        <ChevronDown
          size={14}
          className={`shrink-0 text-zinc-500 transition-transform duration-200 ${open ? '' : '-rotate-90'}`}
        />
        <span className="min-w-0 flex-1">{summary}</span>
        {meta != null && <span className="shrink-0 text-xs font-normal text-zinc-500">{meta}</span>}
      </button>
      {open && (
        <div id={id} className="reveal border-t border-white/[0.055] px-4 py-3.5">
          {children}
        </div>
      )}
    </div>
  )
}

/** Expander for a truncated grid section. */
export function ShowMoreButton({
  hidden,
  expanded,
  onToggle,
}: {
  hidden: number
  expanded: boolean
  onToggle: () => void
}) {
  return (
    <button
      onClick={onToggle}
      aria-expanded={expanded}
      className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-900 py-2.5 text-[13px] font-medium text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
    >
      {expanded ? 'Show fewer' : `Show ${hidden} more`}
      <ChevronDown size={13} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
    </button>
  )
}

/* ── States ──────────────────────────────────────────────────────────────── */

export function EmptyState({ children, compact = false }: { children: ReactNode; compact?: boolean }) {
  return (
    <p
      className={`rounded-xl bg-zinc-900 text-center leading-relaxed text-zinc-500 ${
        compact ? 'px-4 py-6 text-[13px]' : 'px-6 py-14 text-sm'
      }`}
    >
      {children}
    </p>
  )
}

export function LoadingState({ children }: { children: ReactNode }) {
  // A screen tall, so the footer starts below the fold and doesn't visibly jump
  // when the real page replaces this.
  return <div className="min-h-dvh py-24 text-center text-sm text-zinc-500">{children}</div>
}

/**
 * Load failures and warnings: same shape on every page. `onRetry` adds a "Try
 * again" button.
 */
export function SyncError({
  message,
  tone = 'danger',
  onRetry,
}: {
  message: string
  tone?: Tone
  onRetry?: () => void
}) {
  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 rounded-lg px-4 py-3 text-sm ${
        tone === 'danger' ? 'bg-red-500/12 text-red-300' : 'bg-amber-500/12 text-amber-300'
      }`}
    >
      <Warning size={15} className="mt-[3px] shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="shrink-0 font-semibold underline underline-offset-2 transition hover:text-zinc-100 touch:-my-2 touch:py-2"
        >
          Try again
        </button>
      )}
    </div>
  )
}

/**
 * Stands in for a whole page whose saved data did not load. Showing the page
 * anyway would present an empty collection as if it were the real one. Give it
 * everything the page loads, so one tap retries whatever failed.
 */
export function LoadFailed({
  title,
  sources,
}: {
  title: string
  sources: { loadError: string | null; retryLoad: () => void }[]
}) {
  const failed = sources.filter((s) => s.loadError)
  return (
    <PageStack>
      <PageHeader title={title} />
      <SyncError
        message={`${failed[0]?.loadError}. Nothing you saved has changed. Editing is off until it loads.`}
        onRetry={() => failed.forEach((s) => s.retryLoad())}
      />
    </PageStack>
  )
}

/**
 * The provenance line every page ends on: which data version, from which
 * source, fetched when. The quietest text on the page, but never removed:
 * "never guess a number" is worth little if the reader cannot see where the
 * numbers came from.
 */
export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="border-t border-white/[0.055] pt-6 text-center text-xs leading-relaxed text-zinc-500">
      {children}
    </p>
  )
}

/* ── Page scaffold ───────────────────────────────────────────────────────── */

/** The vertical rhythm of a page: the same on every tab, so moving between them
 *  does not feel like changing apps. */
export function PageStack({ children }: { children: ReactNode }) {
  return <div className="space-y-8 sm:space-y-11">{children}</div>
}
