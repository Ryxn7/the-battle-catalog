// Typed loader for versioned static game data. To retarget a new game
// release: re-run `node scripts/fetch-wiki-data.mjs` with the new version,
// then update the two imports below, nothing else in the app changes.
import catsJson from './16.0.0/cats.json'
import metaJson from './16.0.0/meta.json'
import talentsJson from './16.0.0/talents.json'
import ultraTalentsJson from './16.0.0/ultraTalents.json'
import talentPriorityJson from './16.0.0/talentPriority.json'
import materialsJson from './16.0.0/materials.json'
import evolutionsJson from './16.0.0/evolutions.json'
import combosJson from './16.0.0/combos.json'
import stagesJson from './16.0.0/stages.json'
import catAbilitiesJson from './16.0.0/catAbilities.json'
import poolsJson from './16.0.0/pools.json'
import enemiesJson from './16.0.0/enemies.json'
import stageEnemiesJson from './16.0.0/stageEnemies.json'
import tierListJson from './16.0.0/tierList.json'
import { wikiCdnUrl } from '../lib/wikiCdn'
import type {
  CatAbilities,
  CatAbilitiesFile,
  CatData,
  PoolsFile,
  CombosFile,
  ComboData,
  DataMeta,
  EnemiesFile,
  EnemyData,
  EvolutionRecipe,
  EvolutionsFile,
  MaterialData,
  MaterialsFile,
  PriorityTier,
  RarityCode,
  StageCategory,
  StageSubChapter,
  StageEnemiesFile,
  StageEnemyData,
  StagesFile,
  StrategyFile,
  TalentData,
  TalentMap,
  TalentPriorityFile,
  TalentType,
  TierListFile,
  TierPlacement,
  TierRank,
} from './types'

export const cats = catsJson as unknown as CatData[]
export const dataMeta = metaJson as DataMeta

export const catById: ReadonlyMap<number, CatData> = new Map(cats.map((c) => [c.id, c]))

export const talentsByCat = talentsJson as unknown as TalentMap
export const ultraTalentsByCat = ultraTalentsJson as unknown as TalentMap

export const talentsFor = (catId: number): TalentData[] => talentsByCat[String(catId)] ?? []
export const ultraTalentsFor = (catId: number): TalentData[] => ultraTalentsByCat[String(catId)] ?? []
export const hasTalents = (catId: number): boolean =>
  Boolean(talentsByCat[String(catId)] || ultraTalentsByCat[String(catId)])

export const TALENT_TYPE_LABEL: Record<TalentType, string> = {
  offense: 'Offense',
  defense: 'Defense',
  utility: 'Utility',
  resist: 'Resist',
  special: 'Special',
}

/** Muted chip colors per talent type, distinct but subordinate to rarity. */
export const TALENT_TYPE_COLOR: Record<TalentType, string> = {
  offense: '#f87171',
  defense: '#60a5fa',
  utility: '#a3e635',
  resist: '#22d3ee',
  special: '#c084fc',
}

export const materialsData = materialsJson as unknown as MaterialsFile
export const materials: MaterialData[] = materialsData.materials
export const materialById: ReadonlyMap<string, MaterialData> = new Map(
  materials.map((m) => [m.id, m]),
)

export const evolutions = evolutionsJson as unknown as EvolutionsFile
export const evolutionFor = (catId: number): EvolutionRecipe | undefined =>
  evolutions[String(catId)]

export const combosData = combosJson as unknown as CombosFile
export const combos: ComboData[] = combosData.combos

/** Buff size ranked for the "complete next" recommender (bigger = better). */
export const COMBO_SIZE_RANK: Record<string, number> = { Sm: 1, M: 2, L: 3, XL: 4 }

export const stagesData = stagesJson as unknown as StagesFile
export const stageCategories: StageCategory[] = stagesData.categories

/**
 * Every sub-chapter id that is still in the game. Retired ones (PONOS removed
 * them, see `StageSubChapter.retired`) are still LISTED on the Stages tab, but
 * they can't be cleared any more, so they sit outside every total.
 */
export const subChapterIds: ReadonlySet<string> = new Set(
  stageCategories.flatMap((c) => c.subChapters.filter((s) => !s.retired).map((s) => s.id)),
)

/** The denominator for "N of M sub-chapters cleared": active ones only. */
export const trackedSubChapterTotal = subChapterIds.size

