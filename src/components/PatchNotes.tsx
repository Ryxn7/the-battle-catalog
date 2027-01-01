import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { catById, catIconUrl, RARITY_CSS_VAR } from '../data/loader'
import { PATCH_NOTES } from '../data/patchNotes'
import { useAuth } from '../lib/auth'
import { useTour } from '../lib/tour'
import { ArrowRight, ChevronDown } from './icons'
import { Badge, CatThumb, Panel, ShowMoreButton } from './ui'

/**
 * Remembers which entry's notes were tucked away (version@date), so the next
 * entry opens again, even a site update that ships on the same game version.
 */
const HIDDEN_KEY = 'patch-notes-hidden'

/**
 * Items shown on a phone before "Show more". The full list runs over 1500px
 * at 375px wide and bury the dashboard; from md up they sit in two columns and
 * all fit, so the cut is phone-only (CSS, no width sniffing).
 */
const PHONE_ITEMS = 4

/**
 * The card's faded wash (owner's call, 2026-12-12: "a faded blue or pink,
 * nothing that stands out too much"). Accent cyan, since site news is the brand
 * speaking and the New tag is already accent: strongest at the top-left corner,
 * fading to a trace, over the panel's own zinc-900, with a matching hairline.
 * zinc-500 drops to ~3.1:1 on it (from 3.85 on plain zinc-900), so the card's
 * tertiary text (date, tab links) is zinc-400 instead: 5.5:1 at the strongest point.
 */
const WASH = {
  backgroundImage:
    'linear-gradient(135deg,' +
    ' color-mix(in srgb, var(--color-accent) 12%, transparent) 0%,' +
    ' color-mix(in srgb, var(--color-accent) 5%, transparent) 50%,' +
    ' color-mix(in srgb, var(--color-accent) 2%, transparent) 100%)',
}

function readHidden(): string | null {
  try {
    return localStorage.getItem(HIDDEN_KEY)
  } catch {
    return null
  }
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December',
]

/** By hand: starting up the browser's own date formatting held the page back. */
function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return `${MONTHS[month - 1]} ${day}, ${year}`
}

/**
 * The Dashboard's "what changed on the site" card: the latest entry of
 * `PATCH_NOTES`. It opens expanded for a patch you haven't seen; Hide folds it
 * to its header and one-line summary (never away entirely, so the notes stay
 * reachable), and that choice holds until the next patch ships.
 */
export default function PatchNotes() {
  const note = PATCH_NOTES[0]
  const noteKey = note ? `${note.version}@${note.date}` : ''
  // A visitor trying the demo came for the site, not for what changed on it.
  const { demo } = useAuth()
  const { startTour } = useTour()
  const [dismissed, setDismissed] = useState(() => readHidden() === noteKey)
  const [open, setOpen] = useState(!dismissed && !demo)
  const [all, setAll] = useState(false)
  const listId = useId()
  const headingId = useId()

  if (!note) return null

  const toggle = () => {
    if (open && !dismissed) {
      try {
        localStorage.setItem(HIDDEN_KEY, noteKey)
      } catch {
        /* private mode: it just reopens next visit */
      }
      setDismissed(true)
    }
    setOpen((v) => !v)
  }

  return (
    <Panel className="border border-accent/15" style={WASH}>
      <section aria-labelledby={headingId}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 id={headingId} className="text-[19px] font-semibold leading-tight text-zinc-100">
                Patch {note.version}
              </h2>
              {!dismissed && <Badge tone="accent">New</Badge>}
            </div>
            {/* One line from sm up; on a phone the date takes its own line
                (no dangling separator), never a break inside "this patch". */}
            <p className="mt-1 text-[13px] text-zinc-400">
              <span className="whitespace-nowrap">What&rsquo;s new this patch</span>
              <span className="hidden text-zinc-400 sm:inline"> · </span>
              <span className="block whitespace-nowrap text-zinc-400 sm:inline">
                {formatDate(note.date)}
              </span>
            </p>
            {!open && (
              <p className="mt-2 text-[13px] leading-relaxed text-zinc-300">{note.summary}</p>
            )}
          </div>
          <button
            onClick={toggle}
            aria-expanded={open}
            aria-controls={listId}
            className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-zinc-400 transition hover:text-zinc-100 touch:-my-2 touch:py-2"
          >
            {open ? 'Hide' : 'Show'}
            <ChevronDown
              size={13}
              className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {open && (
          <div id={listId} className="reveal">
            <ul className="mt-4 grid grid-cols-1 gap-x-8 md:grid-cols-2">
              {note.items.map((item, i) => (
                <li
                  key={item.title}
                  className={`border-t border-white/[0.055] py-3.5 ${
                    !all && i >= PHONE_ITEMS ? 'max-md:hidden' : ''
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[15px] font-semibold text-zinc-100">{item.title}</h3>
                    {item.tour && (
                      <button
                        onClick={() => startTour(item.tour!)}
                        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-zinc-400 transition hover:text-accent touch:-my-2 touch:py-2"
                      >
                        Show me
                        <ArrowRight size={12} />
                      </button>
                    )}
                    {item.to && (
                      <Link
                        to={item.to}
                        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-zinc-400 transition hover:text-accent touch:-my-2 touch:py-2"
                      >
                        {item.toLabel}
                        <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">{item.detail}</p>
                  {item.cats && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {item.cats.map((id) => {
                        const cat = catById.get(id)
                        if (!cat) return null
                        const name = cat.forms[0].name
                        return (
                          <span key={id} title={name}>
                            <CatThumb
                              src={catIconUrl(cat.forms[cat.forms.length - 1].icon, 64)}
                              rarityColor={RARITY_CSS_VAR[cat.rarity]}
                              size={30}
                              alt={name}
                            />
                          </span>
                        )
                      })}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {note.items.length > PHONE_ITEMS && (
              <div className="md:hidden">
                <ShowMoreButton
                  hidden={note.items.length - PHONE_ITEMS}
                  expanded={all}
                  onToggle={() => setAll((v) => !v)}
                />
              </div>
            )}
          </div>
        )}
      </section>
    </Panel>
  )
}
