import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  catById,
  catIconUrl,
  cats,
  combos,
  COMBO_SIZE_RANK,
  evolutionFor,
  materialById,
  RARITY_CSS_VAR,
  rarityGradient,
  RARITY_LABEL,
  RARITY_ORDER,
  trackedSubChapterTotal,
  countTrackedClears,
  talentCompletion,
} from '../data/loader'
import { buildUpgradeQueue, THREAT_CHECKPOINTS } from '../lib/optimizer'
import { comboStatus } from '../lib/combos'
import { useUserCats } from '../hooks/useUserCats'
import { useUserTalents } from '../hooks/useUserTalents'
import { useUserStages } from '../hooks/useUserStages'
import { useUserMaterials } from '../hooks/useUserMaterials'
import { useAuth } from '../lib/auth'
import { useTour } from '../lib/tour'
import type { CatData } from '../data/types'
import { ArrowRight } from '../components/icons'
import PatchNotes from '../components/PatchNotes'
import {
  Badge,
  CatThumb,
  EmptyState,
  LoadFailed,
  LoadingState,
  Meter,
  PageHeader,
  PageStack,
  Panel,
  Row,
  SectionHeading,
  Stat,
} from '../components/ui'

/**
 * One of the three "what should I do next" cards. These are the page's actual
 * job, the stat tiles are context, and the rarity breakdown below is
 * reference, so they get the widest measure and the strongest heading.
 */
function ActionCard({
  title,
  action,
  to,
  children,
}: {
  title: string
  action: string
  to: string
  children: React.ReactNode
}) {
  return (
    <Panel className="flex flex-col">
      <SectionHeading
        action={
          <Link
            to={to}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-zinc-500 transition hover:text-accent"
          >
            {action}
            <ArrowRight size={12} />
          </Link>
        }
      >
        {title}
      </SectionHeading>
      <div className="flex-1">{children}</div>
    </Panel>
  )
}

export default function Dashboard() {
  const collection = useUserCats()
  const talents = useUserTalents()
  const stages = useUserStages()
  const materials = useUserMaterials()

  // The tables arrive one by one. Waiting here means the page is worked out
  // once, when it has them all, instead of again for each.
  const sources = [collection, talents, stages, materials]
  if (sources.some((s) => s.loading)) {
    return <LoadingState>Loading your dashboard&hellip;</LoadingState>
  }
  if (sources.some((s) => s.loadError)) return <LoadFailed title="Dashboard" sources={sources} />
  return (
    <LoadedDashboard
      rows={collection.rows}
      getLevel={talents.getLevel}
      cleared={stages.cleared}
      getQuantity={materials.getQuantity}
    />
  )
}