/** Sub-chapter by id, retired ones included (for "replaced by X" labels). */
export const subChapterById: ReadonlyMap<string, StageSubChapter> = new Map(
  stageCategories.flatMap((c) => c.subChapters.map((s) => [s.id, s] as const)),
)

/**
 * How many of a user's cleared ids are sub-chapters still in the game. Saved rows
 * outlive the data: PONOS removes content (EN 15.2 retired Growing Yellow to Green,
 * growing_14000-14004) and old ids linger, so `cleared.size` can exceed the
 * total. Count the intersection; never delete the user's rows to fix a number.
 * Retired sub-chapters keep their rows and still SHOW as cleared, faded.
 */
export function countTrackedClears(cleared: ReadonlySet<string>): number {
  let n = 0
  for (const id of cleared) if (subChapterIds.has(id)) n++
  return n
}

export const talentPriorityData = talentPriorityJson as unknown as TalentPriorityFile
export const talentPriorities = talentPriorityData.priorities

/* ── Uber/Legend tier list (xskull, via scripts/fetch-tier-data.mjs) ─────── */

export const tierListData = tierListJson as unknown as TierListFile
export const tierPlacements = tierListData.placements
/** Tier labels best → worst; index === strength rank (lower = stronger). */
export const TIER_LIST_ORDER = tierListData.tierOrder

/** A cat's tier-list placement, or undefined if it isn't on the list. */
export const tierFor = (catId: number): TierPlacement | undefined =>
  tierPlacements[String(catId)]

const tierIndex = (t: TierRank | null): number =>
  t == null ? Number.MAX_SAFE_INTEGER : TIER_LIST_ORDER.indexOf(t)

/** Lower = stronger; returns MAX for cats not on the list (sorts last). */
export const tierRankValue = (t: TierRank | null): number => tierIndex(t)

/**
 * Convex worth of a tier placement, for comparing how far an investment moves a
 * cat. Tier *steps* are not equal: A → S buys far more than E- → D, even though
 * both are "one step". Squaring the distance from the bottom of the list keeps
 * a big jump into low tiers (Coppermine F → A) from outranking a smaller jump
 * into the top ones. Returns 0 for cats that aren't on the list.
 */
export function tierValue(t: TierRank | null): number {
  const i = tierIndex(t)
  if (i === Number.MAX_SAFE_INTEGER || i < 0) return 0
  return (TIER_LIST_ORDER.length - i) ** 2
}

/** How many tier steps apart two placements are (positive = `to` is better). */
export function tierStepsGained(from: TierRank | null, to: TierRank | null): number {
  if (from == null || to == null) return 0
  const [a, b] = [tierIndex(from), tierIndex(to)]
  if (a === Number.MAX_SAFE_INTEGER || b === Number.MAX_SAFE_INTEGER) return 0
  return a - b
}

/** Top-of-list tiers that justify spending a Platinum/Legend Ticket (SSS/SS/S+). */
export const TICKET_WORTHY_TIERS: ReadonlySet<TierRank> = new Set<TierRank>([
  'SSS',
  'SS',
  'S+',
])

/**
 * Whether a cat is worth a scarce ticket. `useBest` counts its Ultra Form /
 * Talent ceiling; the default judges the base gacha form you actually pull.
 */
export function isTicketWorthy(catId: number, useBest = false): boolean {
  const p = tierFor(catId)
  if (!p) return false
  const t = useBest ? p.best : p.base
  return t != null && TICKET_WORTHY_TIERS.has(t)
}

/** Cool-neon tier colors, harmonized with the HUD theme (SSS→F fades out). */
export const TIER_LIST_COLOR: Record<TierRank, string> = {
  SSS: '#f562c6', SS: '#c471f5', 'S+': '#9d7bff', S: '#7c85ff', 'S-': '#6a90f5',
  'A+': '#38c4f7', A: '#39d0e6', 'A-': '#35d6c3',
  'B+': '#3ddba0', B: '#5bd97a', 'B-': '#8fd45f',
  'C+': '#c3cf54', C: '#e0c24d', 'C-': '#eaad47',
  'D+': '#e89642', D: '#e07f4a', 'D-': '#d66b57',
  'E+': '#b96b6b', E: '#9b6b7f', 'E-': '#7f6b8f',
  'F+': '#6b6f8f', F: '#5f6480', 'F-': '#565b73',
}

