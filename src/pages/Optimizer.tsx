import { useMemo, useState } from 'react'
import {
  cats,
  catHasPriority,
  catIconUrl,
  RARITY_CSS_VAR,
  rarityGradient,
  talentPriorityData,
  TIER_COLOR,
  TIER_LABEL,
  TIER_LIST_COLOR,
} from '../data/loader'
import type { RarityCode } from '../data/types'
import {
  buildCatPlan,
  buildUltraQueue,
  buildUnrankedPlans,
  buildUpgradeQueue,
  type PlanItem,
  type UltraPlan,
  type UnrankedPlan,
} from '../lib/optimizer'
import { useUserCats } from '../hooks/useUserCats'
import { useUserTalents } from '../hooks/useUserTalents'
import { useUserStages } from '../hooks/useUserStages'
import Growing from '../components/Growing'
import NpCalculator from '../components/NpCalculator'
import {
  Badge,
  CatThumb,
  EmptyState,
  Explainer,
  Footnote,
  GhostButton,
  LoadFailed,
  LoadingState,
  PageHeader,
  PageStack,
  Panel,
  Row,
  SectionHeading,
  ShowMoreButton,
} from '../components/ui'
import { ChevronDown } from '../components/icons'

function TierBadge({ tier }: { tier: PlanItem['tier'] }) {
  if (!tier) return null
  const c = TIER_COLOR[tier]
  return (
    <Badge style={{ color: c, backgroundColor: `${c}1f` }}>{TIER_LABEL[tier]}</Badge>
  )
}

/** Green at 10, red at 0, the team's mean vote, which is what we rank on. */
function scoreColor(score: number): string {
  const hue = Math.max(0, Math.min(120, (score / 10) * 120))
  return `hsl(${hue} 70% 62%)`
}

/**
 * The score is what the whole queue is ordered by, so it gets the one piece of
 * emphasis on the row rather than being the fourth chip in a run of seven.
 */
function ScoreBadge({ item, large = false }: { item: PlanItem; large?: boolean }) {
  if (item.score == null) return null
  const c = scoreColor(item.score)
  const spread =
    item.sd == null
      ? ''
      : ` The team's votes had a standard deviation of ${item.sd.toFixed(2)}${
          item.sd >= 1.3 ? ', so they disagreed a fair bit about this one.' : '.'
        }`
  return (
    <span
      className={`shrink-0 rounded-md font-semibold tabular-nums ${
        large ? 'px-1.5 py-0.5 text-xs' : 'px-1.5 py-0.5 text-[11px]'
      }`}
      style={{ color: c, backgroundColor: `${c}1f` }}
      title={`Pin Advisory Team score: ${item.score}/10.${spread}`}
    >
      {item.score.toFixed(1)}
    </span>
  )
}

/**
 * Flags a talent that does nothing unless the enemy has one specific trait.
 * Without this, a top-ranked "Attacks Angel" reads as broadly useful, the
 * exact misreading that made the old queue look nonsensical.
 */
function OnlyVsBadge({ trait, scored = true }: { trait?: string; scored?: boolean }) {
  if (!trait) return null
  return (
    <Badge
      tone="info"
      title={`This talent only does anything against ${trait} enemies. ${scored ? 'Its score already accounts for that, but skip' : 'Skip'} it if you aren't fighting them.`}
    >
      {trait} only
    </Badge>
  )
}

/**
 * One recommendation.
 *
 * The old row put ten objects on one line, rank, art, name, four flag chips, a
 * note, a type chip, a score, a tier, and three stacked numbers, all at similar
 * weight, so nothing led. It now reads as three groups: who and what (art +
 * name), why (score, then the qualifying flags one step down), and what it costs
 * (the NP column). Every one of those chips is still here.
 */
/**
 * The rarity wash + edge the July rows wore, restored at the owner's request
 * (2026-12-12): tinted by the cat's rarity, the same hue as its icon frame.
 * Secondary text on these rows is zinc-400, not 500: on the wash zinc-500 fell
 * to about 3:1, zinc-400 holds about 5:1 in every rarity.
 */
