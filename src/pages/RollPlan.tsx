import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUserCats } from '../hooks/useUserCats'
import { MIGRATION_HINT, useUserResources } from '../hooks/useUserResources'
import { useSeedSession } from '../hooks/useSeedSession'
import { parseSeed } from '../lib/seedState'
import {
  bannerNotice,
  groupEvents,
  loadGodfatData,
  type GodfatData,
} from '../lib/godfat'
import NumberInput from '../components/NumberInput'
import RollRoute, { PriorityBadge, PullLine, costText } from '../components/RollRoute'
import { planRollPath, surveyBanners, FOOD_PER_ROLL } from '../lib/rollPath'
import {
  Badge,
  Disclosure,
  EmptyState,
  Explainer,
  Footnote,
  LoadingState,
  PageHeader,
  PageStack,
  Panel,
  Row,
  SectionHeading,
  Stat,
  SyncError,
} from '../components/ui'
import { ArrowRight } from '../components/icons'

/* ── Resource inputs ────────────────────────────────────────────────────── */

function ResourceField({
  label,
  hint,
  value,
  step,
  onChange,
  disabled,
}: {
  label: string
  hint: string
  value: number
  step: number
  onChange: (n: number) => void
  disabled?: boolean
}) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${disabled ? 'opacity-50' : ''}`}>
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500" title={hint}>
        {label}
      </span>
      <NumberInput
        step={step}
        value={value}
        disabled={disabled}
        title={disabled ? hint : undefined}
        emptyAs={0}
        onChange={onChange}
        className="w-full rounded-lg bg-zinc-800 px-3 py-2 text-sm tabular-nums text-zinc-100 transition hover:ring-zinc-700 focus:ring-zinc-600 disabled:cursor-not-allowed"
      />
    </label>
  )
}

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function RollPlan() {
  const [data, setData] = useState<GodfatData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const { rows: ownedRows, ...collection } = useUserCats()
  const ownedOurIds = useMemo(() => {
    const s = new Set<number>()
    for (const [id, row] of ownedRows) if (row.owned) s.add(id)
    return s
  }, [ownedRows])

  const { resources, update, hasLegendTickets, ...saved } = useUserResources()
  // Until the stored counts are here, the fields would show zeros.
  const locked = saved.loading || saved.loadError !== null
  const { seedInput, lastId, forceGuaranteed, ...session } = useSeedSession()
  // One message for all, and one tap to retry whichever failed.
  const failed = [saved, session, collection].filter((s) => s.loadError)
  const seed = useMemo(() => parseSeed(seedInput), [seedInput])

  useEffect(() => {
    loadGodfatData()
      .then(setData)
      .catch((err: unknown) =>
        setLoadError(err instanceof Error ? err.message : String(err)),
      )
  }, [])

  const grouped = useMemo(() => (data ? groupEvents(data) : null), [data])

  // The search is ~50 ms; deferring keeps typing in the resource fields smooth.
  const budget = useDeferredValue(resources)

  const plan = useMemo(
    () =>
      data && grouped && seed !== null
        ? planRollPath(
            data,
            grouped,
            seed,
            lastId,
            ownedOurIds,
            {
              catFood: budget.cat_food,
              rareTickets: budget.rare_tickets,
              platinumTickets: budget.platinum_tickets,
              // A database still on 0004 can't store these, so don't plan around them.
              legendTickets: hasLegendTickets ? budget.legend_tickets : 0,
            },
            // Set on the Seed Tracker; the two pages share one session.
            { forceGuaranteed },
          )
        : null,
    [data, grouped, seed, lastId, ownedOurIds, budget, hasLegendTickets, forceGuaranteed],
  )

  const survey = useMemo(
    () =>
      data && grouped && seed !== null
        ? surveyBanners(data, grouped, seed, lastId, ownedOurIds, undefined, forceGuaranteed)
        : null,
    [data, grouped, seed, lastId, ownedOurIds, forceGuaranteed],
  )

  if (loadError && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-xl bg-zinc-900 p-8 text-center">
        <p className="text-sm text-red-300">Couldn&rsquo;t load banner data: {loadError}</p>
        <p className="mt-2 text-xs text-zinc-500">
          Banner data streams from godfat&rsquo;s battle-cats-rolls project on GitLab.
        </p>
      </div>
    )
  }

  if (!data || !grouped) {
    return (
      <LoadingState>
        Loading live banner data from godfat&rsquo;s battle-cats-rolls&hellip;
      </LoadingState>
    )
  }

  const notice = bannerNotice(data.kinds)

  return (
    <PageStack>
      <PageHeader
        title="Roll Plan"
        lead="One ordered route for your rolls across every banner: which pool, in what order, and exactly when to cash a ticket."
      />

      <Explainer summary="Every pool draws from one shared seed stream, so a pull on any banner changes what every other would have given you next. That makes “where do my rolls go” a single question across all of them at once.">
        Every gacha pool draws from <span className="text-zinc-100">one shared seed stream</span>,
        and each orders its cats differently, so a pull on any banner changes what every other
        banner would have given you next. That makes &ldquo;where do my rolls go&rdquo; a single
        question across all of them at once. This plans the whole route: which banner, in what
        order, how many pulls, and exactly when to cash a ticket. It chases{' '}
        <span className="text-zinc-100">every Legend Rare</span> (regardless of tier) plus unowned{' '}
        <span className="text-zinc-100">SSS</span>, <span className="text-zinc-100">SS</span> and{' '}
        <span className="text-zinc-100">S+</span> units. Rolls it can&rsquo;t justify, it
        won&rsquo;t spend.
      </Explainer>

      {/* Same notice as the Seed Tracker: the route below leans on knowing
          which events are capsules and fests, and on the rates, so don't let a
          guess pass silently. */}
      {notice && <SyncError tone="caution" message={notice} />}

      {/* Budget */}
      <Panel>
        <SectionHeading
          meta={`a single pull is ${FOOD_PER_ROLL} cat food; an 11-pull set is 1,500`}
        >
          What you have to spend
        </SectionHeading>
        {/* Two per row on a phone: four flex-1 fields in one row squeezed each to
            ~74px and broke labels like "PLATINUM TICKETS" mid-word. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <ResourceField
            label="Cat food"
            hint="Cat food only. Rare Tickets are counted in their own field."
            value={resources.cat_food}
            step={150}
            disabled={locked}
            onChange={(n) => update({ cat_food: n })}
          />
          <ResourceField
            label="Rare Tickets"
            hint="Each is worth one single pull on a Rare Cat Capsule banner."
            value={resources.rare_tickets}
            step={1}
            disabled={locked}
            onChange={(n) => update({ rare_tickets: n })}
          />
          <ResourceField
            label="Platinum Tickets"
            hint="One guaranteed Uber from the Platinum Capsule pool."
            value={resources.platinum_tickets}
            step={1}
            disabled={locked}
            onChange={(n) => update({ platinum_tickets: n })}
          />
          <ResourceField
            label="Legend Tickets"
            hint={
              hasLegendTickets
                ? 'One pull from the Legend Capsule pool.'
                : 'Needs migration 0005. Run supabase/migrations/0005_legend_tickets.sql.'
            }
            value={resources.legend_tickets}
            step={1}
            disabled={locked || !hasLegendTickets}
            onChange={(n) => update({ legend_tickets: n })}
          />
        </div>
        {failed.length > 0 && (
          <div className="mt-3">
            <SyncError
              message={failed[0].loadError!}
              onRetry={() => failed.forEach((s) => s.retryLoad())}
            />
          </div>
        )}
        {!hasLegendTickets && (
          <div className="mt-3">
            <SyncError message={MIGRATION_HINT} tone="caution" />
          </div>
        )}
      </Panel>

      {/* Simulating a guaranteed set changes every number below it, so say so
          once, loudly, rather than relying on per-step chips alone. */}
      {forceGuaranteed > 0 && (
        <div className="rounded-xl bg-emerald-400/[0.07] px-4 py-3 text-xs leading-relaxed text-emerald-200/90 ring-1 ring-inset ring-emerald-400/25">
          <span className="font-semibold">Simulating a {forceGuaranteed}-roll guaranteed set.</span>{' '}
          Banners that don&rsquo;t really run one are planned as if they did. Those steps are
          marked <span className="font-semibold">SIMULATED</span> and you can&rsquo;t buy them
          today. Useful for &ldquo;is the guaranteed counterpart worth waiting for?&rdquo;, since
          the set is the only move that crosses the seed to the other track.{' '}
          <Link to="/seed" className="underline underline-offset-2">
            Turn it off on the Seed Tracker
          </Link>
          .
        </div>
      )}

      {/* Nothing if a load failed: a plan missing your seed, cats or budget would be wrong. */}
      {session.loading || failed.length > 0 ? null : seed === null ? (
        <div className="rounded-xl bg-zinc-900 p-10 text-center">
          <p className="text-sm text-zinc-400">
            The plan needs your seed. It is what says which cat each pull lands on.
          </p>
          <Link
            to="/seed"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent/15 px-4 py-2 text-sm font-medium text-accent ring-1 ring-inset ring-accent/30 transition hover:bg-accent/25"
          >
            Enter your seed on the Seed Tracker
            <ArrowRight size={14} />
          </Link>
        </div>
      ) : (
        plan && (
          <>
            {/* Summary */}
            <section aria-label="Plan summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Stat
                label="Plan gets you"
                value={String(plan.prizes.length)}
                meta={`new ubers over ${plan.steps.length} step${plan.steps.length === 1 ? '' : 's'}`}
              />
              <Stat
                label="Total cost"
                text
                value={costText(plan.spend)}
                meta={`${plan.rolls} pull${plan.rolls === 1 ? '' : 's'} · ${plan.remaining.catFood.toLocaleString()} cat food left over`}
              />
              <Stat
                label="Looking ahead to"
                text
                value={plan.scheduleEnd ?? 'nothing scheduled'}
                meta={`${plan.bannersConsidered} banner${plan.bannersConsidered === 1 ? '' : 's'} known. The plan extends itself as godfat publishes more.`}
              />
            </section>

            {/* The itinerary */}
            {plan.note ? (
              <EmptyState>{plan.note}</EmptyState>
            ) : (
              <section aria-labelledby="route">
                <SectionHeading id="route" meta="numbered across the whole plan">
                  Your route, in order
                </SectionHeading>
                <RollRoute steps={plan.steps} />
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-600">
                  Every pull is listed in the order you make it, numbered across the whole plan.
                  They all come off one shared stream, so the order matters: doing step 3 before
                  step 2 lands completely different cats.
                </p>
              </section>
            )}

            {/* Everything on offer right now. This is the route's working, what
                it chose between, so it's reference, not the answer: folded away
                until asked for, rather than a second grid of advice competing
                with the plan above it. */}
            {survey && survey.length > 0 && (
              <Disclosure
                summary="Every pool at your current position"
                meta={`${survey.length} pools`}
              >
                <p className="mb-3 max-w-2xl text-xs leading-relaxed text-zinc-500">
                  What each banner and capsule would give you from where the seed sits <em>now</em>,
                  before any of the steps above. This is what the route chose between.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {survey.map((s) => (
                    <Row key={s.event.key} className="p-3">
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        {s.kind !== 'banner' && <Badge className="uppercase">{s.kind}</Badge>}
                        {s.isFest && <Badge tone="caution">FEST</Badge>}
                        {s.guaranteedRolls > 0 && (
                          <Badge
                            tone="success"
                            className={s.guaranteedSimulated ? 'opacity-70' : ''}
                            title={
                              s.guaranteedSimulated
                                ? "Simulated. This banner does not run a guaranteed set, so you are seeing what one would do from here."
                                : s.guaranteedRolls === 15
                                  ? 'Step-up banner: the 15-pull ladder ends on a guaranteed uber.'
                                  : 'This banner runs a guaranteed uber every 11 pulls.'
                            }
                          >
                            {s.guaranteedSimulated ? 'SIM ' : ''}
                            {s.guaranteedRolls}-PULL
                          </Badge>
                        )}
                        <span
                          className="min-w-0 truncate text-xs text-zinc-400"
                          title={s.event.name}
                        >
                          {s.event.name}
                        </span>
                      </div>
                      {s.from && (
                        <p className="mb-1.5 text-[11px] tabular-nums text-zinc-600">
                          {s.from} → {s.until}
                        </p>
                      )}
                      {s.best ? (
                        <>
                          <p className="mb-1 text-[11px] text-zinc-500">
                            Best new pull, {s.best.roll} roll{s.best.roll === 1 ? '' : 's'} in
                            {s.prizes.length > 1 && ` (${s.prizes.length} new ubers in range)`}:
                          </p>
                          <PullLine pull={s.best} />
                        </>
                      ) : (
                        <p className="text-[11px] text-zinc-600">
                          Nothing you&rsquo;re missing lands in range.
                        </p>
                      )}
                      {s.guaranteed && (
                        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-300/90">
                          Guaranteed set here:
                          <span className="truncate text-zinc-200">{s.guaranteed.name}</span>
                          <PriorityBadge pull={s.guaranteed} />
                        </p>
                      )}
                      {s.crossover && (
                        <p
                          className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-300/90"
                          title="A guaranteed set lands on the opposite track. Nothing else moves you there, because singles just walk down the track you are already on."
                        >
                          Set crosses to the other track, {s.crossover.at} pull
                          {s.crossover.at === 1 ? '' : 's'} from
                          <span className="truncate text-zinc-200">{s.crossover.name}</span>
                          <PriorityBadge pull={s.crossover} />
                        </p>
                      )}
                    </Row>
                  ))}
                </div>
              </Disclosure>
            )}
          </>
        )
      )}

      <Footnote>
        Banner schedule and roll simulation come from{' '}
        <a
          href="https://gitlab.com/godfat/battle-cats-rolls"
          target="_blank"
          rel="noreferrer"
          className="text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
        >
          battle-cats-rolls
        </a>{' '}
        © 2018-2026 Lin Jen-Shin (godfat), Apache License 2.0. Tier placements are the
        community list from{' '}
        <Link to="/tiers" className="text-zinc-400 underline underline-offset-2 hover:text-zinc-200">
          the Tier List tab
        </Link>
        , which is a snapshot. A plan is only as current as the tiers behind it.
      </Footnote>
    </PageStack>
  )
}
