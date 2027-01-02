import { useEffect, useState, type ComponentType } from 'react'
import PageLoadFailed from '../components/PageLoadFailed'
import { loadStagePanel } from '../components/StageDetails'
import { LoadingState } from '../components/ui'
import { reportError } from './errorReports'
import { SHARED_PATH } from './sharing'

/**
 * Every tab is its own download, so opening the site costs one page rather than
 * all of them plus every data file. The page you asked for loads first; the rest
 * follow quietly once the browser is idle (see `prefetchPages`), which keeps
 * tab switches quick and the installed app usable offline.
 */
type PageModule = { default: ComponentType }

const loaders: Record<string, () => Promise<PageModule>> = {
  '/': () => import('../pages/Dashboard'),
  '/collection': () => import('../pages/Collection'),
  '/talents': () => import('../pages/Talents'),
  '/optimizer': () => import('../pages/Optimizer'),
  '/materials': () => import('../pages/Materials'),
  '/combos': () => import('../pages/Combos'),
  '/stages': () => import('../pages/Stages'),
  '/seed': () => import('../pages/SeedTracker'),
  '/plan': () => import('../pages/RollPlan'),
  '/tiers': () => import('../pages/TierList'),
  '/friends': () => import('../pages/Friends'),
}

export const PAGE_PATHS = Object.keys(loaders)

/** Not a tab, so it is left out of the routes and the prefetching below. */
const loadSharedPage = (): Promise<PageModule> => import('../pages/SharedCollection')

/** Pages whose code has arrived, so they can render with no loading state. */
const ready = new Map<string, ComponentType>()

async function load(path: string): Promise<ComponentType> {
  const page = (await (path === SHARED_PATH ? loadSharedPage : loaders[path])()).default
  ready.set(path, page)
  return page
}

const RELOADED_AT = 'page-reloaded-at'

/**
 * A tab left open across a deploy asks for a file that no longer exists. One
 * reload picks up the new build; if that didn't help (offline, say), show a
 * message instead of reloading forever.
 */
function recover(error: unknown): ComponentType | null {
  const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0)
  if (!navigator.onLine) return PageLoadFailed
  if (Date.now() - last < 60_000) {
    void reportError('page', error)
    return PageLoadFailed
  }
  sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  window.location.reload()
  return null // hold the loading state until the reload lands
}

/**
 * Renders one tab, waiting for its code if need be. Not React.lazy + Suspense on
 * purpose: once React shows a Suspense fallback it holds the real content back
 * for 300 ms, even when the code arrives in 5. The page's own data requests
 * start only after that, so every load paid for it (measured, see the PR).
 */
export function PageSlot({ path }: { path: string }) {
  // Wrapped in an object: a bare component would be called as a state updater.
  const [slot, setSlot] = useState<{ Page: ComponentType | null }>(() => ({
    Page: ready.get(path) ?? null,
  }))
  useEffect(() => {
    if (slot.Page) return
    let cancelled = false
    load(path)
      .catch(recover)
      .then((Page) => {
        if (!cancelled) setSlot({ Page })
      })
    return () => {
      cancelled = true
    }
  }, [path, slot.Page])

  return slot.Page ? <slot.Page /> : <LoadingState>Loading&hellip;</LoadingState>
}

/** Starts downloading one page's code. Safe to call for an unknown path. */
export function preloadPage(path: string): void {
  if (path.startsWith('/c/')) path = SHARED_PATH
  if (path in loaders || path === SHARED_PATH) load(path).catch(() => {})
}

/** Fetches the remaining pages one at a time while the browser is idle. */
export function prefetchPages(): () => void {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (connection?.saveData) return () => {}
  let stopped = false
  // Safari has no requestIdleCallback.
  const idle = () =>
    new Promise<void>((done) => {
      if ('requestIdleCallback' in window) requestIdleCallback(() => done(), { timeout: 5000 })
      else setTimeout(done, 300)
    })
  void (async () => {
    // Give the first page's own data and icons a head start.
    await new Promise((done) => setTimeout(done, 2000))
    for (const path of PAGE_PATHS) {
      await idle()
      if (stopped) return
      await load(path).catch(() => {})
    }
    await idle()
    if (!stopped) await loadStagePanel().catch(() => {})
  })()
  return () => {
    stopped = true
  }
}
