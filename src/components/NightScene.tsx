import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'

/**
 * The night scene and its cat (owner's call, 2026-12-12). Loaded on demand by
 * NightSides.tsx, which only asks for it on a screen wide enough to show it.
 *
 * The content column is max-w-6xl (1152px), so a wide screen has empty space
 * either side of it. This fills that space with an original cartoon night
 * scene (moon, stars, clouds, hills) and a cat that lives in it: click it and
 * it jumps (click again mid-air for a flip), drag it and throw it, leave it
 * alone for a while and it falls asleep.
 *
 * Purely decorative: aria-hidden, never focusable, and not drawn at all on a
 * screen without real gutters (phones, tablets, small laptops). The scene sits
 * behind every surface (-z-10); the cat sits above the page (z-30) but under
 * the sticky header (z-40) and both sheets (z-50), and walks back to a gutter
 * whenever it lands on top of the content. Reduced motion: nothing moves on
 * its own, and a click or a drop answers without the jump, fall or sparkles.
 *
 * The scene is original art in the spirit of the game; the cat is the game's
 * Basic Cat, redrawn as vector art (see CatArt). Every colour is a theme token.
 */

const CONTENT = 1152 // main is max-w-6xl

const GRAVITY = 2400 // px/s²
const JUMP = 760 // px/s, a click
const HOP = 420 // px/s, an idle hop
const WALK = 64 // px/s, pottering about
const HURRY = 150 // px/s, getting off the content
const SLEEP_AFTER = 45_000 // ms without being touched
const WORDS = ['Nya!', 'Mew!', 'Mrrp?', 'Purr', 'Hi!', 'Meow!']

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Viewport, gutter and the cat's size and floor, read fresh each time. */
function geometry() {
  const vw = document.documentElement.clientWidth
  const vh = document.documentElement.clientHeight
  const gutter = Math.max(0, (vw - CONTENT) / 2)
  const size = Math.round(clamp(gutter - 22, 40, 64))
  // The hills are a 400x140 drawing that scales up only once a gutter is wider
  // than 400px; its grass line sits 44 units above the bottom. The cat's box
  // bottom sits 4px below that so its feet sink into the grass.
  const ground = 44 * Math.max(1, gutter / 400) - 4
  return { vw, vh, gutter, size, floor: vh - ground - size }
}
type Geo = ReturnType<typeof geometry>

/** Where the cat may stand in whichever gutter is nearer to x. */
function gutterRange(g: Geo, x: number): [number, number] {
  const pad = 6
  const leftSide = x + g.size / 2 < g.vw / 2
  const lo = leftSide ? pad : g.vw - g.gutter + pad
  const hi = leftSide ? g.gutter - g.size - pad : g.vw - g.size - pad
  if (hi >= lo) return [lo, hi]
  const mid = leftSide ? (g.gutter - g.size) / 2 : g.vw - (g.gutter + g.size) / 2
  return [mid, mid]
}

export default function NightScene({ calm }: { calm: boolean }) {
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 select-none">
        <Side side="left" />
        <Side side="right" />
      </div>
      <NightCat calm={calm} />
    </>
  )
}

/* ── The scene ──────────────────────────────────────────────────────────── */

// [left %, top %, size px, twinkle delay s]; 7px and up draw as a sparkle.
type Star = [number, number, number, number]
const STARS: Record<'left' | 'right', Star[]> = {
  left: [
    [12, 15, 10, 0],
    [80, 12, 7, 1.2],
    [28, 36, 6, 2.1],
    [86, 39, 9, 0.6],
    [14, 51, 7, 1.7],
    [62, 47, 5, 2.8],
    [40, 62, 8, 0.9],
    [86, 64, 6, 2.4],
    [8, 72, 5, 1.4],
  ],
  right: [
    [20, 14, 8, 0.3],
    [72, 21, 6, 1.9],
    [44, 30, 10, 1.1],
    [12, 42, 6, 2.6],
    [80, 45, 8, 0.2],
    [54, 56, 6, 1.5],
    [24, 66, 9, 2.2],
    [76, 71, 5, 0.8],
  ],
}

