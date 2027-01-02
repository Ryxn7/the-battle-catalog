import { useEffect, useMemo, useState } from 'react'
import {
  catById,
  catIconUrl,
  cats,
  enemyById,
  enemyIconUrl,
  loadRestOfStrategy,
  loadStrategy,
  stageEnemyInfo,
  strategyNow,
  traitColor,
  traitLabel,
} from '../data/loader'
import { wikiCdnUrl } from '../lib/wikiCdn'
import { recommendForLevel } from '../lib/loadout'
import type { UserCat } from '../hooks/useUserCats'
import type { CatData, StageSubChapter, StrategyStage, StrategyUnit } from '../data/types'
import { Badge, Disclosure, Row, SectionHeading, SyncError } from './ui'
import { Close, ExternalLink } from './icons'

/** Highest released form, matches the form catAbilities.json describes. */
const bestIcon = (cat: CatData) => cat.forms[cat.forms.length - 1].icon

const WIKI = 'https://battlecats.miraheze.org/wiki/'

/**
 * Enemy shown the way players actually recognize it: art first, name as caption,
 * with a graceful fall-back to a name plate if the CDN has no icon. A boss gets
 * a warm ring + marker so it reads apart from the trash mobs it spawns with.
 */
function EnemyThumb({
  id,
  boss,
  mag,
  size = 44,
}: {
  id: number
  boss?: boolean
  mag?: string | null
  size?: number
}) {
  const enemy = enemyById(id)
  const [failed, setFailed] = useState(false)
  const name = enemy?.name ?? `Enemy ${id}`
  const title = `${name}${enemy?.traits.length ? ': ' + enemy.traits.map(traitLabel).join(', ') : ''}${
    mag ? ` · ${mag} strength` : ''
  }`

  return (
    <div className="flex w-full flex-col items-center gap-1" title={title}>
      <div
        className={`relative grid place-items-center overflow-hidden rounded-lg ring-1 ${
          boss ? 'bg-amber-500/10 ring-amber-500/50' : 'bg-zinc-800 ring-white/5'
        }`}
        style={{ height: size, width: size }}
      >
        {failed ? (
          <span className="px-0.5 text-center text-[11px] leading-tight text-zinc-400">
            {name.slice(0, 8)}
          </span>
        ) : (
          <img
            src={enemyIconUrl(id)}
            alt={name}
            loading="lazy"
            onError={() => setFailed(true)}
            className="sprite h-full w-full object-contain"
          />
        )}
        {boss && (
          <span className="absolute right-0 top-0 rounded-bl-md bg-amber-500 px-1 text-[11px] font-bold leading-tight text-zinc-950">
            B
          </span>
        )}
      </div>
      <span className="w-full truncate text-center text-[11px] leading-tight text-zinc-400">
        {name}
      </span>
      {/* Traits live in the hover title on desktop; touch has no hover, so on a
          phone they are written out under the name instead, wrapping in full: a
          column is ~52px there, and a cut list hides the trait that decides a pick. */}
      {enemy?.traits.length ? (
        <span className="w-full break-words text-center text-[11px] leading-tight text-zinc-400 sm:hidden">
          {enemy.traits.map(traitLabel).join(', ')}
        </span>
      ) : null}
      {mag && <span className="-mt-0.5 text-[11px] tabular-nums text-zinc-600">{mag}</span>}
    </div>
  )
}

/**
 * One stage in the selector. Deliberately a compact, centered tile rather than a
 * wide art plate: sub-chapters run from 6 stages to Heavenly Tower's 50, and a
 * horizontally-scrolling strip hides the later ones behind a scroll gesture.
 * These wrap instead, so every stage is visible at once. The authentic in-game
 * plate art is shown full-size for the SELECTED stage in the header below.
 */
function StageTile({
  index,
  name,
  selected,
  onSelect,
}: {
  index: number
  name: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      title={name}
      className={`flex min-w-0 flex-col items-center justify-start gap-0.5 rounded-lg px-1.5 py-1.5 text-center ring-1 ring-inset transition ${
        selected
          ? 'bg-accent/15 ring-accent/50'
          : 'bg-zinc-800 ring-white/5 hover:bg-zinc-900 hover:ring-white/10'
      }`}
    >
      <span
        className={`text-[11px] font-bold tabular-nums leading-none ${
          selected ? 'text-accent' : 'text-zinc-500'
        }`}
      >
        {index + 1}
      </span>
      <span
        className={`line-clamp-2 w-full text-[11px] leading-tight ${
          selected ? 'text-zinc-100' : 'text-zinc-400'
        }`}
      >
        {name}
      </span>
    </button>
  )
}