/** A separate rounded tile per row (they sit in a spaced list), framed by a hairline. */
const TILE = 'flex items-center gap-2 border border-l-2 border-white/[0.06] px-3 py-2.5 sm:gap-3'

const rarityWash = (r: RarityCode, strength = 1) => ({
  backgroundImage: rarityGradient(r, strength),
  borderLeftColor: RARITY_CSS_VAR[r],
})

function QueueRow({ item, rank }: { item: PlanItem; rank: number }) {
  const cat = cats.find((c) => c.id === item.catId)!
  const icon = cat.forms[2]?.icon ?? cat.forms[cat.forms.length - 1].icon
  return (
    <Row boxed className={TILE} style={rarityWash(cat.rarity)}>
      <span className="w-4 shrink-0 text-center text-xs font-semibold tabular-nums text-zinc-400">
        {rank}
      </span>
      <CatThumb src={catIconUrl(icon, 96)} rarityColor={RARITY_CSS_VAR[cat.rarity]} size={36} />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-display text-sm font-semibold text-zinc-100">
            {item.talent.name}
            {item.bundleWith?.length ? ` + ${item.bundleWith.join(' + ')}` : ''}
          </span>
          <ScoreBadge item={item} large />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-xs text-zinc-400">{item.catName}</span>
          {/* The talent's category is already spelled out, so it does not also
              need a hue. Dropping its colour takes one competing signal off
              every row and leaves the score as the only thing tinted here. */}
          <span className="shrink-0 text-[11px] uppercase tracking-[0.06em] text-zinc-400">
            {item.talent.type}
          </span>
          {item.isUltra && <Badge tone="talent">Ultra</Badge>}
          {item.bundleWith?.length ? (
            <Badge
              tone="accent"
              title="The priority list marks these talents “unlock together or not at all”. They are only significant as a set, so this is one combined investment."
            >
              Bundle
            </Badge>
          ) : null}
          <OnlyVsBadge trait={item.onlyVs} />
          {item.controversial && (
            <Badge
              tone="caution"
              title="The source flags this talent as controversial. Its own voters were split on whether it is worth the NP, so judge it against how you play."
            >
              contested
            </Badge>
          )}
          {item.note && !/^(Lv|Level)\s*\d+\s*Only$/i.test(item.note) && (
            <Badge title={`The priority list notes this talent is for: ${item.note}`}>
              {item.note}
            </Badge>
          )}
          <TierBadge tier={item.tier} />
        </div>
      </div>

      {/* Content-width on a phone: a fixed w-24 here left the talent name ~50px. */}
      <div className="shrink-0 text-right sm:w-24">
        <p className="text-sm font-semibold tabular-nums text-zinc-100">
          {item.bundleNp ?? item.npToNext}
          <span className="text-xs font-normal text-zinc-500">
            {item.bundleNp ? ' NP set' : ' NP'}
          </span>
        </p>
        <p className="text-[11px] tabular-nums text-zinc-500">
          Lv {item.currentLevel}
          <span className="text-zinc-600">/{item.targetLevel}</span>
        </p>
        {/* The ranking is score-vs-cost-to-finish, so show that cost too, it's
            what decides the order whenever the next level looks deceptively cheap. */}
        <p className="text-[11px] tabular-nums text-zinc-600">
          {item.bundleNpToTarget ?? item.npToTarget} to finish
        </p>
      </div>
    </Row>
  )
}