function Side({ side }: { side: 'left' | 'right' }) {
  return (
    <div
      className={`absolute inset-y-0 overflow-hidden ${side === 'left' ? 'left-0' : 'right-0'}`}
      style={{ width: 'calc((100% - 72rem) / 2)' }}
    >
      {STARS[side].map(([x, y, s, d], i) => {
        const at: CSSProperties = { left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }
        return s >= 7 ? (
          <Sparkle
            key={i}
            className="night-twinkle night-motion absolute fill-zinc-200"
            style={{ ...at, width: s, height: s }}
          />
        ) : (
          <span
            key={i}
            className="night-twinkle night-motion absolute rounded-full bg-zinc-300"
            style={{ ...at, width: s - 2, height: s - 2 }}
          />
        )
      })}
      {side === 'left' ? (
        <>
          <Moon />
          <Cloud style={{ top: '25%', left: '-6%', width: 'min(62%, 128px)', animationDelay: '-4s' }} />
          <Cloud
            dim
            style={{
              top: '57%',
              left: '40%',
              width: 'min(48%, 96px)',
              animationDuration: '23s',
              animationDelay: '-11s',
            }}
          />
          <LeftHills />
        </>
      ) : (
        <>
          <span
            className="night-shoot night-motion absolute h-[2px] w-16 rounded-full opacity-0"
            style={{
              top: '12%',
              left: '64%',
              background: 'linear-gradient(90deg, var(--color-zinc-100), transparent)',
              animationDelay: '4s',
            }}
          />
          <Cloud style={{ top: '18%', left: '30%', width: 'min(60%, 124px)', animationDuration: '20s' }} />
          <Cloud
            dim
            style={{
              top: '48%',
              left: '-4%',
              width: 'min(50%, 100px)',
              animationDuration: '16s',
              animationDelay: '-8s',
            }}
          />
          <RightHills />
        </>
      )}
    </div>
  )
}

function Sparkle({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="-10 -10 20 20" className={className} style={style}>
      <path d="M0 -10 Q1.6 -1.6 10 0 Q1.6 1.6 0 10 Q-1.6 1.6 -10 0 Q-1.6 -1.6 0 -10 Z" />
    </svg>
  )
}

/** A sleepy full moon with a soft halo, just under the header. */
function Moon() {
  return (
    <div className="absolute left-1/2 top-[128px] aspect-square -translate-x-1/2" style={{ width: 'min(62%, 104px)' }}>
      <div
        className="absolute -inset-[45%] rounded-full"
        style={{
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--color-zinc-200) 13%, transparent) 0%, transparent 62%)',
        }}
      />
      <svg viewBox="0 0 100 100" className="relative h-full w-full" strokeLinecap="round">
        <defs>
          <clipPath id="night-moon">
            <circle cx="50" cy="50" r="44" />
          </clipPath>
        </defs>
        <circle cx="50" cy="50" r="44" className="fill-zinc-300" />
        <circle cx="44" cy="44" r="42" className="fill-zinc-200" clipPath="url(#night-moon)" />
        <circle cx="67" cy="32" r="7" className="fill-zinc-300" />
        <circle cx="29" cy="67" r="5" className="fill-zinc-300" />
        <circle cx="71" cy="65" r="4" className="fill-zinc-300" />
        <path d="M32 47 Q37.5 51.5 43 47" className="fill-none stroke-zinc-500" strokeWidth={3} />
        <path d="M55 47 Q60.5 51.5 66 47" className="fill-none stroke-zinc-500" strokeWidth={3} />
        <path d="M45 58 Q49 61.5 53 58" className="fill-none stroke-zinc-500" strokeWidth={3} />
        <circle cx="50" cy="50" r="44" className="fill-none stroke-zinc-500" strokeWidth={3} />
      </svg>
    </div>
  )
}

