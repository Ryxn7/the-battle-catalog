import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigationType } from 'react-router-dom'
import { GROUPED_TABS as GROUPED, GROUP_LABEL } from '../lib/tabs'
import { signOut, useAuth } from '../lib/auth'
import { getIdentity } from '../lib/identity'
import { useTour } from '../lib/tour'
import { ArrowRight, Close, Menu, Paw } from './icons'
import Avatar from './Avatar'
import DemoNotice from './DemoNotice'
import NightSides from './NightSides'
import { ReportDialog, useCanReport } from './ReportProblem'
import UnsavedNotice from './UnsavedNotice'

/**
 * The full tab list as a sheet.
 *
 * The strip gives one-tap access to whatever is near where you are; this gives
 * the whole map when what you want is further away, and it is the only place
 * with room for each tab's own description, which until now was written for all
 * ten tabs and rendered for none of them.
 */
function TabSheet({ onClose, onReport }: { onClose: () => void; onReport?: () => void }) {
  const { startTour } = useTour()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-start sm:p-8"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="All tabs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="reveal raised pad-safe-bottom max-h-[85dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl bg-zinc-900 sm:rounded-xl"
      >
        <div className="sticky top-0 flex items-center justify-between gap-3 border-b border-white/[0.055] bg-zinc-900 px-5 py-4">
          <h2 className="text-[15px] font-semibold text-zinc-100">All tabs</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-100 touch:-m-1 touch:p-2.5"
          >
            <Close size={16} />
          </button>
        </div>
        <div className="space-y-6 p-4">
          {GROUPED.map(([group, tabs]) => (
            <div key={group}>
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600">
                {GROUP_LABEL[group]}
              </p>
              <ul className="space-y-0.5">
                {tabs.map((tab) => (
                  <li key={tab.path}>
                    <NavLink
                      to={tab.path}
                      end={tab.path === '/'}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `block rounded-lg px-3 py-2.5 transition ${
                          isActive ? 'bg-zinc-800' : 'hover:bg-white/[0.04]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span
                            className={`text-sm font-medium ${
                              isActive ? 'text-accent' : 'text-zinc-100'
                            }`}
                          >
                            {tab.label}
                          </span>
                          <span className="mt-0.5 block text-[13px] leading-relaxed text-zinc-500">
                            {tab.blurb}
                          </span>
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <button
            onClick={() => {
              onClose()
              startTour('welcome')
            }}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-zinc-100 ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.04]"
          >
            Take the tour
          </button>
          {onReport && (
            <button
              onClick={() => {
                onClose()
                onReport()
              }}
              className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-zinc-100 ring-1 ring-inset ring-white/10 transition hover:bg-white/[0.04]"
            >
              Report a problem
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  const { session, demo, setDemo } = useAuth()
  const { pathname } = useLocation()
  const navigation = useNavigationType()
  const canReport = useCanReport()
  const [reporting, setReporting] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const navRef = useRef<HTMLElement>(null)

  const { name, avatarUrl } = getIdentity(session?.user)

  // A tab opens at its top, not as far down as the last one was scrolled. On
  // Back, Forward and reload ('POP') the browser restores the place itself.
  useLayoutEffect(() => {
    if (navigation !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navigation])

  // On a phone the strip scrolls, so the tab you are on can sit off-screen,
  // which makes the nav actively misleading about where you are. Pull it back
  // into view on every route change. `block: 'nearest'` keeps this from
  // scrolling the page itself.
  useEffect(() => {
    const active = navRef.current?.querySelector('[aria-current="page"]')
    active?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [pathname])

  return (
    <div className="pad-safe-x flex min-h-screen flex-col">
      {/* Experimental: a night scene and a playful cat in the side gutters of
          wide screens. Decorative only; see NightSides.tsx. */}
      <NightSides />
      <header
        data-site-header
        className="pad-safe-top sticky top-0 z-40 border-b border-white/[0.055] bg-zinc-950/90 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            onClick={() => window.scrollTo(0, 0)}
            className="flex min-w-0 items-center gap-2.5 rounded-lg text-[15px] font-semibold text-zinc-100"
          >
            {/* The one place the brand mark is allowed to be a filled shape. */}
            <span
              aria-hidden
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent text-zinc-950"
            >
              <Paw size={14} />
            </span>
            <span className="truncate font-display">The Battle Catalog</span>
          </Link>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden max-w-[12rem] truncate text-[13px] text-zinc-500 md:inline">
              {demo ? 'Sample account' : name}
            </span>
            {!demo && <Avatar name={name} url={avatarUrl} />}
            {demo ? (
              <button
                // Back to the front door, where they pick Google or Discord.
                onClick={() => setDemo(false)}
                className="rounded-lg bg-zinc-100 px-3 py-1.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-white touch:-my-1 touch:py-2.5"
              >
                Sign in
              </button>
            ) : (
              <button
                onClick={() => void signOut()}
                className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 touch:-my-1 touch:py-2.5"
              >
                Sign out
              </button>
            )}
          </div>
        </div>

        {/* Tab strip. Divided by group, so the ten destinations read as four
            clusters rather than one undifferentiated run of labels. The active
            tab is marked by a cyan rule under it: the brand colour earns
            exactly one job on this surface. */}
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 sm:px-6">
          <div className="relative min-w-0 flex-1">
            <nav ref={navRef} className="no-scrollbar overflow-x-auto" aria-label="Sections">
              <ul className="flex items-center">
                {GROUPED.map(([group, tabs], gi) => (
                  <li key={group} className="flex items-center">
                    {gi > 0 && <span aria-hidden className="mx-2.5 h-3 w-px shrink-0 bg-white/10" />}
                    {tabs.map((tab) => (
                      <NavLink
                        key={tab.path}
                        to={tab.path}
                        end={tab.path === '/'}
                        title={tab.label}
                        className={({ isActive }) =>
                          `relative block whitespace-nowrap px-2.5 py-2.5 text-[13px] font-medium transition ${
                            isActive
                              ? 'text-zinc-100 after:absolute after:inset-x-2.5 after:-bottom-px after:h-[2px] after:bg-accent'
                              : 'text-zinc-500 hover:text-zinc-200'
                          }`
                        }
                      >
                        {tab.short ?? tab.label}
                      </NavLink>
                    ))}
                  </li>
                ))}
              </ul>
            </nav>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-zinc-950 to-transparent lg:hidden" />
          </div>
          <button
            onClick={() => setSheetOpen(true)}
            data-tour="all-tabs"
            aria-label="Show all tabs"
            title="All tabs"
            className="my-1 shrink-0 rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-100 touch:my-0 touch:p-2.5"
          >
            <Menu size={16} />
          </button>
        </div>
        <UnsavedNotice />
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-9 sm:px-6 sm:py-14">
        <DemoNotice />
        {children}
      </main>

      <footer className="pad-safe-bottom border-t border-white/[0.055] px-4 py-7 sm:px-6">
        {/* zinc-500, not 600: this carries the required "not affiliated with
            PONOS" note, and zinc-600 text was about 2:1, visible in name only. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-zinc-500">
          <span>Unofficial fan project. Not affiliated with or endorsed by PONOS Corporation.</span>
          <a
            href="https://gitlab.com/godfat/battle-cats-rolls"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-zinc-500 transition hover:text-zinc-300"
          >
            Roll data by godfat
            <ArrowRight size={11} />
          </a>
          {canReport && (
            <button onClick={() => setReporting(true)} className="text-zinc-300 underline transition hover:text-zinc-100">
              Report a problem
            </button>
          )}
        </div>
      </footer>

      {sheetOpen && (
        <TabSheet
          onClose={() => setSheetOpen(false)}
          onReport={canReport ? () => setReporting(true) : undefined}
        />
      )}
      {reporting && <ReportDialog onClose={() => setReporting(false)} />}
    </div>
  )
}
