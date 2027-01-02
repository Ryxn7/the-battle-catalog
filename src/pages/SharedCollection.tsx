import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import CollectionView from '../components/CollectionView'
import { Paw } from '../components/icons'
import { EmptyState, LoadingState, PageHeader, PageStack, SyncError } from '../components/ui'
import { loadShared, type SharedCollection as Shared } from '../lib/sharing'

/** One player's collection as anyone with their link sees it. Read-only, no account needed. */
export default function SharedCollection() {
  const { code = '' } = useParams()
  const [state, setState] = useState<{ shared?: Shared | null; failed?: boolean }>({})

  const load = useCallback(() => {
    let current = true
    setState({})
    loadShared(code).then(
      (shared) => current && setState({ shared }),
      () => current && setState({ failed: true }),
    )
    return () => {
      current = false
    }
  }, [code])
  useEffect(load, [load])

  const { shared, failed } = state
  const title = shared?.name.trim() ? `${shared.name.trim()}’s collection` : 'A Battle Cats collection'
  useEffect(() => {
    if (!shared) return
    const before = document.title
    document.title = `${title} · The Battle Catalog`
    return () => {
      document.title = before
    }
  }, [shared, title])

  return (
    <div className="pad-safe-x flex min-h-screen flex-col">
      <header className="pad-safe-top border-b border-white/[0.055]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5 text-[15px] font-semibold text-zinc-100">
            <span
              aria-hidden
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent text-zinc-950"
            >
              <Paw size={14} />
            </span>
            <span className="truncate font-display">The Battle Catalog</span>
          </Link>
          <Link
            to="/collection"
            className="shrink-0 rounded-lg bg-zinc-100 px-3 py-1.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-white touch:-my-1 touch:py-2.5"
          >
            Track your own
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-9 sm:px-6 sm:py-14">
        {failed ? (
          <SyncError message="This collection didn’t load. Check your connection." onRetry={load} />
        ) : shared === undefined ? (
          <LoadingState>Loading&hellip;</LoadingState>
        ) : shared === null ? (
          <EmptyState>
            There&rsquo;s no collection at this link. The player may have turned sharing off, or part of
            the link is missing.
          </EmptyState>
        ) : (
          <PageStack>
            <PageHeader title={title} lead="Shared from The Battle Catalog, a free tracker for The Battle Cats." />
            <CollectionView shared={shared} />
          </PageStack>
        )}
      </main>

      <footer className="pad-safe-bottom border-t border-white/[0.055] px-4 py-7 text-center text-xs text-zinc-500 sm:px-6">
        Unofficial fan project. Not affiliated with or endorsed by PONOS Corporation.
      </footer>
    </div>
  )
}