function Cloud({ style, dim }: { style: CSSProperties; dim?: boolean }) {
  return (
    <div className="night-drift night-motion absolute" style={style}>
      <svg viewBox="0 0 120 50" className={`h-auto w-full ${dim ? 'opacity-70' : ''}`} strokeLinejoin="round">
        <path
          d="M16 45 C5 45 3 31 15 29 C15 17 31 12 39 21 C45 7 69 7 73 21 C81 13 99 17 97 31 C111 29 117 45 103 45 Z"
          className="fill-zinc-800 stroke-zinc-700"
          strokeWidth={3}
        />
        <path
          d="M30 26 C33 21 38 20 41 23"
          className="fill-none stroke-zinc-600"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

/** Three small grass blades rooted at (x, y). */
const tuft = (x: number, y: number) => `M${x} ${y} l2.5 -7 l2 5.5 l2.5 -8.5 l2 8.5 l2.5 -5.5 l2 7`

/**
 * Hills are drawn on a 400x140 board and cropped, never stretched
 * (`slice`), anchored to the content edge so the detail nearest the page is
 * what a narrow gutter keeps. The grass line sits at y≈96 on both sides,
 * which is where geometry() stands the cat.
 */
function LeftHills() {
  return (
    <svg
      viewBox="0 0 400 140"
      preserveAspectRatio="xMaxYMax slice"
      className="absolute inset-x-0 bottom-0 h-[140px] w-full"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d="M0 140 V62 C50 40 100 42 150 60 C190 74 230 48 280 42 C330 36 370 50 400 56 V140 Z"
        className="fill-zinc-900 stroke-zinc-700"
        strokeWidth={3}
      />
      <path d="M330 46 V36" className="stroke-zinc-700" strokeWidth={4} />
      <path
        d="M330 6 L341 21 H336 L345 34 H315 L324 21 H319 Z"
        className="fill-zinc-800 stroke-zinc-700"
        strokeWidth={3}
      />
      <path
        d="M0 140 V95 C80 99 150 93 220 96 C290 99 350 94 400 96 V140 Z"
        className="fill-zinc-800 stroke-zinc-600"
        strokeWidth={3}
      />
      <path d="M100 113 C102 103 122 100 130 113 Z" className="fill-zinc-700 stroke-zinc-600" strokeWidth={2.5} />
      <path d="M262 97 V88 M282 97 V90" className="stroke-zinc-600" strokeWidth={2} />
      <circle cx="262" cy="86" r="3" className="fill-zinc-300" />
      <circle cx="282" cy="88" r="2.5" className="fill-zinc-400" />
      <path
        d={[tuft(30, 97), tuft(180, 95), tuft(318, 97), tuft(368, 95)].join(' ')}
        className="fill-none stroke-zinc-600"
        strokeWidth={2}
      />
    </svg>
  )
}

function RightHills() {
  return (
    <svg
      viewBox="0 0 400 140"
      preserveAspectRatio="xMinYMax slice"
      className="absolute inset-x-0 bottom-0 h-[140px] w-full"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <radialGradient id="night-lamp">
          <stop offset="0" style={{ stopColor: 'var(--color-zinc-100)', stopOpacity: 0.22 }} />
          <stop offset="1" style={{ stopColor: 'var(--color-zinc-100)', stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <path
        d="M0 140 V52 C40 44 80 50 120 62 C170 76 210 40 270 36 C330 32 370 56 400 62 V140 Z"
        className="fill-zinc-900 stroke-zinc-700"
        strokeWidth={3}
      />
      <path
        d="M0 140 V96 C70 92 140 98 210 96 C280 94 340 98 400 95 V140 Z"
        className="fill-zinc-800 stroke-zinc-600"
        strokeWidth={3}
      />
      {/* A street lamp by the page edge, with its pool of light. */}
      <circle cx="66" cy="44" r="36" fill="url(#night-lamp)" />
      <path d="M66 97 V46 M59 97 H73" className="stroke-zinc-600" strokeWidth={4} />
      <path d="M56 46 H76 L71 35 H61 Z" className="fill-zinc-700 stroke-zinc-600" strokeWidth={2.5} />
      <circle cx="66" cy="43" r="3.2" className="fill-zinc-100" />
      <path
        d="M150 97 V78 M180 96 V77 M210 96 V77 M240 96 V78 M144 84 H246 M144 91 H246"
        className="stroke-zinc-700"
        strokeWidth={3}
      />
      <path
        d={[tuft(20, 96), tuft(112, 97), tuft(290, 96), tuft(352, 97)].join(' ')}
        className="fill-none stroke-zinc-600"
        strokeWidth={2}
      />
    </svg>
  )
}

/* ── The cat ────────────────────────────────────────────────────────────── */

type Face = 'idle' | 'happy' | 'held' | 'dizzy' | 'sleep' | 'surprised'
type Mode = 'rest' | 'air' | 'walk' | 'drag'
type Sample = { x: number; y: number; t: number }
type Grab = { id: number; sx: number; sy: number; dx: number; dy: number; moved: boolean; samples: Sample[] }

// Where the click sparkles fly, px from the cat's middle.
const BURST: [number, number][] = [
  [-36, -4],
  [-25, -28],
  [0, -40],
  [25, -28],
  [36, -4],
]

function NightCat({ calm }: { calm: boolean }) {
  const posRef = useRef<HTMLDivElement>(null)
  const tiltRef = useRef<HTMLDivElement>(null)
  const spinRef = useRef<HTMLDivElement>(null)
  const squashRef = useRef<HTMLDivElement>(null)
  const shadowRef = useRef<HTMLDivElement>(null)
  const eyesRef = useRef<SVGGElement>(null)

  const [size, setSize] = useState(() => geometry().size)
  const [face, setFace] = useState<Face>('idle')
  const [facing, setFacing] = useState<1 | -1>(1)
  const [walking, setWalking] = useState(false)
  const [held, setHeld] = useState(false)
  const [bubble, setBubble] = useState<{ id: number; text: string } | null>(null)
  const [bursts, setBursts] = useState<number[]>([])

  const calmRef = useRef(calm)
  useEffect(() => {
    calmRef.current = calm
  }, [calm])
  const facingRef = useRef<1 | -1>(1)

  // Physics lives in a ref and is painted straight onto the DOM each frame, so
  // a falling cat never re-renders React; state is only for the face and pose.
  const sim = useRef({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tilt: 0,
    aim: 0,
    peak: 0,
    size: 0,
    walkTo: 0,
    pace: WALK,
    mode: 'rest' as Mode,
    raf: 0,
    last: 0,
    seq: 0,
    lastPoke: 0,
    asleep: false,
    entering: false,
    dazed: false,
    grab: null as Grab | null,
    timers: {} as Record<string, number>,
  })

  const later = (key: string, ms: number, fn: () => void) => {
    const m = sim.current
    window.clearTimeout(m.timers[key])
    m.timers[key] = window.setTimeout(fn, ms)
  }

  const paint = () => {
    const m = sim.current
    if (posRef.current) posRef.current.style.transform = `translate3d(${m.x}px, ${m.y}px, 0)`
    if (tiltRef.current) tiltRef.current.style.transform = `rotate(${m.tilt}deg)`
    const sh = shadowRef.current
    if (sh) {
      // Its shadow stays on the ground under it and fades as it rises.
      const g = geometry()
      const k = clamp(1 - (g.floor - m.y) / 320, 0.3, 1)
      sh.style.transform = `translate3d(${m.x + m.size * 0.125}px, ${g.floor + m.size * 0.99}px, 0) scale(${k})`
      sh.style.opacity = String(k)
    }
  }

  const turn = (f: 1 | -1) => {
    facingRef.current = f
    setFacing(f)
  }

  const run = () => {
    const m = sim.current
    if (m.raf) return
    m.last = performance.now()
    m.raf = requestAnimationFrame(step)
  }

  const step = (t: number) => {
    const m = sim.current
    const dt = Math.min(0.032, Math.max(0, (t - m.last) / 1000))
    m.last = t
    const g = geometry()
    if (m.mode === 'air') {
      m.vy += GRAVITY * dt
      m.x += m.vx * dt
      m.y += m.vy * dt
      if (m.x < 0) {
        m.x = 0
        m.vx = Math.abs(m.vx) * 0.5
      } else if (m.x > g.vw - m.size) {
        m.x = g.vw - m.size
        m.vx = -Math.abs(m.vx) * 0.5
      }
      m.tilt += (clamp(m.vx * 0.015, -18, 18) - m.tilt) * Math.min(1, dt * 8)
      if (m.y >= g.floor) {
        m.y = g.floor
        m.peak = Math.max(m.peak, m.vy)
        // Dazed from the first hard impact, so the face changes on the hit
        // rather than after the last little bounce.
        if (m.vy > 1500 && !m.entering && !m.dazed) {
          m.dazed = true
          window.clearTimeout(m.timers.face)
          setFace('dizzy')
        }
        if (m.vy > 600) {
          squash(m.vy)
          m.vy = -m.vy * 0.35
          m.vx *= 0.6
        } else {
          land()
        }
      }
    } else if (m.mode === 'walk') {
      const d = m.walkTo - m.x
      const stride = m.pace * dt
      m.y = g.floor
      m.tilt *= 0.85
      if (Math.abs(d) <= stride) {
        m.x = m.walkTo
        m.mode = 'rest'
        setWalking(false)
        settle()
      } else {
        m.x += Math.sign(d) * stride
      }
    } else if (m.mode === 'drag') {
      m.aim *= 0.88
      m.tilt += (m.aim - m.tilt) * Math.min(1, dt * 14)
    }
    paint()
    m.raf = m.mode === 'rest' ? 0 : requestAnimationFrame(step)
  }

  const squash = (impact: number) => {
    if (calmRef.current || !squashRef.current) return
    const k = clamp(impact / 2600, 0.06, 0.28)
    squashRef.current.animate(
      [{ transform: 'scale(1, 1)' }, { transform: `scale(${1 + k}, ${1 - k})` }, { transform: 'scale(1, 1)' }],
      { duration: 240, easing: 'ease-out' },
    )
  }

  const stretch = () => {
    if (calmRef.current || !squashRef.current) return
    squashRef.current.animate(
      [{ transform: 'scale(1.12, 0.88)' }, { transform: 'scale(0.9, 1.12)' }, { transform: 'scale(1, 1)' }],
      { duration: 360, easing: 'ease-out' },
    )
  }

  const flip = () => {
    if (calmRef.current || !spinRef.current) return
    spinRef.current.animate([{ transform: 'rotate(0turn)' }, { transform: `rotate(${facingRef.current}turn)` }], {
      duration: 560,
      easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)',
    })
  }

  const say = (text: string) => {
    const id = ++sim.current.seq
    setBubble({ id, text })
    later('bubble', 1200, () => setBubble((b) => (b && b.id === id ? null : b)))
  }

  const sparkle = () => {
    if (calmRef.current) return
    const id = ++sim.current.seq
    setBursts((b) => [...b, id])
    window.setTimeout(() => setBursts((b) => b.filter((x) => x !== id)), 700)
  }

  const brighten = (f: Face, ms: number) => {
    setFace(f)
    later('face', ms, () => setFace('idle'))
  }

  const launch = (vx: number, vy: number) => {
    const m = sim.current
    m.vx = vx
    m.vy = vy
    m.peak = 0
    m.dazed = false
    m.mode = 'air'
    setWalking(false)
    stretch()
    run()
  }

  /** Idle a while, then wander, hop or look around; nap if left alone. */
  const settle = () => later('wander', 2500 + Math.random() * 5000, wander)

  const wander = () => {
    const m = sim.current
    if (calmRef.current || m.mode !== 'rest' || m.asleep) return
    if (performance.now() - m.lastPoke > SLEEP_AFTER) {
      m.asleep = true
      setFace('sleep')
      return
    }
    const [lo, hi] = gutterRange(geometry(), m.x)
    const r = Math.random()
    if (r < 0.5 && hi - lo > 12) walkTo(lo + Math.random() * (hi - lo))
    else if (r < 0.75) launch(0, -HOP)
    else {
      turn(facingRef.current === 1 ? -1 : 1)
      settle()
    }
  }

  const walkTo = (x: number, pace = WALK) => {
    const m = sim.current
    m.walkTo = x
    m.pace = pace
    m.mode = 'walk'
    turn(x >= m.x ? 1 : -1)
    setWalking(true)
    run()
  }

  /** Back to the nearer gutter if it came down on top of the content. */
  const goHome = () => {
    const m = sim.current
    if (m.mode !== 'rest') return
    const g = geometry()
    const [lo, hi] = gutterRange(g, m.x)
    if (m.x >= lo - 1 && m.x <= hi + 1) return settle()
    if (calmRef.current) {
      m.x = clamp(m.x, lo, hi)
      m.y = g.floor
      paint()
      return settle()
    }
    walkTo(clamp(m.x, lo, hi), HURRY)
  }

  const land = () => {
    const m = sim.current
    const hard = m.dazed
    m.dazed = false
    m.entering = false
    m.vx = 0
    m.vy = 0
    m.tilt = 0
    m.mode = 'rest'
    squash(m.peak)
    if (hard) {
      later('face', 1600, () => {
        setFace('idle')
        goHome()
      })
      return
    }
    goHome()
  }

  /** A click (a press that never became a drag). */
  const poke = () => {
    const m = sim.current
    m.lastPoke = performance.now()
    window.clearTimeout(m.timers.wander)
    if (m.asleep) {
      m.asleep = false
      brighten('surprised', 900)
      say('!')
      if (calmRef.current) settle()
      else launch(0, -JUMP * 0.9)
      return
    }
    if (m.mode === 'air') {
      // Clicked again mid-air: a boost and a flip. Keep clicking to juggle.
      if (calmRef.current) return
      m.vy = -JUMP * 0.85
      m.peak = 0
      m.dazed = false
      flip()
      sparkle()
      brighten('happy', 900)
      say('Wheee!')
      return
    }
    if (m.mode === 'walk') {
      m.mode = 'rest'
      setWalking(false)
    }
    brighten('happy', 900)
    say(WORDS[Math.floor(Math.random() * WORDS.length)])
    sparkle()
    if (calmRef.current) settle()
    else launch(0, -JUMP)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const m = sim.current
    // Capture keeps the drag alive when the pointer outruns the cat. It throws
    // if the browser already dropped the pointer; then there is nothing to drag.
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      return
    }
    m.grab = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      dx: e.clientX - m.x,
      dy: e.clientY - m.y,
      moved: false,
      samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }],
    }
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const m = sim.current
    const gr = m.grab
    if (!gr || gr.id !== e.pointerId) return
    if (!gr.moved) {
      if (Math.hypot(e.clientX - gr.sx, e.clientY - gr.sy) < 5) return
      gr.moved = true
      m.mode = 'drag'
      m.asleep = false
      m.lastPoke = performance.now()
      window.clearTimeout(m.timers.wander)
      window.clearTimeout(m.timers.face)
      window.clearTimeout(m.timers.bubble)
      setBubble(null)
      setWalking(false)
      setHeld(true)
      setFace('held')
      run()
    }
    const g = geometry()
    const prev = gr.samples[gr.samples.length - 1]
    m.x = clamp(e.clientX - gr.dx, -m.size / 2, g.vw - m.size / 2)
    m.y = clamp(e.clientY - gr.dy, -m.size / 2, g.vh - m.size)
    // Held by the scruff, the body swings behind the motion.
    m.aim = clamp(((e.clientX - prev.x) / Math.max(1, e.timeStamp - prev.t)) * 22, -30, 30)
    gr.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp })
    if (gr.samples.length > 6) gr.samples.shift()
  }

  /** Let go: thrown at the pointer's last ~90ms of velocity. */
  const release = (gr: Grab, now: number) => {
    const m = sim.current
    setHeld(false)
    setFace('idle')
    m.lastPoke = performance.now()
    if (calmRef.current) {
      const g = geometry()
      const [lo, hi] = gutterRange(g, m.x)
      m.x = clamp(m.x, lo, hi)
      m.y = g.floor
      m.tilt = 0
      m.mode = 'rest'
      paint()
      return settle()
    }
    const last = gr.samples[gr.samples.length - 1]
    const first = gr.samples.find((s) => now - s.t <= 90) ?? last
    const span = Math.max(16, last.t - first.t)
    let vx = ((last.x - first.x) / span) * 1000
    let vy = ((last.y - first.y) / span) * 1000
    const speed = Math.hypot(vx, vy)
    if (speed > 2800) {
      vx *= 2800 / speed
      vy *= 2800 / speed
    }
    if (speed > 1400) say('Wheee!')
    launch(vx, vy)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const m = sim.current
    const gr = m.grab
    if (!gr || gr.id !== e.pointerId) return
    m.grab = null
    if (!gr.moved) poke()
    else release(gr, e.timeStamp)
  }

  const onPointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    const m = sim.current
    const gr = m.grab
    if (!gr || gr.id !== e.pointerId) return
    m.grab = null
    if (gr.moved) {
      gr.samples = [gr.samples[gr.samples.length - 1]]
      release(gr, e.timeStamp)
    }
  }

  // Place the cat before the first paint: tucked above the screen, about to
  // drop into the left gutter (or already standing there, under reduced motion).
  useLayoutEffect(() => {
    const m = sim.current
    const g = geometry()
    const [lo, hi] = gutterRange(g, 0)
    m.size = g.size
    m.x = (lo + hi) / 2
    m.lastPoke = performance.now()
    m.mode = 'rest'
    if (calmRef.current) {
      m.y = g.floor
      paint()
      settle()
    } else {
      m.y = -g.size * 1.5
      m.entering = true
      paint()
      later('enter', 700, () => launch(0, 0))
    }

    const onResize = () => {
      const g = geometry()
      m.size = g.size
      setSize(g.size)
      if (m.mode === 'rest' || m.mode === 'walk') {
        const [lo, hi] = gutterRange(g, m.x)
        m.x = clamp(m.x, lo, hi)
        m.walkTo = clamp(m.walkTo, lo, hi)
        m.y = g.floor
        paint()
      }
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(m.raf)
      m.raf = 0
      Object.values(m.timers).forEach((id) => window.clearTimeout(id))
    }
    // Mount-only: everything it calls reads refs, never render-time values.
  }, [])

  // The eyes follow the cursor anywhere on the page (idle face only).
  useEffect(() => {
    let frame = 0
    let px = 0
    let py = 0
    const look = () => {
      frame = 0
      const eyes = eyesRef.current
      if (!eyes) return
      const m = sim.current
      const dx = px - (m.x + m.size * 0.53)
      const dy = py - (m.y + m.size * 0.433)
      const d = Math.hypot(dx, dy) || 1
      const r = Math.min(1.6, d / 60)
      eyes.setAttribute(
        'transform',
        `translate(${((dx / d) * r * facingRef.current).toFixed(2)} ${((dy / d) * r).toFixed(2)})`,
      )
    }
    const onMove = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
      if (!frame) frame = requestAnimationFrame(look)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <>
      {/* Behind the page like the scene, so it never sits on top of a card. */}
      <div
        ref={shadowRef}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 -z-10 rounded-[50%] bg-zinc-950/80"
        style={{ width: size * 0.74, height: Math.max(2, size * 0.035), transform: 'translate3d(-200px, -200px, 0)' }}
      />
      <div
        ref={posRef}
        aria-hidden
        className={`fixed left-0 top-0 z-30 touch-none select-none ${held ? 'cursor-grabbing' : 'cursor-grab'}`}
        style={{ width: size, height: size, transform: 'translate3d(-200px, -200px, 0)' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        {bubble && (
          <span
            key={bubble.id}
            className="night-pop night-motion pointer-events-none absolute bottom-full left-1/2 mb-1.5 whitespace-nowrap rounded-full bg-zinc-100 px-2 py-0.5 font-display text-[12px] font-semibold text-zinc-950 ring-2 ring-zinc-950"
            style={{ transform: 'translateX(-50%)' }}
          >
            {bubble.text}
          </span>
        )}
        {bursts.map((id) => (
          <span key={id} className="pointer-events-none absolute left-1/2 top-1/2">
            {BURST.map(([dx, dy], i) => (
              <Sparkle
                key={i}
                className="night-burst absolute -ml-1 -mt-1 h-2 w-2 fill-zinc-100"
                style={{ '--dx': `${dx}px`, '--dy': `${dy}px` } as CSSProperties}
              />
            ))}
          </span>
        ))}
        {face === 'sleep' && (
          <span className="pointer-events-none absolute -top-1 right-0 font-display text-[13px] font-semibold text-zinc-300">
            {[0, 1, 2].map((i) => (
              <span key={i} className="night-zzz night-motion absolute" style={{ animationDelay: `${i * 0.8}s` }}>
                z
              </span>
            ))}
          </span>
        )}
        {face === 'dizzy' && (
          <span className="pointer-events-none absolute left-1/2 top-[12%]">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="night-orbit night-motion absolute -ml-1 -mt-1"
                style={{ animationDelay: `${-i * 0.3}s` }}
              >
                <Sparkle className="h-2 w-2 fill-zinc-100" />
              </span>
            ))}
          </span>
        )}
        <div ref={tiltRef} className="h-full w-full" style={{ transformOrigin: '50% 30%' }}>
          <div ref={spinRef} className="h-full w-full" style={{ transformOrigin: '50% 60%' }}>
            <div ref={squashRef} className="h-full w-full origin-bottom">
              <div
                className="h-full w-full transition-transform duration-150"
                style={{ transform: `scaleX(${facing})` }}
              >
                <CatArt face={face} walking={walking} held={held} eyesRef={eyesRef} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

/**
 * The game's Basic Cat, redrawn as vector art from its unit picture on the
 * wiki (000_1.png; owner's request, 2026-12-12; not the sprite file). Every
 * point was measured off that picture blown up and mapped onto this 64-unit
 * box (body centre 32,38; 0.58 units per picture pixel), then mirrored, since
 * the game draws it facing left and this faces right (NightCat flips it).
 *
 * One wide white oval for head and body (about 1.2:1); short pointed ears
 * whose bases open into the head; small dot eyes set wide and high; a "v"
 * nose over a "ω" with upturned corners and a deep open V mouth; and at each
 * side a foot split in two, showing only a little below the body's outline,
 * the outer toe slanting in. No tail, no whiskers. Back to front: feet, body,
 * ears, face. The ground shadow is NightCat's, so it stays on the ground.
 */
function CatArt({
  face,
  walking,
  held,
  eyesRef,
}: {
  face: Face
  walking: boolean
  held: boolean
  eyesRef: RefObject<SVGGElement | null>
}) {
  const white = 'fill-zinc-100'
  const step = walking ? 'night-step night-motion' : ''
  // Each foot is a pair of toes, the outer one stopping short as in the
  // picture; the two feet step in turn.
  const feet: [string, string][] = [
    ['M15 50 H20.5 V61 H16.4 Z M21.9 50 H25.3 V62.4 H21.9 Z', ''],
    ['M39 50 H42 V62.4 H39 Z M43.7 50 H49.4 L47.8 61 H43.7 Z', '-0.18s'],
  ]
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full overflow-visible" strokeLinecap="round" strokeLinejoin="round">
      {/* The feet hang a little lower while it is held. */}
      <g transform={held ? 'translate(0 3)' : undefined}>
        {feet.map(([d, delay]) => (
          <path
            key={d}
            d={d}
            className={`${white} stroke-zinc-950 ${step}`}
            style={walking && delay ? { animationDelay: delay } : undefined}
            strokeWidth={1.5}
          />
        ))}
      </g>
      <ellipse cx="32" cy="38" rx="25" ry="21" className={`${white} stroke-zinc-950`} strokeWidth={1.6} />
      {/* Ears open into the head: a white wedge hides the head's outline
          across each base, then only the two sides are drawn. */}
      <path d="M19.8 21.2 L19.8 19.7 L21.6 8.4 L27.4 17.4 L27.4 18.9 Z" className={white} />
      <path d="M39 19.3 L39 17.8 L44.1 9.1 L46.3 20.8 L46.3 22.3 Z" className={white} />
      <path
        d="M19.8 19.7 L21.6 8.4 L27.4 17.4 M39 17.8 L44.1 9.1 L46.3 20.8"
        className="fill-none stroke-zinc-950"
        strokeWidth={1.6}
      />
      <CatFace face={face} eyesRef={eyesRef} />
    </svg>
  )
}

