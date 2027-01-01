/**
 * The Seed Tracker's roll advice: the first steps of the *same* route the Roll
 * Plan tab shows, plus the nearest-fest callout.
 *
 * It used to be a separate, cruder engine, one "best pull" per live banner,
 * ranked independently. That reads as real advice but can't be: every pool
 * draws from one shared seed stream, so rolling on one changes what all the
 * others would have given you next. Freddy called it primitive and he was
 * right. It now renders `rollPath`'s actual ordered route, so the seed page and
 * /plan can never disagree.
 */
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useUserResources } from '../hooks/useUserResources'
import { useDeviceState } from '../lib/seedState'
import RollRoute, { CatIcon, PriorityBadge, costText } from './RollRoute'
import { Panel, SectionHeading, SubHeading, SyncError } from './ui'
import { ArrowRight } from './icons'
import type { GodfatData, GroupedEvents } from '../lib/godfat'
import { planRollPath, priorityOf } from '../lib/rollPath'
import { evaluateBanner, nearestFest } from '../lib/rollOptimizer'

/** How much of the route fits on the seed page before the track table. */
const PREVIEW_STEPS = 3

export default function RollPlanner({
  data,
  grouped,
  seed,
  lastId,
  ownedOurIds,
}: {
  data: GodfatData
  grouped: GroupedEvents
  seed: number
  lastId: number
  ownedOurIds: ReadonlySet<number>
}) {
  const { resources, hasLegendTickets, loadError, retryLoad } = useUserResources()
  // Same session the table reads, so "Simulate guaranteed" applies to the route
  // too, otherwise the panel would contradict the tracks right below it.
  const { forceGuaranteed } = useDeviceState()

  const plan = useMemo(
    () =>
      planRollPath(
        data,
        grouped,
        seed,
        lastId,
        ownedOurIds,
        {
          catFood: resources.cat_food,
          rareTickets: resources.rare_tickets,
          platinumTickets: resources.platinum_tickets,
          legendTickets: hasLegendTickets ? resources.legend_tickets : 0,
        },
        { forceGuaranteed },
      ),
    [data, grouped, seed, lastId, ownedOurIds, resources, hasLegendTickets, forceGuaranteed],
  )

  // The fest callout survives from the old panel: fest pools fold in the
  // exclusive ubers, so "wait for it" is advice worth surfacing even when the
  // fest sits outside the route's horizon.
  const fest = useMemo(() => nearestFest(grouped), [grouped])
  const festEval = useMemo(
    () => (fest ? evaluateBanner(data, fest.event, seed, ownedOurIds) : null),
    [data, fest, seed, ownedOurIds],
  )

  const festWhen = (): string => {
    if (!fest) return ''
    if (fest.when === 'ongoing') return 'running now'
    if (fest.when === 'upcoming')
      return `in ${fest.daysAway} day${fest.daysAway === 1 ? '' : 's'}`
    return `last ran ${Math.abs(fest.daysAway)} days ago`
  }

  const shown = plan.steps.slice(0, PREVIEW_STEPS)
  const hidden = plan.steps.length - shown.length

  return (
    <Panel className="space-y-4">
      <SectionHeading
        action={
          <Link
            to="/plan"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent/15 px-3 py-1.5 text-xs font-medium text-accent ring-1 ring-inset ring-accent/30 transition hover:bg-accent/25"
          >
            Full plan &amp; budget
            <ArrowRight size={12} />
          </Link>
        }
      >
        Your roll plan
      </SectionHeading>
      <p className="-mt-2 max-w-2xl text-xs leading-relaxed text-zinc-500">
        Every pool shares one seed stream, so this is one ordered route rather than a per-banner
        ranking: pull by pull, with ticket timing.
      </p>

      {loadError ? (
        <SyncError message={loadError} onRetry={retryLoad} />
      ) : plan.steps.length === 0 ? (
        <p className="rounded-xl bg-zinc-800 p-3 text-xs leading-relaxed text-zinc-400">
          {plan.note}{' '}
          {plan.spend.catFood === 0 && (
            <Link to="/plan" className="text-accent underline underline-offset-2">
              Set your cat food and tickets
            </Link>
          )}
        </p>
      ) : (
        <>
          <RollRoute steps={shown} defaultOpen={false} />
          <p className="text-xs leading-relaxed text-zinc-500">
            Costs {costText(plan.spend)} over {plan.rolls} pull
            {plan.rolls === 1 ? '' : 's'} and gets you {plan.prizes.length} new uber
            {plan.prizes.length === 1 ? '' : 's'}.
            {hidden > 0 && (
              <>
                {' '}
                <Link to="/plan" className="text-accent underline underline-offset-2">
                  {hidden} more step{hidden === 1 ? '' : 's'} on the Roll Plan tab
                </Link>
                .
              </>
            )}
          </p>
        </>
      )}

      {/* Nearest fest */}
      {fest && festEval && (
        <div className="border-t border-white/5 pt-4">
          <SubHeading meta={festWhen()}>Nearest fest</SubHeading>
          <div className="rounded-xl bg-zinc-800 p-3">
            <p className="mb-2 truncate text-xs text-zinc-400" title={fest.event.name}>
              {fest.event.name}
            </p>
            {festEval.bestNew ? (
              <>
                <p className="mb-1.5 text-[11px] text-zinc-500">
                  Best fest-exclusive / uber this seed pulls, {festEval.bestNew.roll} roll
                  {festEval.bestNew.roll === 1 ? '' : 's'} in:
                </p>
                <div className="flex items-center gap-2">
                  <CatIcon godfatId={festEval.bestNew.cat.id} size={26} />
                  <span className="min-w-0 truncate text-sm text-zinc-200">
                    {festEval.bestNew.name}
                  </span>
                  <PriorityBadge
                    pull={{
                      priority: priorityOf(festEval.bestNew.cat.rarity, festEval.bestNew.base),
                      base: festEval.bestNew.base,
                    }}
                  />
                </div>
              </>
            ) : (
              <p className="text-[11px] text-zinc-500">
                This seed pulls no new top-tier unit early on this fest.
              </p>
            )}
            {fest.when === 'upcoming' && (
              <p className="mt-2 text-[11px] leading-relaxed text-amber-300/80">
                Fest pools fold in the exclusive ubers, so holding your guaranteed pull and tickets
                for this window is usually worth it.
              </p>
            )}
          </div>
        </div>
      )}
    </Panel>
  )
}
