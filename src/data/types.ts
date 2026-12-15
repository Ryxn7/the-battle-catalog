export type RarityCode = 'N' | 'EX' | 'RR' | 'SR' | 'UR' | 'LR'

export interface CatFormData {
  name: string
  /** Wiki deploy-icon filename, e.g. "Uni066 c00.png", resolve with catIconUrl(). */
  icon: string
}

export interface CatData {
  id: number
  rarity: RarityCode
  /** Wiki page title, for attribution/deep links. */
  pageName: string
  /** Forms in order: Normal, Evolved, True, Ultra. Length = forms released so far. */
  forms: CatFormData[]
  categories?: string[]
  /** Game version this unit was added in, when the wiki records it. */
  versionAdded?: string
}

export type TalentType = 'offense' | 'defense' | 'utility' | 'resist' | 'special'

export interface TalentData {
  /** Slot index 0..7, stable within a cat; matches user_talents.talent_id. */
  id: number
  name: string
  type: TalentType
  maxLevel: number
  /** NP to reach each level; [0] is the unlock cost (level 0->1). */
  npCostPerLevel: number[]
  description: string
}

/** Keyed by cat id (string keys in JSON). */
export type TalentMap = Record<string, TalentData[]>

export type PriorityTier = 'Top' | 'High' | 'Medium' | 'Low' | 'DoNotUnlock'

export interface CatPriority {
  catName: string
  rarity: RarityCode | null
  tiers: Record<string, PriorityTier>
  /**
   * The Pin Advisory Team's mean 0-10 vote per talent, the real output of
   * their scoring, which `tiers` only buckets. The optimizer ranks on this so
   * that a 0.6 score gap can't become absolute precedence the way a tier
   * boundary does.
   */
  scores: Record<string, number>
  /** Standard deviation of those votes. High = the team disagreed. */
  sd: Record<string, number>
  /**
   * Per-talent level ceiling from the source's square-bracket notes, e.g.
   * Sanzo's Weaken is "[Lv1 Only]". Absent = take the talent to its max.
   */
  caps?: Record<string, number>
  /**
   * Talents the source marks "<&>", unlock all of them together or not at
   * all, because they're only significant as a set. Treated as one decision.
   */
  bundle?: string[]
  /** Talents flagged "(*)", the team's own vote was divided on these. */
  controversial?: string[]
  /** Raw square-bracket note, e.g. "4-Crown", "For Aku Realms", "Lv1 Only". */
  notes?: Record<string, string>
}

export interface TalentPriorityFile {
  source: string
  sourceVersion: string
  fetchedAt: string
  note: string
  staleness: string
  catsCovered: number
  catsWithTalents: number
  talentsScored: number
  talentsTiered: number
  priorities: Record<string, CatPriority>
}

export interface ComboData {
  name: string
  buff: string
  size: string
  /** [catId, requiredForm], satisfied when owned form >= requiredForm. */
  cats: [number, number][]
}

export interface CombosFile {
  source: string
  count: number
  combos: ComboData[]
}

export interface StageSubChapter {
  /** Stable id, e.g. "sol_0" or "main_3006"; used as user_stage_progress.stage_id. */
  id: string
  mapId: number
  name: string
  /**
   * Crown difficulties this sub-chapter actually has. THIS is the number to
   * render, not the category's: crowns are per sub-chapter. Stories of Legend
   * and Uncanny Legends are 4 throughout, but Zero Legends caps at 2 for
   * sub-chapters 1–11 and 1 from there on, so drawing the category's ceiling
   * offers crowns the player can never earn.
   */
  maxStars: number
  /**
   * For overlay categories (Zombie Outbreaks): the id of the normal
   * sub-chapter this one takes over, e.g. "main_3000". Tracked separately.
   */
  overlayOf?: string
  /**
   * PONOS removed this sub-chapter from the game (EN 15.2 retired Growing Yellow to
   * Green). It stays listed, crossed out and faded, so a player's saved clears
   * keep their context, but nobody can clear it any more: it is excluded from every
   * total and from Mark all, and its controls are read-only. `since` is the EN
   * version that removed it; `replacedBy` the id of the sub-chapter that took over.
   */
  retired?: { since: string; replacedBy?: string }
}

