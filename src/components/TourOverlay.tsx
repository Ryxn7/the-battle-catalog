import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { TourStep } from '../data/tours'
import { Close } from './icons'

interface Box {
  top: number
  left: number
  width: number
  height: number
}

const GAP = 12
/** Breathing room between the lit element and the edge of the light. */
const PAD = 6
/** How long a step waits for its page before saying there is nothing to show. */
const MISSING_AFTER = 4000

/**
 * The lit area for an element. A long section is lit only from its top, so
 * there is always room left on a phone for the card that explains it.
 */
function litBox(el: Element): Box {
  const r = el.getBoundingClientRect()
  const left = Math.max(4, r.left - PAD)
  const right = Math.min(document.documentElement.clientWidth - 4, r.right + PAD)
  return {
    top: r.top - PAD,
    left,
    width: right - left,
    height: Math.min(r.height + PAD * 2, window.innerHeight * 0.45),
  }
}

/** Under the light if it fits, else above it, else along the bottom. */
function placeCard(lit: Box | null, card: HTMLElement): { top: number; left: number } {
  const { offsetWidth: w, offsetHeight: h } = card
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  const docked = vh - h - GAP
  if (!lit) return { top: Math.max(GAP, (vh - h) / 2), left: (vw - w) / 2 }
  const below = lit.top + lit.height + GAP
  const above = lit.top - h - GAP
  return {
    top: below >= GAP && below <= docked ? below : above >= GAP && above <= docked ? above : docked,
    left: Math.max(GAP, Math.min(vw - w - GAP, lit.left + lit.width / 2 - w / 2)),
  }
}

/** Runs one tour over the live page, switching tabs as its steps need. */
export default function TourOverlay({ steps, onEnd }: { steps: TourStep[]; onEnd: () => void }) {
  const [index, setIndex] = useState(0)
  const [lit, setLit] = useState<Box | null>(null)
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null)
  const [missing, setMissing] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const arrivedAt = useRef(-1)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const titleId = useId()
  const bodyId = useId()
  const step = steps[index]
  const last = index === steps.length - 1

  // Go to the step's tab. Leaving it again (the browser's Back) ends the tour.
  useEffect(() => {
    if (pathname === step.path) arrivedAt.current = index
    else if (arrivedAt.current === index) onEnd()
    else navigate(step.path, { replace: index > 0 })
  }, [index, pathname, step.path, navigate, onEnd])

  // Follow the element every frame: pages arrive late, icons load and push
  // things around, and the reader can still scroll.
  useLayoutEffect(() => {
    setMissing(false)
    const startedAt = performance.now()
    let found: Element | null = null
    let shown = ''
    let frame = 0
    const follow = () => {
      const el = step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null
      if (el && el !== found) {
        const header = document.querySelector('[data-site-header]')
        if (!header?.contains(el)) {
          const offset = (header?.getBoundingClientRect().height ?? 0) + GAP + PAD
          window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - offset)
        }
      }
      found = el
      if (!el && performance.now() - startedAt > MISSING_AFTER) setMissing(true)
      if (card.current) {
        const box = el && litBox(el)
        const place = placeCard(box, card.current)
        const now = JSON.stringify([box, place])
        if (now !== shown) {
          shown = now
          setLit(box)
          setSpot(place)
        }
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [step])

  // Keyboard users land on Next, and go back to where they were afterwards.
  useEffect(() => {
    const before = document.activeElement
    next.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onEnd()
    if (e.key !== 'Tab') return
    const buttons = [...card.current!.querySelectorAll('button')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus()
  }

  return (
    // Covers the page, so a stray tap can't change anything mid-tour.
    <div
      className={`fixed inset-0 z-50 ${lit ? '' : 'bg-black/60'}`}
      onKeyDown={onKeyDown}
      // A tap on the dimmed page would drop focus, and Escape with it.
      onMouseDown={(e) => e.preventDefault()}
    >
      {lit && (
        <div
          aria-hidden
          data-tour-light
          className="pointer-events-none fixed rounded-xl ring-2 ring-accent/70"
          // Tailwind's ring is a box-shadow too, so the dimming is an outline.
          style={{ ...lit, outline: '200vmax solid rgb(0 0 0 / 0.6)' }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="raised fixed w-[calc(100vw-24px)] max-w-sm rounded-xl bg-zinc-800 p-4 ring-1 ring-white/10"
        // Invisible rather than hidden until placed: a hidden button can't take focus.
        style={spot ?? { opacity: 0 }}
      >
        <div className="flex items-start justify-between gap-3">
          <div key={index} className="reveal min-w-0" aria-live="polite">
            <h2 id={titleId} className="text-[17px] font-semibold text-zinc-100">
              {step.title}
            </h2>
            <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-zinc-300">
              {missing && step.ifMissing ? step.ifMissing : step.body}
            </p>
          </div>
          <button
            onClick={onEnd}
            aria-label="Skip the tour"
            className="-mr-1 -mt-1 shrink-0 rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 touch:p-2.5"
          >
            <Close size={16} />
          </button>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-[13px] tabular-nums text-zinc-400">
            {steps.length > 1 && `${index + 1} of ${steps.length}`}
          </span>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button
                onClick={() => {
                  setIndex(index - 1)
                  // This button may be about to disappear.
                  next.current?.focus({ preventScroll: true })
                }}
                className="rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-zinc-100 touch:py-2.5"
              >
                Back
              </button>
            )}
            <button
              ref={next}
              onClick={() => (last ? onEnd() : setIndex(index + 1))}
              className="rounded-lg bg-zinc-100 px-4 py-2 text-[13px] font-semibold text-zinc-900 transition hover:bg-white touch:py-2.5"
            >
              {!last ? 'Next' : steps.length > 1 ? 'Let’s go' : 'Got it'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