export const catHasPriority = (catId: number): boolean =>
  Boolean(talentPriorities[String(catId)])

/** Priority tier for a specific talent of a cat, or null if not curated yet. */
export function talentTier(catId: number, talentName: string): PriorityTier | null {
  return talentPriorities[String(catId)]?.tiers[talentName] ?? null
}

/**
 * Level ceiling the priority list puts on a talent (its "[Lv1 Only]" style
 * notes), or null to take it to max. Stops the optimizer recommending NP the
 * community list explicitly says not to spend.
 */
export function talentCap(catId: number, talentName: string): number | null {
  return talentPriorities[String(catId)]?.caps?.[talentName] ?? null
}

/**
 * Talent names the source bundles with "<&>" for this cat, only worth
 * unlocking as a set. Empty array when the cat has no bundle.
 */
export function talentBundle(catId: number): string[] {
  return talentPriorities[String(catId)]?.bundle ?? []
}

/**
 * The Pin Advisory Team's mean 0-10 score for a talent, or null when the
 * source predates the cat. This, not the tier bucket, is what the upgrade
 * queue ranks on.
 */
export function talentScore(catId: number, talentName: string): number | null {
  return talentPriorities[String(catId)]?.scores?.[talentName] ?? null
}

/** Standard deviation of the team's votes; high means they disagreed. */
export function talentScoreSd(catId: number, talentName: string): number | null {
  return talentPriorities[String(catId)]?.sd?.[talentName] ?? null
}

/** True when the source flags this talent "(*)", its own voters were split. */
export function talentIsControversial(catId: number, talentName: string): boolean {
  return talentPriorities[String(catId)]?.controversial?.includes(talentName) ?? false
}

/** The source's square-bracket note ("4-Crown", "For Aku Realms"), if any. */
export function talentNote(catId: number, talentName: string): string | null {
  return talentPriorities[String(catId)]?.notes?.[talentName] ?? null
}

/** Lower rank = higher priority. DoNotUnlock is never queued. */
export const TIER_RANK: Record<PriorityTier, number> = {
  Top: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  DoNotUnlock: 99,
}

export const TIER_LABEL: Record<PriorityTier, string> = {
  Top: 'Top',
  High: 'High',
  Medium: 'Medium',
  Low: 'Low',
  DoNotUnlock: 'Do Not Unlock',
}

export const TIER_COLOR: Record<PriorityTier, string> = {
  Top: '#34d399',
  High: '#a3e635',
  Medium: '#fbbf24',
  Low: '#94a3b8',
  DoNotUnlock: '#f87171',
}

/**
 * Talent completion for one cat given a map of talent_id -> current level.
 * Sums current vs max levels across regular + Ultra talents. Returns null
 * when the cat has no talent data (so the UI can omit the metric entirely).
 */
export function talentCompletion(
  catId: number,
  levels: (talentId: number) => number,
): { current: number; max: number; pct: number } | null {
  const all = [...talentsFor(catId), ...ultraTalentsFor(catId)]
  if (all.length === 0) return null
  let current = 0
  let max = 0
  for (const t of all) {
    current += Math.min(levels(t.id), t.maxLevel)
    max += t.maxLevel
  }
  return { current, max, pct: max ? (current / max) * 100 : 0 }
}

export const RARITY_ORDER: RarityCode[] = ['N', 'EX', 'RR', 'SR', 'UR', 'LR']

export const RARITY_LABEL: Record<RarityCode, string> = {
  N: 'Normal',
  EX: 'Special',
  RR: 'Rare',
  SR: 'Super Rare',
  UR: 'Uber Rare',
  LR: 'Legend Rare',
}

/** CSS custom property per rarity (tokens defined in src/index.css @theme). */
export const RARITY_CSS_VAR: Record<RarityCode, string> = {
  N: 'var(--color-rarity-normal)',
  EX: 'var(--color-rarity-special)',
  RR: 'var(--color-rarity-rare)',
  SR: 'var(--color-rarity-super)',
  UR: 'var(--color-rarity-uber)',
  LR: 'var(--color-rarity-legend)',
}

/**
 * Left-to-right rarity wash for a card/row. Paints as background-image so the
 * element's own background-color (bg-zinc-900/60) still shows through the tail.
 * `strength` scales the tint for denser layouts.
 */
