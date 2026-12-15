/**
 * The roll route, rendered pull by pull.
 *
 * Shared by the Roll Plan tab and the Seed Tracker's panel so there is exactly
 * one "what should I roll" answer in the app. An earlier pass left a second,
 * cruder ranking panel on the seed page and it read as the real advice, if you
 * change how a route is presented, change it here, not in one of the callers.
 */
import { useState } from 'react'
import { wikiCdnUrl } from '../lib/wikiCdn'
import { TIER_LIST_COLOR } from '../data/loader'
import { UBER } from '../lib/seedTracker'
import type { PlanStep, PlannedPull, StepCost } from '../lib/rollPath'
import { Badge } from './ui'
import { ChevronDown } from './icons'

export function CatIcon({ godfatId, size = 30 }: { godfatId: number; size?: number }) {
  const [failed, setFailed] = useState(false)
  if (godfatId <= 0 || failed) return null
  const uni = String(godfatId - 1).padStart(3, '0')
  return (
    <img
      src={wikiCdnUrl(`Uni${uni} f00.png`)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="sprite shrink-0 rounded-md bg-zinc-800 object-contain"
      style={{ height: size, width: size }}
    />
  )
}

/**
 * A Legend Rare gets its own badge rather than a tier colour: it's chased
 * regardless of where the tier list puts it, so showing "A" next to one would
 * misrepresent why the route went for it.
 */
export function PriorityBadge({ pull }: { pull: Pick<PlannedPull, 'priority' | 'base'> }) {
  if (pull.priority === 'none') return null
  if (pull.priority === 'legend') {
    return (
      <span
        className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-tight text-zinc-950"
        style={{ backgroundColor: 'var(--color-rarity-legend)' }}
        title="Legend Rare: the rarest pull in the game, chased regardless of tier"
      >
        LEGEND
      </span>
    )
  }
  if (pull.priority === 'minor' || !pull.base) {
    return <Badge>Uber</Badge>
  }
  return (
    <span
      className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-tight text-zinc-950"
      style={{ backgroundColor: TIER_LIST_COLOR[pull.base] }}
    >
      {pull.base}
    </span>
  )
}

export function PullLine({ pull }: { pull: PlannedPull }) {
  return (
    <div className="flex items-center gap-2">
      <CatIcon godfatId={pull.godfatId} size={26} />
      <span className="min-w-0 truncate text-sm text-zinc-200">{pull.name}</span>
      <PriorityBadge pull={pull} />
      {pull.ceiling && pull.ceiling !== pull.base && (
        <span
          className="shrink-0 text-[11px] text-zinc-500"
          title="ceiling with Ultra Form / Talents"
        >
          →{pull.ceiling}
        </span>
      )}
      {pull.owned && <span className="shrink-0 text-[11px] text-zinc-500">dupe</span>}
      <span className="ml-auto shrink-0 text-[11px] tabular-nums text-zinc-600">
        {pull.position}
      </span>
    </div>
  )
}

/** godfat rarity code → the theme's rarity colour. */
const RARITY_VAR: Record<number, string> = {
  2: 'var(--color-rarity-rare)',
  3: 'var(--color-rarity-super)',
  4: 'var(--color-rarity-uber)',
  5: 'var(--color-rarity-legend)',
}

/**
 * One pull in the sequence. `index` counts across the *whole* route, not the
 * step, every pull comes off one shared stream back to back, and a per-step
 * counter would hide that.
 */
function PullRow({ pull, index }: { pull: PlannedPull; index: number }) {
  const big = pull.rarity >= UBER
  return (
    <li
      className={`flex items-center gap-2 rounded-lg px-1.5 py-1 ${
        // A light wash: this row sits on the solid zinc-800 pull list, where cyan
        // above about 7% drops the purple Uber name under 4.5:1 (/6 = 4.6:1).
        // The ring carries the "new uber" mark.
        pull.isNew ? 'bg-accent/[0.06] ring-1 ring-inset ring-accent/25' : big ? 'bg-white/[0.04]' : ''
      }`}
    >
      <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-zinc-600">
        #{index}
      </span>
      <span className="w-10 shrink-0 text-[11px] tabular-nums text-zinc-600">{pull.position}</span>
      {big ? (
        <CatIcon godfatId={pull.godfatId} size={22} />
      ) : (
        <span className="h-[22px] w-[22px] shrink-0" />
      )}
      <span
        className={`min-w-0 flex-1 truncate text-xs ${big ? 'font-medium' : 'text-zinc-500'}`}
        style={big ? { color: RARITY_VAR[pull.rarity] } : undefined}
      >
        {pull.name}
      </span>
      {pull.isNew ? (
        <PriorityBadge pull={pull} />
      ) : (
        big && <span className="shrink-0 text-[11px] text-zinc-600">dupe</span>
      )}
    </li>
  )
}

const COST_PARTS: [keyof StepCost, string][] = [
  ['catFood', 'cat food'],
  ['rareTickets', 'Rare Ticket'],
  ['platinumTickets', 'Platinum Ticket'],
  ['legendTickets', 'Legend Ticket'],
]

export function costText(cost: StepCost): string {
  const parts = COST_PARTS.filter(([key]) => cost[key] > 0).map(([key, label]) =>
    key === 'catFood'
      ? `${cost.catFood.toLocaleString()} ${label}`
      : `${cost[key]} ${label}${cost[key] === 1 ? '' : 's'}`,
  )
  return parts.length ? parts.join(' + ') : 'free'
}

const STEP_LABEL: Record<PlanStep['kind'], string> = {
  singles: 'Single pulls',
  guaranteed: 'Guaranteed set',
  'platinum-ticket': 'Platinum Ticket',
  'legend-ticket': 'Legend Ticket',
}

function StepCard({
  step,
  index,
  startRoll,
  defaultOpen,
}: {
  step: PlanStep
  index: number
  /** Number of this step's first pull across the whole route. */
  startRoll: number
  defaultOpen: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const setup = step.purpose === 'setup'

  return (
    <li
      className={`rounded-xl p-3.5 ring-1 ring-inset ${
        setup ? 'bg-zinc-900 ring-white/5' : 'bg-accent/[0.07] ring-accent/25'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
            setup ? 'bg-white/[0.08] text-zinc-400' : 'bg-accent text-zinc-950'
          }`}
        >
          {index + 1}
        </span>
        <span className="text-[13px] font-medium text-zinc-100">
          {STEP_LABEL[step.kind]}
          {step.kind === 'singles' && ` × ${step.rolls}`}
        </span>
        {step.waited && (
          <Badge tone="caution" title="This step waits for a banner that hasn't started yet">
            wait until {step.date}
          </Badge>
        )}
        {step.isFest && <Badge tone="caution">FEST</Badge>}
        {step.simulated && (
          <Badge
            tone="success"
            title="This banner does not run a guaranteed set, you asked to simulate one. Nothing here is purchasable today."
          >
            SIMULATED
          </Badge>
        )}
        <span className="ml-auto min-w-0 text-right text-[11px] tabular-nums text-zinc-500">
          {costText(step.cost)}
        </span>
      </div>

      <p className="mt-2 truncate text-[11px] text-zinc-500" title={step.event.name}>
        {step.date} · {step.event.name}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-400">{step.note}</p>

      <div className="mt-2.5">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-wide text-zinc-500">
            Pull {startRoll}
            {step.rolls > 1 && `–${startRoll + step.rolls - 1}`}
          </span>
          {step.rolls > 1 && (
            <button
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 transition hover:text-zinc-300 touch:-my-2 touch:py-2"
            >
              {open ? 'collapse' : `show all ${step.rolls}`}
              <ChevronDown size={11} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
        {open ? (
          <ol className="space-y-0.5 rounded-xl bg-zinc-800 p-1.5">
            {step.pulls.map((p, i) => (
              <PullRow key={i} pull={p} index={startRoll + i} />
            ))}
          </ol>
        ) : (
          step.target && (
            <div className="rounded-xl bg-zinc-800 p-2.5">
              <PullLine pull={step.target} />
            </div>
          )
        )}
      </div>
    </li>
  )
}

/**
 * The ordered route. `steps` must be a prefix of the plan for the pull numbers
 * to mean anything, they're counted from the start of the whole route.
 */
export default function RollRoute({
  steps,
  defaultOpen = true,
}: {
  steps: PlanStep[]
  /** False on the compact seed-page panel, where the tracks follow below. */
  defaultOpen?: boolean
}) {
  return (
    <ol className="space-y-2">
      {steps.map((step, i) => (
        <StepCard
          key={i}
          step={step}
          index={i}
          startRoll={steps.slice(0, i).reduce((n, s) => n + s.rolls, 0) + 1}
          defaultOpen={defaultOpen}
        />
      ))}
    </ol>
  )
}