/** One cat's Ultra Talent decision: what it costs and what it actually buys. */
function UltraRow({ plan, rank }: { plan: UltraPlan; rank: number }) {
  const cat = plan.cat
  const icon = cat.forms[2]?.icon ?? cat.forms[cat.forms.length - 1].icon
  const moves = plan.tierSteps > 0
  const rated = plan.baseTier != null && plan.ultraTier != null
  return (
    <Row boxed className={TILE} style={rarityWash(cat.rarity)}>
      <span className="w-4 shrink-0 text-center text-xs font-semibold tabular-nums text-zinc-400">
        {rank}
      </span>
      <CatThumb src={catIconUrl(icon, 96)} rarityColor={RARITY_CSS_VAR[cat.rarity]} size={36} />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-display text-sm font-semibold text-zinc-100">{plan.catName}</span>
          {rated ? (
            <span className="flex shrink-0 items-center gap-1 text-xs font-semibold">
              <span style={{ color: TIER_LIST_COLOR[plan.baseTier!] }}>{plan.baseTier}</span>
              <span className="text-zinc-600">→</span>
              <span style={{ color: TIER_LIST_COLOR[plan.ultraTier!] }}>{plan.ultraTier}</span>
            </span>
          ) : (
            <span className="shrink-0 text-[11px] text-zinc-400">not on tier list</span>
          )}
          {rated && (
            <Badge
              tone={moves ? 'success' : 'danger'}
              title={
                moves
                  ? `The tier list places this cat ${plan.tierSteps} tier${plan.tierSteps === 1 ? '' : 's'} higher with its Ultra Talent.`
                  : 'The tier list places this cat in the same tier with and without its Ultra Talent, so the NP buys no ranked improvement. Skip it unless you specifically want the effect.'
              }
            >
              {moves ? `+${plan.tierSteps} tier${plan.tierSteps === 1 ? '' : 's'}` : 'no gain'}
            </Badge>
          )}
        </div>
        <p className="mt-1 truncate text-xs text-zinc-400">
          {plan.items.map((i) => i.talent.name).join(' · ')}
        </p>
      </div>

      <div className="shrink-0 text-right sm:w-20">
        <p className="text-sm font-semibold tabular-nums text-zinc-100">
          {plan.npRemaining}
          <span className="text-xs font-normal text-zinc-500"> NP</span>
        </p>
        {plan.npRemaining !== plan.npTotal && (
          <p className="text-[11px] tabular-nums text-zinc-600">of {plan.npTotal}</p>
        )}
      </div>
    </Row>
  )
}

/**
 * One owned cat the score list predates: its talents and what they cost. No rank
 * number, score or tier, because the source has no opinion on it.
 */
function UnrankedRow({ plan }: { plan: UnrankedPlan }) {
  const cat = plan.cat
  const icon = cat.forms[2]?.icon ?? cat.forms[cat.forms.length - 1].icon
  return (
    <Row boxed className={TILE} style={rarityWash(cat.rarity)}>
      <CatThumb src={catIconUrl(icon, 96)} rarityColor={RARITY_CSS_VAR[cat.rarity]} size={36} />

      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-semibold text-zinc-100">{plan.catName}</p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
          {plan.items.map((it) => (
            <li key={it.talent.id} className="flex flex-wrap items-center gap-x-1.5">
              <span className="text-zinc-300">{it.talent.name}</span>
              {it.npToTarget === 0 ? (
                <span className="text-[11px] text-emerald-400">Maxed</span>
              ) : (
                <>
                  <span className="tabular-nums">
                    Lv {it.currentLevel}/{it.targetLevel} · {it.npToTarget} NP
                  </span>
                  {it.status === 'held' && (
                    <Badge tone="caution" title={it.heldReason}>
                      Held
                    </Badge>
                  )}
                </>
              )}
              <OnlyVsBadge trait={it.onlyVs} scored={false} />
            </li>
          ))}
        </ul>
      </div>

      <div className="shrink-0 text-right sm:w-20">
        {plan.npRemaining === 0 ? (
          <p className="text-[11px] text-emerald-400">Maxed</p>
        ) : (
          <>
            <p className="text-sm font-semibold tabular-nums text-zinc-100">
              {plan.npRemaining}
              <span className="text-xs font-normal text-zinc-500"> NP</span>
            </p>
            <p className="text-[11px] text-zinc-600">to max all</p>
          </>
        )}
      </div>
    </Row>
  )
}

