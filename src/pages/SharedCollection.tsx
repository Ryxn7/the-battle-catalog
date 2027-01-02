import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Growing from '../components/Growing'
import { Paw } from '../components/icons'
import OwnedSummary, { countOwned } from '../components/OwnedSummary'
import { CatThumb, EmptyState, LoadingState, PageHeader, PageStack, SyncError } from '../components/ui'
import { catById, catIconUrl, FORM_LABEL, RARITY_CSS_VAR, RARITY_LABEL, RARITY_ORDER } from '../data/loader'
import { loadShared, type SharedCollection as Shared } from '../lib/sharing'

/** Best first: this page is for showing off. */
const RARITIES = [...RARITY_ORDER].reverse()

function Cats({ shared }: { shared: Shared }) {
  const { summary, sections } = useMemo(() => {
    // A cat this copy of the site doesn't know yet is left out of both.
    const known = shared.cats.flatMap(([id, form, level, plus]) => {
      const cat = catById.get(id)
      return cat ? [{ cat, form: Math.min(form, cat.forms.length - 1), level, plus }] : []
    })
    const ids = new Set(known.map(({ cat }) => cat.id))
    return {
      summary: countOwned((id) => ids.has(id)),
      sections: RARITIES.map((r) => ({ rarity: r, cats: known.filter(({ cat }) => cat.rarity === r) })).filter(
        (s) => s.cats.length > 0,
      ),
    }
  }, [shared])

  return (
    <>
      <OwnedSummary summary={summary} />
      {sections.length === 0 && <EmptyState>No cats marked as owned yet.</EmptyState>}
      {sections.map(({ rarity, cats }) => (
        <section key={rarity} aria-label={RARITY_LABEL[rarity]}>
          <h2
            className="mb-3 flex items-baseline gap-2.5 text-base font-semibold"
            style={{ color: RARITY_CSS_VAR[rarity] }}
          >
            {RARITY_LABEL[rarity]}
            <span className="text-xs font-normal tabular-nums text-zinc-500">{cats.length}</span>
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <Growing items={cats} first={12} itemKey={({ cat }) => cat.id}>
              {({ cat, form, level, plus }) => (
                <li className="cv-auto flex items-center gap-3 rounded-xl bg-zinc-900 p-3.5 ring-1 ring-white/10">
                  <CatThumb
                    src={catIconUrl(cat.forms[form].icon, 128)}
                    rarityColor={RARITY_CSS_VAR[rarity]}
                    size={52}
                  />
                  <div className="min-w-0">
                    <p
                      className="truncate font-display text-sm font-semibold text-zinc-100"
                      title={cat.forms[form].name}
                    >
                      {cat.forms[form].name}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-zinc-400">
                      Lv {level}
                      {plus > 0 && `+${plus}`} · {FORM_LABEL[form]}
                    </p>
                  </div>
                </li>
              )}
            </Growing>
          </ul>
        </section>
      ))}
    </>
  )
}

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
            <Cats shared={shared} />
          </PageStack>
        )}
      </main>

      <footer className="pad-safe-bottom border-t border-white/[0.055] px-4 py-7 text-center text-xs text-zinc-500 sm:px-6">
        Unofficial fan project. Not affiliated with or endorsed by PONOS Corporation.
      </footer>
    </div>
  )
}