export function rarityGradient(r: RarityCode, strength = 1): string {
  const c = RARITY_CSS_VAR[r]
  const head = Math.round(26 * strength)
  const mid = Math.round(9 * strength)
  return (
    `linear-gradient(to right,` +
    ` color-mix(in srgb, ${c} ${head}%, transparent) 0%,` +
    ` color-mix(in srgb, ${c} ${mid}%, transparent) 42%,` +
    ` transparent 78%)`
  )
}

export const FORM_LABEL = ['Normal', 'Evolved', 'True', 'Ultra'] as const

/**
 * Direct CDN URL for a wiki file; callers should render a fallback on img error.
 *
 * This used to point at `/wiki/Special:Redirect/file/…?width=`, a MediaWiki PHP
 * request that 302s to the CDN, fine for one icon, but ~1.6s cold on a
 * Collection page with ~875 of them (dynamic app-server hit + redirect hop per
 * icon, which Miraheze throttles). wikiCdnUrl derives the final CDN path offline
 * and serves straight from it (~0.19s). The `width` param is kept for call-site
 * compatibility but ignored: the source images are already tiny and MediaWiki
 * 400s on a thumb wider than the original.
 */
export function catIconUrl(iconFile: string, _width = 160): string {
  return wikiCdnUrl(iconFile)
}

/** Alias, the URL builder is generic over any wiki file (icons, materials). */
export const wikiFileUrl = catIconUrl

export const catAbilitiesData = catAbilitiesJson as unknown as CatAbilitiesFile
export const abilitiesFor = (catId: number): CatAbilities | undefined =>
  catAbilitiesData[String(catId)]

export const TRAIT_LABEL: Record<string, string> = {
  red: 'Red',
  // EN 16.0 renamed the Black trait to Dark (Dark Citadel, Dark Premonition).
  dark: 'Dark',
  alien: 'Alien',
  angel: 'Angel',
  floating: 'Floating',
  zombie: 'Zombie',
  aku: 'Aku',
  relic: 'Relic',
  traitless: 'Traitless',
  metal: 'Metal',
}

/** In-game Cat Guide trait order, used for filters and chip ordering. */
export const TRAIT_ORDER = [
  'red',
  'floating',
  'dark',
  'metal',
  'angel',
  'alien',
  'zombie',
  'aku',
  'relic',
  'traitless',
] as const

/** Trait colors following the game's own language. */
export const TRAIT_COLOR: Record<string, string> = {
  red: '#ef4444',
  floating: '#4ade80',
  dark: '#71717a',
  metal: '#cbd5e1',
  angel: '#facc15',
  alien: '#22d3ee',
  zombie: '#a78bfa',
  aku: '#c026d3',
  relic: '#a8a29e',
  traitless: '#e4e4e7',
}

/**
 * Sub-traits enemies can carry that no cat "targets", they're countered by a
 * dedicated slayer/killer ability instead, so they're kept out of TRAIT_ORDER
 * (which drives the trait filters) but still shown on stage threat profiles.
 */
export const SPECIAL_TRAIT_LABEL: Record<string, string> = {
  starred: 'Starred Alien',
  behemoth: 'Behemoth',
  colossus: 'Colossus',
  sage: 'Sage',
  witch: 'Witch',
  eva: 'EVA Angel',
}

export const SPECIAL_TRAIT_ORDER = ['starred', 'behemoth', 'colossus', 'sage', 'witch', 'eva'] as const

export const ALL_TRAIT_LABEL: Record<string, string> = { ...TRAIT_LABEL, ...SPECIAL_TRAIT_LABEL }

export const traitLabel = (t: string): string => ALL_TRAIT_LABEL[t] ?? t
export const traitColor = (t: string): string => TRAIT_COLOR[t] ?? '#a1a1aa'

/** Cats that target a given trait (used by the trait filter). */
export const catTargetsTrait = (catId: number, trait: string): boolean =>
  abilitiesFor(catId)?.targets.includes(trait) ?? false

export const enemiesData = enemiesJson as unknown as EnemiesFile
export const enemyById = (id: number): EnemyData | undefined => enemiesData.enemies[String(id)]

