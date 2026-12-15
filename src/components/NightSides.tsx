import { lazy, Suspense, useSyncExternalStore } from 'react'

/**
 * The night scene in the side gutters of wide screens (NightScene.tsx), loaded
 * only when the screen is wide enough to show it. The scene and its cat are
 * about 20 kB that phones, tablets and small laptops would download and never
 * draw, so this gate stays tiny and the rest arrives as its own chunk.
 */

const NightScene = lazy(() => import('./NightScene'))

// The content column is 1152px (max-w-6xl); below this a gutter is under ~66px.
const WIDE = '(min-width: 1300px)'
const CALM = '(prefers-reduced-motion: reduce)'

function useMedia(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', onChange)
      return () => m.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export default function NightSides() {
  const wide = useMedia(WIDE)
  const calm = useMedia(CALM)
  if (!wide) return null
  return (
    <Suspense fallback={null}>
      <NightScene calm={calm} />
    </Suspense>
  )
}