function LoadedDashboard({
  rows,
  getLevel,
  cleared,
  getQuantity,
}: {
  rows: ReturnType<typeof useUserCats>['rows']
  getLevel: ReturnType<typeof useUserTalents>['getLevel']
  cleared: ReturnType<typeof useUserStages>['cleared']
  getQuantity: ReturnType<typeof useUserMaterials>['getQuantity']
}) {
  const { session, demo } = useAuth()
  const { offerTour } = useTour()

  const firstName = (
    (session?.user.user_metadata.full_name as string | undefined) ??
    (session?.user.user_metadata.name as string | undefined) ??
    'Commander'
  ).split(' ')[0]

  const ownedCats = useMemo(() => cats.filter((c) => rows.get(c.id)?.owned), [rows])

  const collection = useMemo(() => {
    const per = RARITY_ORDER.map((r) => {
      const all = cats.filter((c) => c.rarity === r)
      const owned = all.filter((c) => rows.get(c.id)?.owned).length
      return { rarity: r, owned, total: all.length }
    })
    return { per, owned: ownedCats.length, total: cats.length }
  }, [rows, ownedCats])

  // Talent progress is only meaningful across cats you own that have talents.
  const talents = useMemo(() => {
    let current = 0
    let max = 0
    let catsWith = 0
    for (const cat of ownedCats) {
      const c = talentCompletion(cat.id, (tid) => getLevel(cat.id, tid))
      if (!c) continue
      catsWith++
      current += c.current
      max += c.max
    }
    return { current, max, catsWith, pct: max ? (current / max) * 100 : 0 }
  }, [ownedCats, getLevel])

  const stages = useMemo(() => {
    // Discontinued sub-chapters are listed on the Stages tab but can't be
    // cleared any more, so they sit outside the total (and the count).
    const total = trackedSubChapterTotal
    const held = Object.entries(THREAT_CHECKPOINTS).filter(([, cp]) => !cleared.has(cp.stageId))
    return { done: countTrackedClears(cleared), total, heldThreats: held.map(([t]) => t) }
  }, [cleared])

  const queue = useMemo(
    () => buildUpgradeQueue(ownedCats, getLevel, cleared).slice(0, 4),
    [ownedCats, getLevel, cleared],
  )

  const comboInfo = useMemo(() => {
    const statuses = combos.map((c) => comboStatus(c, (id) => rows.get(id)))
    const formable = statuses.filter((s) => s.formable).length
    const next = statuses
      .filter((s) => !s.formable && s.missingCount <= 2)
      .sort(
        (a, b) =>
          a.missingCount - b.missingCount ||
          // Ties stay in name order, which is how the data comes.
          (COMBO_SIZE_RANK[b.combo.size] ?? 0) - (COMBO_SIZE_RANK[a.combo.size] ?? 0),
      )
      .slice(0, 3)
    return { formable, total: combos.length, next }
  }, [rows])

  // Owned cats whose next evolution has a known recipe: ready now, or short by what.
  const evolutions = useMemo(() => {
    const ready: { cat: CatData; label: string }[] = []
    const short: { cat: CatData; label: string; missing: { name: string; short: number }[] }[] = []
    for (const cat of ownedCats) {
      const row = rows.get(cat.id)!
      const evo = evolutionFor(cat.id)
      if (!evo) continue
      let recipe = null
      let label = ''
      if (row.form < 2 && evo.trueForm && cat.forms.length > 2) {
        recipe = evo.trueForm
        label = 'True Form'
      } else if (row.form === 2 && evo.ultraForm && cat.forms.length > 3) {
        recipe = evo.ultraForm
        label = 'Ultra Form'
      }
      if (!recipe) continue
      const missing = recipe
        .map((r) => ({
          name: materialById.get(r.materialId)?.name ?? r.materialId,
          short: Math.max(0, r.count - getQuantity(r.materialId)),
        }))
        .filter((m) => m.short > 0)
      if (missing.length === 0) ready.push({ cat, label })
      else short.push({ cat, label, missing })
    }
    short.sort(
      (a, b) =>
        a.missing.reduce((n, m) => n + m.short, 0) - b.missing.reduce((n, m) => n + m.short, 0),
    )
    return { ready, short: short.slice(0, 3) }
  }, [ownedCats, rows, getQuantity])

  // Once per browser, for people who are new here: demo visitors, and accounts
  // with no cats yet. A failed load also looks empty, but never gets here.
  const isNew = demo || ownedCats.length === 0
  useEffect(() => {
    if (isNew) offerTour('welcome')
  }, [isNew, offerTour])

  const bestIcon = (cat: CatData) => cat.forms[cat.forms.length - 1].icon

  return (
    <PageStack>
      <PageHeader
        title={`Welcome back, ${firstName}.`}
        lead={
          ownedCats.length === 0
            ? 'Start by marking the cats you own in the Collection tab. Every recommendation here builds on that.'
            : `${ownedCats.length} cats tracked. Here's where your next NP, cat and material should go.`
        }
      />

      {/* The decisions. Leads the page, because this is the only part that
          answers "so what do I do". Under the patch notes it sat a screen and a
          half down. */}
      <section aria-labelledby="do-next" data-tour="do-next">
        <SectionHeading id="do-next" meta="three decisions your data already answers">
          Do this next
        </SectionHeading>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <ActionCard title="Upgrade next" action="Optimizer" to="/optimizer">
            {queue.length === 0 ? (
              <EmptyState compact>
                {ownedCats.length === 0
                  ? 'Mark cats owned to get NP recommendations.'
                  : 'Nothing queued. Every recommended talent is maxed or held.'}
              </EmptyState>
            ) : (
              <ol className="space-y-1.5">
                {queue.map((item) => {
                  const cat = catById.get(item.catId)
                  return (
                    // Same rarity wash as the Optimizer's queue (July look,
                    // restored 2026-12-12), a touch lighter for the denser card.
                    <Row
                      key={`${item.catId}-${item.isUltra}-${item.talent.id}`}
                      boxed
                      className="flex items-center gap-2.5 border border-l-2 border-white/[0.06] px-2.5 py-2"
                      style={{
                        backgroundImage: rarityGradient(item.rarity, 0.8),
                        borderLeftColor: RARITY_CSS_VAR[item.rarity],
                      }}
                    >
                      {cat && (
                        <CatThumb
                          src={catIconUrl(bestIcon(cat), 96)}
                          rarityColor={RARITY_CSS_VAR[item.rarity]}
                          size={32}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-[13px] font-semibold text-zinc-200">
                          {item.talent.name}
                        </p>
                        <p className="truncate text-xs text-zinc-400">{item.catName}</p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-200">
                        {item.npToNext}
                        <span className="font-normal text-zinc-600"> NP</span>
                      </span>
                    </Row>
                  )
                })}
              </ol>
            )}
          </ActionCard>

          <ActionCard title="Complete next combo" action="Combos" to="/combos">
            {comboInfo.next.length === 0 ? (
              <EmptyState compact>
                {comboInfo.formable > 0
                  ? 'No combos are within two cats right now.'
                  : 'Mark cats owned to see which combos you can form.'}
              </EmptyState>
            ) : (
              <ul className="space-y-1.5">
                {comboInfo.next.map((s) => (
                  <Row key={s.combo.name} className="px-2.5 py-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-display text-[13px] font-semibold text-zinc-200">
                        {s.combo.name}
                      </span>
                      <Badge tone="caution">{s.missingCount} away</Badge>
                    </div>
                    <p className="truncate text-xs text-zinc-500">
                      {s.combo.buff} · {s.combo.size}
                    </p>
                    <div className="mt-1.5 flex gap-1">
                      {s.slots.map((slot) => {
                        const c = catById.get(slot.catId)
                        if (!c) return null
                        return (
                          <img
                            key={slot.catId}
                            src={catIconUrl(
                              c.forms[Math.min(slot.form, c.forms.length - 1)].icon,
                              64,
                            )}
                            alt={c.forms[0].name}
                            title={`${c.forms[0].name}: ${
                              slot.status === 'have'
                                ? 'ready'
                                : slot.status === 'wrongForm'
                                  ? 'needs a higher form'
                                  : 'not owned'
                            }`}
                            loading="lazy"
                            className={`sprite h-6 w-6 rounded-md object-contain ${
                              slot.status === 'have'
                                ? 'bg-emerald-950/40 ring-1 ring-emerald-500/60'
                                : slot.status === 'wrongForm'
                                  ? 'bg-amber-950/40 opacity-70 ring-1 ring-amber-500/60'
                                  : 'bg-zinc-900 opacity-40 grayscale'
                            }`}
                          />
                        )
                      })}
                    </div>
                  </Row>
                ))}
              </ul>
            )}
          </ActionCard>

          <ActionCard title="Evolve next" action="Materials" to="/materials">
            {evolutions.ready.length === 0 && evolutions.short.length === 0 ? (
              <EmptyState compact>No pending evolutions with a known recipe.</EmptyState>
            ) : (
              <div className="space-y-1.5">
                {evolutions.ready.length > 0 && (
                  <div className="rounded-xl bg-emerald-500/10 px-2.5 py-2 ring-1 ring-inset ring-emerald-500/25">
                    <p className="text-[13px] font-medium text-emerald-300">
                      {evolutions.ready.length} ready to evolve now
                    </p>
                    <p className="truncate text-xs text-emerald-200/70">
                      {evolutions.ready
                        .slice(0, 3)
                        .map((r) => r.cat.forms[0].name)
                        .join(', ')}
                      {evolutions.ready.length > 3 && ` +${evolutions.ready.length - 3} more`}
                    </p>
                  </div>
                )}
                {evolutions.short.map((s) => (
                  <Row key={s.cat.id} className="flex items-center gap-2.5 px-2.5 py-2">
                    <CatThumb
                      src={catIconUrl(bestIcon(s.cat), 96)}
                      rarityColor={RARITY_CSS_VAR[s.cat.rarity]}
                      size={32}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-[13px] font-semibold text-zinc-200">
                        {s.cat.forms[0].name}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {s.label} · need {s.missing.map((m) => `${m.short} ${m.name}`).join(', ')}
                      </p>
                    </div>
                  </Row>
                ))}
              </div>
            )}
          </ActionCard>
        </div>
      </section>

      {/* What changed on the site this patch. Opens for a patch you haven't
          seen, folds to one line once hidden. */}
      <PatchNotes />

      {/* Context: where you stand, four numbers. */}
      <section aria-label="Progress at a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Collection"
          value={`${Math.round((collection.owned / collection.total) * 100)}%`}
          meta={`${collection.owned} of ${collection.total} cats`}
          pct={(collection.owned / collection.total) * 100}
          to="/collection"
        />
        <Stat
          label="Talents"
          value={`${Math.round(talents.pct)}%`}
          meta={
            talents.max > 0
              ? `${talents.current} of ${talents.max} levels · ${talents.catsWith} cats`
              : 'No talented cats owned'
          }
          pct={talents.pct}
          color="var(--color-fuchsia-500)"
          to="/talents"
        />
        <Stat
          label="Stages"
          value={`${Math.round((stages.done / stages.total) * 100)}%`}
          meta={`${stages.done} of ${stages.total} sub-chapters`}
          pct={(stages.done / stages.total) * 100}
          color="var(--color-emerald-500)"
          to="/stages"
        />
        <Stat
          label="Combos"
          value={`${comboInfo.formable}`}
          meta={`of ${comboInfo.total} formable now`}
          pct={(comboInfo.formable / comboInfo.total) * 100}
          color="var(--color-amber-500)"
          to="/combos"
        />
      </section>

      {/* Reference: the shape of the collection, once you want detail. */}
      <Panel>
        <SectionHeading
          meta={`${collection.owned} of ${collection.total}`}
          action={
            <Link
              to="/collection"
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 transition hover:text-accent"
            >
              Open Collection
              <ArrowRight size={12} />
            </Link>
          }
        >
          Collection by rarity
        </SectionHeading>
        <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {collection.per.map((p) => (
            <div key={p.rarity}>
              <div className="flex items-baseline justify-between gap-1">
                <span
                  className="truncate text-xs font-medium"
                  style={{ color: RARITY_CSS_VAR[p.rarity] }}
                >
                  {RARITY_LABEL[p.rarity]}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                  {p.owned}/{p.total}
                </span>
              </div>
              <Meter
                pct={p.total ? (p.owned / p.total) * 100 : 0}
                color={RARITY_CSS_VAR[p.rarity]}
                className="mt-1.5 h-1"
              />
            </div>
          ))}
        </div>
      </Panel>

      {stages.heldThreats.length > 0 && (
        <Panel>
          <SectionHeading>Resist talents on hold</SectionHeading>
          <p className="text-sm leading-relaxed text-zinc-400">
            The Optimizer is holding{' '}
            <span className="capitalize text-amber-300">{stages.heldThreats.join(', ')}</span>{' '}
            resist{stages.heldThreats.length === 1 ? '' : 's'} until your{' '}
            <Link to="/stages" className="text-zinc-200 underline underline-offset-2">
              stage progress
            </Link>{' '}
            shows you actually face {stages.heldThreats.length === 1 ? 'it' : 'them'}.
          </p>
        </Panel>
      )}
    </PageStack>
  )
}