/**
 * Direct CDN URL for an enemy's icon. The wiki numbers enemy art from 0 where
 * the game's ids start at 2 (t_unit rows 0–1 are padding), and the number is
 * zero-padded to 3 digits, e.g. Doge (id 2) → "Enemy icon 000.png", id 551 →
 * "Enemy icon 549.png". Verified across the id range; callers should still
 * render a name fallback on img error for the rare gap.
 */
export const enemyIconUrl = (id: number): string =>
  wikiCdnUrl(`Enemy icon ${String(id - 2).padStart(3, '0')}.png`)

export const stageEnemiesData = stageEnemiesJson as unknown as StageEnemiesFile
export const stageEnemyInfo = (stageId: string): StageEnemyData | undefined =>
  stageEnemiesData.stages[stageId]

export const poolsData = poolsJson as unknown as PoolsFile
export const POOL_ORDER = poolsData.pools
export const poolFor = (catId: number): string | null => poolsData.byCat[String(catId)] ?? null

/** Rarities big enough to warrant a second grouping layer by gacha pool. */
export const POOLED_RARITIES: RarityCode[] = ['UR', 'LR']

/**
 * Splits cats into their gacha pools (Tales of the Nekoluga, The Dynamites, …)
 * in canonical order, with anything unassigned collected last under "Other".
 */
export function groupByPool(list: CatData[]): { pool: string; cats: CatData[] }[] {
  const byPool = new Map<string, CatData[]>()
  for (const c of list) {
    const p = poolFor(c.id) ?? 'Other'
    if (!byPool.has(p)) byPool.set(p, [])
    byPool.get(p)!.push(c)
  }
  const out = POOL_ORDER.filter((p) => byPool.has(p)).map((p) => ({ pool: p, cats: byPool.get(p)! }))
  if (byPool.has('Other')) out.push({ pool: 'Other', cats: byPool.get('Other')! })
  return out
}

/** Abilities whose effect applies to the cat's target traits (tooltip adds "vs …"). */
export const ANTI_TRAIT_ABILITIES = new Set([
  'strong',
  'massive-damage',
  'resistant',
  'insane-damage',
])