/** The in-game stage-name plate for the selected stage. Hidden if the art 404s. */
function StageBanner({ plate }: { plate: string | null | undefined }) {
  // Remembers WHICH plate failed: one instance serves every stage, so a plain
  // flag hid the plate of every stage picked after one bad load.
  const [failedPlate, setFailedPlate] = useState<string | null>(null)
  if (!plate || failedPlate === plate) return null
  return (
    <img
      src={wikiCdnUrl(plate)}
      alt=""
      loading="lazy"
      onError={() => setFailedPlate(plate)}
      className="h-10 max-w-full object-contain object-left"
    />
  )
}

function UnitRow({ unit, owned, rank }: { unit: StrategyUnit; owned: boolean; rank?: number }) {
  const cat = catById.get(unit.catId)
  if (!cat) return null
  return (
    <Row className="flex items-start gap-3 px-3 py-2.5">
      {rank !== undefined && (
        <span className="w-4 shrink-0 pt-1.5 text-center text-xs font-semibold tabular-nums text-zinc-600">
          {rank}
        </span>
      )}
      <img
        src={catIconUrl(bestIcon(cat), 96)}
        alt=""
        loading="lazy"
        className={`sprite mt-0.5 h-9 w-9 shrink-0 rounded-lg bg-zinc-800 object-contain ${
          owned ? '' : 'opacity-45 grayscale'
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-medium text-zinc-100">{unit.name}</span>
          <Badge tone={owned ? 'success' : 'neutral'}>{owned ? 'owned' : 'missing'}</Badge>
        </div>
        {unit.reason && (
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">{unit.reason}</p>
        )}
      </div>
    </Row>
  )
}

/** Starts the download that opening this sub-chapter will need. */
export const prepareStrategy = (subChapterId: string) => void loadStrategy(subChapterId, 0)

export default function LoadoutPanel({
  sub,
  categoryName,
  rows,
  onClose,
}: {
  sub: StageSubChapter
  categoryName: string
  rows: ReadonlyMap<number, UserCat>
  onClose: () => void
}) {
  const levels = useMemo(() => stageEnemyInfo(sub.id)?.levels ?? [], [sub.id])
  const [selected, setSelected] = useState(0)
  // What is here already shows at once; the rest answers under its own key.
  const [fetched, setFetched] = useState<{ of: string; stage: StrategyStage | null | 'failed' } | null>(null)
  const key = `${sub.id}/${selected}`
  const known = strategyNow(sub.id, selected)
  const answer = known === undefined && fetched?.of === key ? fetched.stage : known
  const loading = answer === undefined
  const failed = answer === 'failed'
  const stage = failed ? null : answer
  const [attempt, setAttempt] = useState(0)

  const ownedCats = useMemo(() => cats.filter((c) => rows.get(c.id)?.owned), [rows])
  const ownedIds = useMemo(() => new Set(ownedCats.map((c) => c.id)), [ownedCats])

  useEffect(() => {
    let live = true
    void loadStrategy(sub.id, selected).then((s) => {
      if (!live) return
      setFetched({ of: `${sub.id}/${selected}`, stage: s })
      if (s !== 'failed') void loadRestOfStrategy(sub.id)
    })
    return () => {
      live = false
    }
  }, [sub.id, selected, attempt])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const level = levels[selected]

  // Our own enemy ids are the verified BCData join; the wiki supplies strength
  // multipliers. Match them up by id so we get reliable art AND the magnification.
  const magById = useMemo(() => {
    const m = new Map<number, string>()
    for (const e of stage?.enemies ?? []) {
      if (e.id == null || !e.mag) continue
      // One enemy can come at several strengths, e.g. as the boss and again later.
      const others = m.get(e.id)?.split(' / ') ?? []
      if (!others.includes(e.mag)) m.set(e.id, [...others, e.mag].join(' / '))
    }
    return m
  }, [stage])

  const wikiBossIds = useMemo(() => {
    const s = new Set<number>()
    for (const e of stage?.enemies ?? []) if (e.boss && e.id != null) s.add(e.id)
    return s
  }, [stage])

  const ordered = useMemo(() => {
    if (!level) return []
    const bossSet = new Set([...level.bosses, ...wikiBossIds])
    return [...new Set(level.enemies)].sort(
      (a, b) => Number(bossSet.has(b)) - Number(bossSet.has(a)),
    )
  }, [level, wikiBossIds])

  const bossSet = useMemo(
    () => new Set([...(level?.bosses ?? []), ...wikiBossIds]),
    [level, wikiBossIds],
  )

  // Trait-based picks, scoped to THIS level only.
  const own = useMemo(
    () => (level ? recommendForLevel(level.enemies, level.bosses, ownedCats, 6) : null),
    [level, ownedCats],
  )

  // Wiki units, de-duplicated: explicit recommendations first (they carry a
  // reason), then units merely linked in the prose.
  const wikiUnits = useMemo(() => {
    if (!stage) return []
    const seen = new Set(stage.recommended.map((u) => u.catId))
    return [...stage.recommended, ...stage.mentioned.filter((u) => !seen.has(u.catId))]
  }, [stage])

  const meta = [stage?.difficulty, stage?.energy && `${stage.energy} energy`, stage?.castleHp, stage?.xp]
    .filter(Boolean)
    .join(' · ')

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-start sm:p-8"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Stages in ${sub.name}`}
    >
      {/* On a phone this is a full-height sheet with its own scrolling body, so
          the stage selector and the close button stay put while you read. The
          old panel scrolled the whole overlay, which meant losing the stage
          picker the moment you started reading the strategy. */}
      <div
        className="reveal flex h-full w-full max-w-3xl flex-col overflow-hidden bg-zinc-900 sm:h-auto sm:max-h-[calc(100dvh-4rem)] sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="pad-safe-top flex shrink-0 items-start gap-3 border-b border-white/5 px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
              {categoryName}
            </p>
            <h2 className="mt-0.5 truncate text-lg font-semibold tracking-tight text-zinc-100">
              {sub.name}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-lg p-2 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-100"
          >
            <Close size={16} />
          </button>
        </header>

        {levels.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">
            No stage data for this sub-chapter yet.
          </div>
        ) : (
          <>
            {/* Stage selector, every stage visible at once, no sideways scrolling.
                Only very long towers (50 floors) get a capped height, and then it
                scrolls vertically, which is far less fiddly than horizontally. */}
            <div className="shrink-0 border-b border-white/5 bg-zinc-800 px-4 py-3">
              <div
                className={`grid grid-cols-[repeat(auto-fill,minmax(74px,1fr))] gap-1.5 ${
                  levels.length > 24
                    ? 'max-h-28 overflow-y-auto pr-1 sm:max-h-40'
                    : levels.length > 8
                      ? // Phones: a 13-24 stage grid ran ~6 rows and left the
                        // strategy a sliver. Cap it there and scroll the rest.
                        'max-h-28 overflow-y-auto pr-1 sm:max-h-none sm:overflow-visible sm:pr-0'
                      : ''
                }`}
              >
                {levels.map((lvl, i) => (
                  <StageTile
                    key={`${lvl.name}-${i}`}
                    index={i}
                    name={lvl.name}
                    selected={i === selected}
                    onSelect={() => setSelected(i)}
                  />
                ))}
              </div>
            </div>

            <div className="pad-safe-bottom min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5">
              {/* Selected stage header, the in-game name plate leads, the way the
                  stage announces itself when you tap it on the map. */}
              <div>
                <StageBanner plate={stage?.plate} />
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-zinc-600">
                    {selected + 1}/{levels.length}
                  </span>
                  <h3 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight text-zinc-100">
                    {stage?.name ?? level?.name}
                  </h3>
                </div>
                {meta && <p className="mt-1 text-xs text-zinc-500">{meta}</p>}
              </div>

              {/* Enemies in THIS stage */}
              <section>
                <SectionHeading meta={`${ordered.length} ${ordered.length === 1 ? 'type' : 'types'}`}>
                  Enemies here
                </SectionHeading>
                <Row className="grid grid-cols-5 gap-x-2 gap-y-3 p-3.5 sm:grid-cols-8">
                  {ordered.map((id) => (
                    <EnemyThumb
                      key={id}
                      id={id}
                      boss={bossSet.has(id)}
                      mag={magById.get(id) ?? null}
                    />
                  ))}
                </Row>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                  Bosses (<span className="font-semibold text-amber-400">B</span>) first; the
                  percentage is that enemy&rsquo;s strength multiplier in this stage.{' '}
                  <span className="hidden sm:inline">Hover for traits.</span>
                  <span className="sm:hidden">Traits are listed under each name.</span>
                </p>
              </section>

              {/* Wiki strategy, the community's actual answer for this stage. */}
              {loading ? (
                <p className="py-4 text-center text-sm text-zinc-600">Loading strategy…</p>
              ) : failed ? (
                <SyncError
                  message="The strategy for this stage didn’t load. Check your connection."
                  onRetry={() => {
                    setFetched(null)
                    setAttempt((n) => n + 1)
                  }}
                />
              ) : stage?.strategy || wikiUnits.length > 0 ? (
                <>
                  {stage?.strategy && (
                    <section>
                      <SectionHeading meta="from the wiki community">Strategy</SectionHeading>
                      <p className="rounded-xl bg-zinc-800 p-4 text-sm leading-relaxed text-zinc-300">
                        {stage.strategy}
                      </p>
                    </section>
                  )}

                  {wikiUnits.length > 0 && (
                    <section>
                      <SectionHeading meta="named by the wiki">Units for this stage</SectionHeading>
                      <ul className="space-y-1.5">
                        {wikiUnits.map((u) => (
                          <UnitRow key={u.catId} unit={u} owned={ownedIds.has(u.catId)} />
                        ))}
                      </ul>
                    </section>
                  )}

                  {stage?.battleground && stage.battleground.length > 0 && (
                    <Disclosure summary="Spawn timings" meta={`${stage.battleground.length} lines`}>
                      <ul className="space-y-1.5">
                        {stage.battleground.map((b, i) => (
                          <li key={i} className="text-xs leading-relaxed text-zinc-500">
                            • {b}
                          </li>
                        ))}
                      </ul>
                    </Disclosure>
                  )}
                </>
              ) : (
                <p className="rounded-xl bg-zinc-800 p-4 text-xs leading-relaxed text-zinc-500">
                  No wiki strategy for this stage yet. Main Story, Towers and Dojo stages don&rsquo;t
                  have individual pages, so the trait-based picks below are all we can offer here.
                  They judge kit coverage only, not range or attack speed.
                </p>
              )}

              {/* Our own collection-aware picks, for THIS stage only. Folded away
                  by default: it is explicitly the weaker of the two answers, so
                  it should not sit at the same weight as the wiki's. */}
              {own && own.picks.length > 0 && (
                <Disclosure
                  summary="Also in your collection"
                  meta={`${own.picks.length} by trait coverage`}
                >
                  <ol className="space-y-1.5">
                    {own.picks.map((p, i) => {
                      const cat = catById.get(p.catId)
                      if (!cat) return null
                      return (
                        <Row key={p.catId} className="flex items-start gap-3 px-3 py-2.5">
                          <span className="w-4 shrink-0 pt-1.5 text-center text-xs font-semibold tabular-nums text-zinc-600">
                            {i + 1}
                          </span>
                          <img
                            src={catIconUrl(bestIcon(cat), 96)}
                            alt=""
                            loading="lazy"
                            className="sprite mt-0.5 h-9 w-9 shrink-0 rounded-lg bg-zinc-800 object-contain"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="truncate text-sm font-medium text-zinc-100">
                                {p.catName}
                              </span>
                              {p.matchedTraits.map((t) => (
                                <span
                                  key={t}
                                  className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                                  style={{
                                    color: traitColor(t),
                                    backgroundColor: `${traitColor(t)}1f`,
                                  }}
                                >
                                  {traitLabel(t)}
                                </span>
                              ))}
                            </div>
                            {p.reasons.map((r) => (
                              <p key={r} className="truncate text-xs text-zinc-500">
                                {r}
                              </p>
                            ))}
                          </div>
                        </Row>
                      )
                    })}
                  </ol>
                  <p className="mt-2.5 text-xs leading-relaxed text-zinc-500">
                    This is our own trait-coverage ranking. It reads abilities from each cat&rsquo;s{' '}
                    <span className="text-zinc-400">highest form</span> and knows nothing about
                    range, speed or attack rate, so treat it as a shortlist, not a plan.
                  </p>
                </Disclosure>
              )}

              <p className="border-t border-white/5 pt-4 text-xs leading-relaxed text-zinc-600">
                Strategy and unit picks are written by the{' '}
                <a
                  href={
                    stage?.wikiTitle
                      ? WIKI + encodeURIComponent(stage.wikiTitle)
                      : `${WIKI}Special:Search`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-400 underline underline-offset-2 transition hover:text-zinc-200"
                >
                  Battle Cats Wiki
                  <ExternalLink size={11} />
                </a>{' '}
                community and shown here unedited.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