export interface StageCategory {
  key: string
  name: string
  /**
   * The HIGHEST crown count any of this category's sub-chapters reaches, use
   * it only to decide whether to show the crown grid at all. What each row
   * draws comes from `StageSubChapter.maxStars`.
   */
  maxStars: number
  /**
   * Key of the category this one layers over, as the Zombie Outbreaks do to
   * Main Story. The UI renders it as a toggle on that category instead of a
   * section of its own.
   */
  overlayOn?: string
  /**
   * Key of the category this one is listed inside (The Aku Realms and
   * Filibuster Invasion sit under Main Story). Unlike `overlayOn` these are
   * shown alongside that category's own sub-chapters, under their own label.
   */
  groupUnder?: string
  subChapters: StageSubChapter[]
  /**
   * Display groups, in order, for a category whose sub-chapters are of several
   * kinds: today only the Catamin ("growing") maps, split by the wiki's own stage
   * categories (Catfruit, XP, Cat Ticket, Crazed, Manic, Cyclone, Advent). `ids`
   * are sub-chapter ids in display order. Purely presentational: `subChapters`
   * keeps its order and stays the list every count, total and Mark all reads.
   * scripts/fetch-stage-data.mjs aborts unless each sub-chapter is in exactly one
   * group (CATAMIN_GROUPS); the Stages tab falls back to the flat grid if a
   * hand-edited file ever breaks that, rather than hide a row. Only the checkbox
   * layout reads it (`maxStars` 1); the crown grid ignores it.
   */
  groups?: { key: string; name: string; ids: string[] }[]
}

export interface StagesFile {
  source: string
  categories: StageCategory[]
}

export interface EnemyData {
  name: string
  /** Targetable traits (red/floating/dark/...) plus sub-traits (behemoth, sage, …). */
  traits: string[]
}

export interface EnemiesFile {
  source: string
  /** Keyed by enemy id (string keys in JSON). */
  enemies: Record<string, EnemyData>
}

/** One individual level within a sub-chapter, what you actually fight. */
export interface StageLevel {
  name: string
  enemies: number[]
  bosses: number[]
}

export interface StageEnemyData {
  /** Distinct enemy ids across every stage in the sub-chapter. */
  enemies: number[]
  bosses: number[]
  stageCount: number
  /**
   * Per-level breakdown, in play order. The aggregate above answers "what should
   * I build for this chapter"; this answers "what's in front of me in stage 4".
   * Optional because a few sub-chapters predate the data and carry only the
   * aggregate.
   */
  levels?: StageLevel[]
}

export interface StageEnemiesFile {
  source: string
  /** Keyed by the same stage id as stages.json / user_stage_progress. */
  stages: Record<string, StageEnemyData>
}

export interface PoolsFile {
  source: string
  /** Display order of gacha pools. */
  pools: string[]
  /** catId -> pool name. */
  byCat: Record<string, string>
}

export interface CatAbilities {
  /** Internal ability keys, e.g. "massive-damage", "strong", "freeze". */
  abilities: string[]
  /** Trait targets, e.g. "red", "angel" (dark = the Dark trait, called Black before EN 16.0). */
  targets: string[]
  /** Base attack type, "Area" | "Single". Not part of the abilities object. */
  attackType: string | null
}

export type CatAbilitiesFile = Record<string, CatAbilities>

export type MaterialCategory = 'catfruit' | 'catseye' | 'behemoth'

export interface MaterialData {
  /** Stable string id; used as user_materials.material_id. */
  id: string
  gameId: number
  name: string
  category: MaterialCategory
  group: string
  color: string
}

