// Labels, colours, orderings and icon URLs. No game data in here, so any page can import it for free.
import { wikiCdnUrl } from '../../lib/wikiCdn'
import type { PriorityTier, RarityCode, TalentType, TierRank } from '../types'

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

/**
 * Direct CDN URL for an enemy's icon. The wiki numbers enemy art from 0 where
 * the game's ids start at 2 (t_unit rows 0–1 are padding), and the number is
 * zero-padded to 3 digits, e.g. Doge (id 2) → "Enemy icon 000.png", id 551 →
 * "Enemy icon 549.png". Verified across the id range; callers should still
 * render a name fallback on img error for the rare gap.
 */
export const enemyIconUrl = (id: number): string =>
  wikiCdnUrl(`Enemy icon ${String(id - 2).padStart(3, '0')}.png`)

/** Rarities big enough to warrant a second grouping layer by gacha pool. */
export const POOLED_RARITIES: RarityCode[] = ['UR', 'LR']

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