/** Internal ability key -> display label + wiki icon file (from Module:AbilityIcon). */
export const ABILITY_INFO: Record<string, { label: string; icon: string }> = {
  'massive-damage': { label: 'Massive Damage', icon: 'Zukan icon12.png' },
  strong: { label: 'Strong Against', icon: 'Zukan icon09.png' },
  'multi-hit': { label: 'Multi-Hit', icon: 'MultiHit-Icon.png' },
  slow: { label: 'Slow', icon: 'Zukan icon04.png' },
  knockback: { label: 'Knockback', icon: 'Zukan icon13.png' },
  long: { label: 'Long Distance', icon: 'Zukan icon18 en.png' },
  resistant: { label: 'Resistant', icon: 'Zukan icon10.png' },
  freeze: { label: 'Freeze', icon: 'Zukan icon03.png' },
  'zombie-killer': { label: 'Zombie Killer', icon: 'Zukan icon25.png' },
  weaken: { label: 'Weaken', icon: 'Zukan icon01.png' },
  'immune-slow': { label: 'Immune to Slow', icon: 'Zukan icon23.png' },
  'immune-waves': { label: 'Immune to Waves', icon: 'Zukan icon16.png' },
  'immune-freeze': { label: 'Immune to Freeze', icon: 'Zukan icon22.png' },
  'immune-warp': { label: 'Immune to Warp', icon: 'Zukan icon27.png' },
  'immune-knockback': { label: 'Immune to Knockback', icon: 'Zukan icon19.png' },
  'immune-weaken': { label: 'Immune to Weaken', icon: 'Zukan icon20.png' },
  critical: { label: 'Critical', icon: 'Zukan icon07.png' },
  'immune-curse': { label: 'Immune to Curse', icon: 'Zukan icon29.png' },
  omni: { label: 'Omni Strike', icon: 'Zukan icon28 en.png' },
  'immune-surge': { label: 'Immune to Surge', icon: 'Zukan icon37.png' },
  'barrier-breaker': { label: 'Barrier Breaker', icon: 'Zukan icon26.png' },
  wave: { label: 'Wave Attack', icon: 'Zukan icon14.png' },
  strengthen: { label: 'Strengthen', icon: 'Zukan icon02.png' },
  survive: { label: 'Survive', icon: 'Zukan icon05.png' },
  dodge: { label: 'Dodge Attack', icon: 'Zukan icon33.png' },
  'savage-blow': { label: 'Savage Blow', icon: 'Zukan icon32.png' },
  'colossus-slayer': { label: 'Colossus Slayer', icon: 'Zukan icon40.png' },
  surge: { label: 'Surge Attacks', icon: 'Zukan icon34.png' },
  'shield-piercing': { label: 'Shield Piercing', icon: 'Zukan icon39.png' },
  'immune-toxic': { label: 'Immune to Toxic', icon: 'Zukan icon35.png' },
  'behemoth-slayer': { label: 'Behemoth Slayer', icon: 'Zukan icon42.png' },
  curse: { label: 'Curse', icon: 'Zukan icon36.png' },
  'extra-money': { label: 'Extra Money', icon: 'Zukan icon11.png' },
  'mini-wave': { label: 'Mini-Wave', icon: 'Zukan icon38.png' },
  conjure: { label: 'Conjure', icon: 'Zukan icon45.png' },
  'insane-damage': { label: 'Insane Damage', icon: 'Zukan icon31.png' },
  'eva-angel-killer': { label: 'EVA Angel Killer', icon: 'Epicability2.png' },
  'sage-slayer': { label: 'Sage Slayer', icon: 'Zukan icon46.png' },
  'attacks-only': { label: 'Attacks Only', icon: 'Zukan icon08.png' },
  explosion: { label: 'Explosion', icon: 'Zukan icon48.png' },
  'witch-killer': { label: 'Witch Killer', icon: 'WitchKiller.png' },
  'wave-shield': { label: 'Wave Shield', icon: 'Zukan icon24.png' },
  'immune-explosion': { label: 'Immune to Explosions', icon: 'Zukan icon49.png' },
  'insanely-tough': { label: 'Insanely Tough', icon: 'Zukan icon30.png' },
  'mini-surge': { label: 'Mini-Surge', icon: 'Zukan icon43.png' },
  kamikaze: { label: 'Kamikaze', icon: 'KamikazeIcon.png' },
  'metal-killer': { label: 'Metal Killer', icon: 'Zukan icon47.png' },
  soulstrike: { label: 'Soulstrike', icon: 'Zukan icon41.png' },
  'metal-ability': { label: 'Metal', icon: 'Zukan icon15.png' },
  'counter-surge': { label: 'Counter-Surge', icon: 'Zukan icon44.png' },
  'immune-shockwave': { label: 'Immune to Boss Shockwave', icon: 'BossShockwaveImmunityIcon.png' },
  'base-destroyer': { label: 'Base Destroyer', icon: 'Zukan icon06.png' },
}

/** Wiki icon filename for a material, or null (catseyes have no clean wiki icon). */
export function materialIconFile(materialId: string): string | null {
  const [type, color] = materialId.split('_')
  const c = color.charAt(0).toUpperCase() + color.slice(1)
  switch (type) {
    case 'seed':
      return `${c}Seed.png`
    case 'fruit':
      return `${c}Fruit.png`
    case 'bstone':
      return `${c}Stone.png`
    case 'bgem':
      return `${c}Gem.png`
    default:
      return null
  }
}

/* ── Per-stage wiki strategy (lazy) ─────────────────────────────────────── */

/**
 * Strategy data is ~2.2 MB across 214 sub-chapter files, far too much for the
 * main bundle, and you only ever look at one sub-chapter at a time. Vite turns
 * each into its own chunk, fetched on demand and then cached by the browser.
 */
const strategyFiles = import.meta.glob<{ default: StrategyFile }>(
  './16.0.0/strategy/*.json',
)

const strategyCache = new Map<string, StrategyFile | null>()

/** Loads one sub-chapter's per-stage strategy, or null if we have none for it. */
export async function loadStrategy(subChapterId: string): Promise<StrategyFile | null> {
  const cached = strategyCache.get(subChapterId)
  if (cached !== undefined) return cached

  const load = strategyFiles[`./16.0.0/strategy/${subChapterId}.json`]
  if (!load) {
    strategyCache.set(subChapterId, null)
    return null
  }
  try {
    const file = (await load()).default
    strategyCache.set(subChapterId, file)
    return file
  } catch {
    strategyCache.set(subChapterId, null)
    return null
  }
}