export interface MaterialsFile {
  source: string
  note: string
  materials: MaterialData[]
}

export interface RecipeItem {
  materialId: string
  count: number
}

export interface EvolutionRecipe {
  trueForm?: RecipeItem[]
  ultraForm?: RecipeItem[]
}

/** Keyed by cat id (string keys in JSON). */
export type EvolutionsFile = Record<string, EvolutionRecipe>

export interface DataMeta {
  gameVersion: string
  fetchedAt: string
  source: string
  catCount: number
  rarityCounts: Partial<Record<RarityCode, number>>
  talents?: {
    source: string
    fetchedAt: string
    catsWithTalents: number
    catsWithUltraTalents: number
    note: string
  }
  evolutions?: {
    source: string
    fetchedAt: string
    catsWithTrueRecipe: number
    catsWithUltraRecipe: number
  }
  combos?: {
    source: string
    fetchedAt: string
    count: number
  }
  stages?: {
    source: string
    fetchedAt: string
    subChapterCount: number
  }
  enemies?: {
    source: string
    fetchedAt: string
    enemyCount: number
    stageFilesParsed: number
    note: string
  }
}

/* ── Tier list (xskull's uber/legend list; see scripts/fetch-tier-data.mjs) ── */

/** Every tier label, best → worst. */
export type TierRank =
  | 'SSS' | 'SS' | 'S+' | 'S' | 'S-'
  | 'A+' | 'A' | 'A-'
  | 'B+' | 'B' | 'B-'
  | 'C+' | 'C' | 'C-'
  | 'D+' | 'D' | 'D-'
  | 'E+' | 'E' | 'E-'
  | 'F+' | 'F' | 'F-'

/** One cat's placements: base gacha form vs Ultra Form / Ultra Talent, + best. */
export interface TierPlacement {
  /** True-form name we resolved this placement to. */
  name: string
  /** Placement at the plain gacha form (what you actually roll). */
  base: TierRank | null
  /** Placement once Ultra Form is unlocked. */
  uf: TierRank | null
  /** Placement once Ultra Talents are unlocked. */
  ut: TierRank | null
  /** Highest of the above, the cat's ceiling. */
  best: TierRank | null
}

export interface TierListFile {
  source: string
  author: string
  url: string
  fetchedOn: string
  tierOrder: TierRank[]
  count: number
  /** Keyed by our cat id (as a string, like the other maps). */
  placements: Record<string, TierPlacement>
}

/* ── Per-stage wiki strategy (scripts/fetch-stage-strategy.mjs) ──────────── */

/** A unit the wiki names for a stage. `reason` only exists for explicit recs. */
export interface StrategyUnit {
  catId: number
  /** The form the wiki names, e.g. "Cameraman Cat", more specific than the cat. */
  name: string
  reason?: string | null
}

export interface StrategyEnemy {
  /** Our enemy id, or null when the name didn't resolve (kept for display). */
  id: number | null
  name: string
  /** Strength multiplier as printed, e.g. "4,000%". */
  mag: string | null
  boss: boolean
}

export interface StrategyStage {
  /** Index into the sub-chapter's levels[], so it lines up with stageEnemies. */
  index: number
  name: string
  /** Absent when no verified wiki page backs this stage. */
  wikiTitle?: string
  energy?: string | null
  castleHp?: string | null
  xp?: string | null
  difficulty?: string | null
  /** In-game stage-name plate filename, e.g. "Mapsn004 00 n en.png". */
  plate?: string | null
  enemies: StrategyEnemy[]
  strategy: string | null
  /** From an explicit ===Recommended Units=== section (rare, but has reasons). */
  recommended: StrategyUnit[]
  /** Units linked in the strategy prose (the common case). */
  mentioned: StrategyUnit[]
  battleground: string[]
}

export interface StrategyFile {
  id: string
  name: string
  stages: StrategyStage[]
}
