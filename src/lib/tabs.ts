/**
 * The app's navigation map.
 *
 * This lives outside `App.tsx` on purpose: `Layout` renders the nav and `App`
 * renders `Layout`, so keeping the tab list in `App` made the two modules import
 * each other. That cycle is harmless while every read happens inside a render,
 * and fatal the moment one happens at module scope, grouping the tabs once at
 * import time was enough to crash the app with "Cannot access 'GROUP_ORDER'
 * before initialization". Data that both a parent and its child need belongs to
 * neither of them.
 *
 * Nav groups: equal-weight tabs in one strip gave the eye nothing to hold on
 * to, you had to read every label to find one. They fall naturally into
 * a few jobs plus the landing view, so the strip is divided by those instead,
 * and the grouping carries into the mobile tab sheet where it also gets a label.
 */
export type TabGroup = 'overview' | 'roster' | 'battle' | 'gacha' | 'others'

export const GROUP_LABEL: Record<TabGroup, string> = {
  overview: 'Overview',
  roster: 'Your roster',
  battle: 'Battle',
  gacha: 'Gacha',
  others: 'Other players',
}

export const GROUP_ORDER: TabGroup[] = ['overview', 'roster', 'battle', 'gacha', 'others']

export interface Tab {
  path: string
  label: string
  /** Short label for the nav strip, where the full name is too long to scan. */
  short?: string
  group: TabGroup
  blurb: string
}

export const TABS: Tab[] = [
  {
    path: '/',
    label: 'Dashboard',
    group: 'overview',
    blurb:
      'Everything at a glance: collection and talent completion, what to spend NP on next, which combo is closest, and what you can evolve today.',
  },
  {
    path: '/collection',
    label: 'Collection',
    group: 'roster',
    blurb:
      'Every cat in the game as a card grid: owned or not, current form, level and plus level, with completion summaries per rarity.',
  },
  {
    path: '/talents',
    label: 'Talents & Abilities',
    short: 'Talents',
    group: 'roster',
    blurb:
      'Each cat’s abilities as icons, plus per-cat talent trees (click to expand) with Ultra Talents for level 60+ Uber Rares, rolled up into a completion percentage.',
  },
  {
    path: '/optimizer',
    label: 'Optimizer',
    group: 'roster',
    blurb:
      'A ranked "unlock next" queue across your whole roster, built on the community talent priority tiers, so NP never gets wasted.',
  },
  {
    path: '/materials',
    label: 'Materials',
    group: 'roster',
    blurb:
      'Catfruit, Catseye, and Behemoth Stone counts, cross-referenced against your pending evolutions and Ultra Talent unlocks.',
  },
  {
    path: '/combos',
    label: 'Combos',
    group: 'roster',
    blurb: 'Which Cat Combos your collection can already form, and which are one or two cats away.',
  },
  {
    path: '/stages',
    label: 'Stages',
    group: 'battle',
    blurb:
      'Chapter and stage clear tracking, plus loadout suggestions matched to each stage’s enemy traits.',
  },
  {
    path: '/seed',
    label: 'Seed Tracker',
    short: 'Seed',
    group: 'gacha',
    blurb:
      'A visual roadmap of your upcoming gacha rolls with every term explained inline, so you never need godfat open in another tab.',
  },
  {
    path: '/plan',
    label: 'Roll Plan',
    group: 'gacha',
    blurb:
      'The optimal route for your rolls across every banner running now and every one scheduled: which pool, in what order, and exactly when to cash a Platinum or Legend Ticket.',
  },
  {
    path: '/tiers',
    label: 'Tier List',
    short: 'Tiers',
    group: 'gacha',
    blurb:
      'The community uber and legend tier list, mapped to your collection, so you can see which top-tier cats you own and which you’re still missing, in base and Ultra-ceiling views.',
  },
  {
    path: '/friends',
    label: 'Friends',
    group: 'others',
    blurb: 'Add other players with a friend code and look through each other’s collections.',
  },
]

/** Tabs in nav order, bucketed by group so the strip can be divided. */
export const GROUPED_TABS: [TabGroup, Tab[]][] = GROUP_ORDER.map((g) => [
  g,
  TABS.filter((t) => t.group === g),
])
