import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import TourOverlay from '../components/TourOverlay'
import { TOURS, type TourId } from '../data/tours'

interface TourControls {
  startTour: (id: TourId) => void
  /** Starts a tour only if this browser has never shown it. */
  offerTour: (id: TourId) => void
}

const TourContext = createContext<TourControls>({ startTour: () => {}, offerTour: () => {} })

const seenKey = (id: TourId) => `tour-seen:${id}`

/** Null when storage is blocked: then we can't tell, so don't nag every visit. */
function seen(id: TourId): boolean | null {
  try {
    return localStorage.getItem(seenKey(id)) !== null
  } catch {
    return null
  }
}

export function TourProvider({ children }: { children: ReactNode }) {
  const [running, setRunning] = useState<TourId | null>(null)

  const startTour = useCallback((id: TourId) => {
    try {
      localStorage.setItem(seenKey(id), '1')
    } catch {
      /* storage is blocked; the tour still runs when asked for */
    }
    setRunning(id)
  }, [])
  const offerTour = useCallback(
    (id: TourId) => {
      if (seen(id) === false) startTour(id)
    },
    [startTour],
  )
  const end = useCallback(() => setRunning(null), [])
  const controls = useMemo(() => ({ startTour, offerTour }), [startTour, offerTour])

  return (
    <TourContext.Provider value={controls}>
      {children}
      {running && <TourOverlay key={running} steps={TOURS[running]} onEnd={end} />}
    </TourContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTour() {
  return useContext(TourContext)
}