const INK = 'fill-none stroke-zinc-950'
// The mouth, measured off the picture: a "v" nose, the "ω" of the lips with
// upturned corners, and the mouth hanging open under it in a deep rounded V.
const NOSE = 'M32.4 31 L35.7 34.2 L38.9 31'
const LIPS = 'M27.9 33.6 Q28.3 36.4 31.1 36.4 Q33.9 36.4 35.7 34.2 Q37.4 36.4 39.8 36.4 Q42.7 36.3 43 32.8'
const OPEN = 'M32.2 35.8 C32 39.6 34 44.4 35.4 44.4 C36.8 44.4 38.6 39.6 38.3 35.8'
const SMILE = `${NOSE} ${LIPS} ${OPEN}`
const WOBBLE = 'M32.6 37.4 q1.55 -1.4 3.1 0 q1.55 1.4 3.1 0'
const EYES: [number, number][] = [
  [27.9, 27.7],
  [41.6, 27.7],
]

function CatFace({ face, eyesRef }: { face: Face; eyesRef: RefObject<SVGGElement | null> }) {
  // Eye shapes drawn at each eye centre: "^" happy, "> <" squeezed, spiral, closed.
  const at = (f: (x: number, y: number, side: number) => string) =>
    EYES.map(([x, y], i) => f(x, y, i === 0 ? 1 : -1)).join(' ')
  switch (face) {
    case 'idle':
      return (
        <>
          <g ref={eyesRef}>
            <g className="night-blink night-motion">
              {EYES.map(([x, y]) => (
                <ellipse key={x} cx={x} cy={y} rx="1.6" ry="1.75" className="fill-zinc-950" />
              ))}
            </g>
          </g>
          <path d={SMILE} className={INK} strokeWidth={1.5} />
        </>
      )
    case 'happy':
      return (
        <>
          <path
            d={at((x, y) => `M${x - 2.3} ${y + 1.1} L${x} ${y - 1.5} L${x + 2.3} ${y + 1.1}`)}
            className={INK}
            strokeWidth={1.6}
          />
          <path d={SMILE} className={INK} strokeWidth={1.5} />
        </>
      )
    case 'held':
      return (
        <>
          <path
            d={at((x, y, s) => `M${x - 1.9 * s} ${y - 2.1} L${x + 1.9 * s} ${y} L${x - 1.9 * s} ${y + 2.1}`)}
            className={INK}
            strokeWidth={1.6}
          />
          <path d={`${NOSE} ${WOBBLE}`} className={INK} strokeWidth={1.5} />
        </>
      )
    case 'dizzy':
      return (
        <>
          <path
            d={at((x, y) => `M${x + 2.4} ${y} a2.4 2.4 0 1 1 -2.4 -2.4 a1.4 1.4 0 1 1 -1.4 1.4`)}
            className={INK}
            strokeWidth={1.4}
          />
          <path d={`${NOSE} ${WOBBLE}`} className={INK} strokeWidth={1.5} />
        </>
      )
    case 'sleep':
      return (
        <>
          <path
            d={at((x, y) => `M${x - 2.3} ${y} Q${x} ${y + 2.2} ${x + 2.3} ${y}`)}
            className={INK}
            strokeWidth={1.5}
          />
          <path d={`${NOSE} ${LIPS}`} className={INK} strokeWidth={1.5} />
        </>
      )
    case 'surprised':
      return (
        <>
          {EYES.map(([x, y]) => (
            <ellipse key={x} cx={x} cy={y} rx="2.2" ry="2.5" className="fill-zinc-950" />
          ))}
          <path d={NOSE} className={INK} strokeWidth={1.5} />
          <ellipse cx="35.5" cy="38.8" rx="2" ry="2.6" className={INK} strokeWidth={1.5} />
        </>
      )
  }
}