function CatPlanCard({
  catId,
  getLevel,
  clearedStages,
}: {
  catId: number
  getLevel: (cid: number, tid: number) => number
  clearedStages: Set<string>
}) {
  const cat = cats.find((c) => c.id === catId)!
  const plan = buildCatPlan(cat, (tid) => getLevel(cat.id, tid), clearedStages)
  const icon = cat.forms[2]?.icon ?? cat.forms[cat.forms.length - 1].icon
  const shown = plan.items.filter((i) => i.status !== 'unrated')

  return (
    <Panel className="border-l-2" style={rarityWash(cat.rarity, 0.85)}>
      <div className="mb-3 flex items-center gap-3">
        <CatThumb src={catIconUrl(icon, 96)} rarityColor={RARITY_CSS_VAR[cat.rarity]} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-semibold text-zinc-100">
            {plan.items[0]?.catName ?? cat.forms[0].name}
          </p>
          <p className="text-xs text-zinc-400">
            {plan.npRemaining > 0
              ? `${plan.npRemaining.toLocaleString()} NP to recommended build`
              : 'Recommended build complete'}
          </p>
        </div>
        <span className="shrink-0 text-base font-semibold tabular-nums text-zinc-100">
          {Math.round(plan.pct)}%
        </span>
      </div>
      <div className="space-y-1.5">
        {shown.map((it) => (
          <div key={`${it.isUltra}-${it.talent.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <ScoreBadge item={it} />
            <TierBadge tier={it.tier} />
            <span className="min-w-0 flex-1 truncate text-zinc-300">{it.talent.name}</span>
            <OnlyVsBadge trait={it.onlyVs} />
            {it.status === 'held' && (
              <Badge tone="caution" title={it.heldReason}>
                Held
              </Badge>
            )}
            {it.status === 'avoid' && <Badge tone="danger">Never</Badge>}
            {it.status === 'done' && <span className="text-[11px] text-emerald-400">Maxed</span>}
            {it.capped && (
              <Badge
                tone="accent"
                title={`The priority list caps this talent at Lv${it.targetLevel}. Further levels are not worth the NP.`}
              >
                Lv{it.targetLevel} only
              </Badge>
            )}
            {it.status === 'queued' && (
              <span className="shrink-0 tabular-nums text-zinc-400">
                Lv {it.currentLevel}/{it.targetLevel} · {it.npToTarget} NP
              </span>
            )}
          </div>
        ))}
      </div>
    </Panel>
  )
}

/** How many queue rows to show before the "show all" expander. */
const QUEUE_PREVIEW = 5

export default function Optimizer() {
  const collection = useUserCats()
  const talents = useUserTalents()
  const stages = useUserStages()

  // Waits for all three, so the queues are worked out once (see Dashboard.tsx).
  const sources = [collection, talents, stages]
  if (sources.some((s) => s.loading)) {
    return <LoadingState>Loading optimizer&hellip;</LoadingState>
  }
  if (sources.some((s) => s.loadError)) return <LoadFailed title="Optimizer" sources={sources} />
  return (
    <LoadedOptimizer rows={collection.rows} getLevel={talents.getLevel} cleared={stages.cleared} />
  )
}

function LoadedOptimizer({
  rows,
  getLevel,
  cleared,
}: {
  rows: ReturnType<typeof useUserCats>['rows']
  getLevel: ReturnType<typeof useUserTalents>['getLevel']
  cleared: ReturnType<typeof useUserStages>['cleared']
}) {
  const [showAllQueue, setShowAllQueue] = useState(false)
  const [showAllUltra, setShowAllUltra] = useState(false)
  const [showAllUnranked, setShowAllUnranked] = useState(false)
  const [showBuilds, setShowBuilds] = useState(false)

  const ownedCats = useMemo(() => cats.filter((c) => rows.get(c.id)?.owned), [rows])
  const queue = useMemo(
    () => buildUpgradeQueue(ownedCats, getLevel, cleared),
    [ownedCats, getLevel, cleared],
  )
  const ultraQueue = useMemo(
    () => buildUltraQueue(ownedCats, getLevel, cleared),
    [ownedCats, getLevel, cleared],
  )
  const unranked = useMemo(
    () => buildUnrankedPlans(ownedCats, getLevel, cleared),
    [ownedCats, getLevel, cleared],
  )
  const planCats = useMemo(() => ownedCats.filter((c) => catHasPriority(c.id)), [ownedCats])

  return (
    <PageStack>
      <PageHeader
        title="Optimizer"
        lead="Where your next NP does the most good, ranked across every cat you own."
      />

      <Explainer summary="Every ranked talent carries the Pin Advisory Team's 0 to 10 score, and the queue orders by that score against the NP it costs to finish, so a near-equal talent that costs a tenth as much comes first.">
        The optimizer ranks where your <span className="font-medium text-zinc-100">NP</span> does
        the most good. Every ranked talent carries the{' '}
        <span className="font-medium text-zinc-100">Pin Advisory Team</span>&rsquo;s{' '}
        <span className="font-medium text-zinc-100">0 to 10 score</span>, and the queue orders by
        that score against the NP it costs to finish, so a near-equal talent that costs a tenth as
        much comes first instead of being buried under a whole tier. Talents that only work against
        one enemy type are marked{' '}
        <span className="text-rarity-super">trait&nbsp;only</span>, contested ones{' '}
        <span className="text-amber-300">contested</span>. It never suggests a{' '}
        <span className="text-red-300">Do Not Unlock</span> talent, and{' '}
        <span className="text-amber-300">holds</span> resist talents (Curse, Freeze, Slow, Toxic,
        Surge, Relic) until the Stages tab confirms you actually face those threats. Ultra Talents
        are ranked separately below, because they are gated behind Lv.60, not just NP.
      </Explainer>

      {/* Upgrade-next queue */}
      <section aria-labelledby="upgrade-next" data-tour="upgrade-next">
        <SectionHeading id="upgrade-next" meta={queue.length > 0 ? `${queue.length} queued` : undefined}>
          Upgrade next
        </SectionHeading>
        {queue.length === 0 ? (
          <EmptyState>
            {ownedCats.length === 0
              ? 'Mark some cats owned in the Collection tab to get recommendations.'
              : planCats.length === 0
                ? `None of your owned cats have community talent scores. The source is ${talentPriorityData.sourceVersion}, so cats released after it aren't rated.${unranked.length > 0 ? ' Their talents are listed under Unranked cats below.' : ''}`
                : 'Every recommended talent is already maxed or held. Nice.'}
          </EmptyState>
        ) : (
          <>
            <div className="space-y-1.5">
              <Growing
                items={showAllQueue ? queue : queue.slice(0, QUEUE_PREVIEW)}
                first={QUEUE_PREVIEW}
                itemKey={(item) => `${item.catId}-${item.isUltra}-${item.talent.id}`}
              >
                {(item, i) => <QueueRow item={item} rank={i + 1} />}
              </Growing>
            </div>
            {queue.length > QUEUE_PREVIEW && (
              <ShowMoreButton
                hidden={queue.length - QUEUE_PREVIEW}
                expanded={showAllQueue}
                onToggle={() => setShowAllQueue((v) => !v)}
              />
            )}
          </>
        )}
      </section>

      {/* Ultra Talents, a separate decision: Lv.60 gated, and the community
          score list predates them entirely, so they rank on tier movement. */}
      {ultraQueue.length > 0 && (
        <section aria-labelledby="ultra-talents">
          <SectionHeading id="ultra-talents" meta={`${ultraQueue.length} cats`}>
            Ultra Talents
          </SectionHeading>
          <p className="mb-3 max-w-3xl text-sm leading-relaxed text-zinc-500">
            Separate from the queue above: these need the unit at{' '}
            <span className="text-zinc-200">Lv.60</span> (Ultra Form plus Catseyes), not just NP.
            The Pin Advisory scores are from{' '}
            <span className="text-zinc-200">{talentPriorityData.sourceVersion}</span> and predate
            Ultra Talents entirely, so none of them are scored. These rank instead by how far{' '}
            <span className="text-zinc-200">battlecatstierlist.com</span> moves the cat with its
            Ultra Talent, against the NP it costs.
          </p>
          <div className="space-y-1.5">
            <Growing
              items={showAllUltra ? ultraQueue : ultraQueue.slice(0, QUEUE_PREVIEW)}
              first={1}
              step={QUEUE_PREVIEW}
              itemKey={(p) => p.cat.id}
            >
              {(p, i) => <UltraRow plan={p} rank={i + 1} />}
            </Growing>
          </div>
          {ultraQueue.length > QUEUE_PREVIEW && (
            <ShowMoreButton
              hidden={ultraQueue.length - QUEUE_PREVIEW}
              expanded={showAllUltra}
              onToggle={() => setShowAllUltra((v) => !v)}
            />
          )}
        </section>
      )}

      {/* Owned cats the score list predates. Listed so they don't silently
          vanish, but never ranked: there is no score to rank them by. */}
      {unranked.length > 0 && (
        <section aria-labelledby="unranked-cats" data-tour="unranked-cats">
          <SectionHeading
            id="unranked-cats"
            meta={`${unranked.length} cat${unranked.length === 1 ? '' : 's'}`}
          >
            Unranked cats
          </SectionHeading>
          <p className="mb-3 max-w-3xl text-sm leading-relaxed text-zinc-500">
            You own these and they have talents, but the Pin Advisory scores are from{' '}
            <span className="text-zinc-200">{talentPriorityData.sourceVersion}</span> and don&rsquo;t
            cover them. They&rsquo;re in alphabetical order, with maxed cats last, so the order says
            nothing about which is worth the NP.
          </p>
          <div className="space-y-1.5">
            <Growing
              items={showAllUnranked ? unranked : unranked.slice(0, QUEUE_PREVIEW)}
              first={1}
              step={QUEUE_PREVIEW}
              itemKey={(p) => p.cat.id}
            >
              {(p) => <UnrankedRow plan={p} />}
            </Growing>
          </div>
          {unranked.length > QUEUE_PREVIEW && (
            <ShowMoreButton
              hidden={unranked.length - QUEUE_PREVIEW}
              expanded={showAllUnranked}
              onToggle={() => setShowAllUnranked((v) => !v)}
            />
          )}
        </section>
      )}

      <NpCalculator />

      {/* Per-cat recommended builds. Reference rather than a decision, one row
          per owned scored cat is easily a hundred cards, so it stays folded
          until asked for. */}
      {planCats.length > 0 && (
        <section aria-labelledby="builds">
          <SectionHeading
            id="builds"
            meta={`${planCats.length} cats`}
            action={
              <GhostButton onClick={() => setShowBuilds((v) => !v)} aria-expanded={showBuilds}>
                {showBuilds ? 'Hide builds' : 'Show builds'}
                <ChevronDown
                  size={13}
                  className={`transition-transform ${showBuilds ? 'rotate-180' : ''}`}
                />
              </GhostButton>
            }
          >
            Recommended builds
          </SectionHeading>
          {showBuilds && (
            <div className="reveal grid grid-cols-1 gap-3 md:grid-cols-2">
              <Growing items={planCats} first={6} itemKey={(c) => c.id}>
                {(c) => <CatPlanCard catId={c.id} getLevel={getLevel} clearedStages={cleared} />}
              </Growing>
            </div>
          )}
        </section>
      )}

      <Footnote>
        Ranked by the Pin Advisory Team&rsquo;s 0&ndash;10 talent scores against NP cost ·{' '}
        {talentPriorityData.talentsScored} talents over {talentPriorityData.catsCovered} of{' '}
        {talentPriorityData.catsWithTalents} cats · source {talentPriorityData.sourceVersion}, so
        cats without scores are listed separately, unranked
      </Footnote>
    </PageStack>
  )
}
