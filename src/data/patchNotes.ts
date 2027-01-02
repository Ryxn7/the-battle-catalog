import type { TourId } from './tours'

/**
 * Release notes for the Dashboard's "What's new" card, newest first. Only the
 * first entry is shown; older ones stay here as the site's changelog.
 *
 * One entry per site update that ships something a player would notice: a game
 * data refresh (new cats, stages, talents, the tier list) or a fixed feature.
 * Restyles don't get a line. Every number is COUNTED, never estimated: diff the
 * previous data folder against the new one (`git show HEAD:src/data/<old>/cats.json`
 * etc.) before writing an entry, the same discipline as the data scripts.
 */
export interface PatchNoteItem {
  title: string
  detail: string
  /** The tab the change lives on, linked from the item. */
  to?: string
  toLabel?: string
  /** A walkthrough of the change, offered as "Show me". */
  tour?: TourId
  /** Cat ids shown as a strip of icons under the item (e.g. the new cats). */
  cats?: number[]
}

export interface PatchNote {
  /** Shown as "Patch 16.0": the game version the bundled data targets. */
  version: string
  /** ISO date the site update shipped. */
  date: string
  /** One line for the collapsed card. */
  summary: string
  items: PatchNoteItem[]
}

export const PATCH_NOTES: PatchNote[] = [
  {
    version: '16.0',
    date: '2027-01-02',
    summary: 'Backup files, a friends list, a link to share your collection, a guided tour, a seed that follows you between devices, and unranked cats in the Optimizer.',
    items: [
      {
        title: 'Backup files',
        detail:
          'Download your cats, talents, materials, stages, tickets and seed as a file from the bottom of this page, and load it back if something goes wrong.',
        tour: 'backup',
      },
      {
        title: 'A friends list',
        detail:
          'Swap friend codes with other players and look through each other’s collections. Nobody can find you without your code, and nothing is shared until a request is accepted.',
        tour: 'friends',
      },
      {
        title: 'Share your collection',
        detail:
          'Turn on sharing in the Collection tab to get a link that shows off your cats. It’s off unless you turn it on, and you can turn it off any time.',
        tour: 'share-collection',
      },
      {
        title: 'A guided tour',
        detail:
          'A short walk through the site, one step at a time. New features can get their own too: look for “Show me” in these notes. “Do this next” also moved to the top of this page.',
        tour: 'welcome',
      },
      {
        title: 'Your seed follows you',
        detail:
          'Your seed and the rolls you’ve marked are saved to your account, so your phone and computer show the same thing.',
        tour: 'seed-sync',
      },
      {
        title: 'Unranked cats in the Optimizer',
        detail:
          'Cats that have talents but no community score used to be missing from the Optimizer. They’re listed there now.',
        tour: 'unranked-cats',
      },
      {
        title: 'Sign in with Discord',
        detail:
          'You can use Discord as well as Google. If both use the same verified email, they open the same account and the same collection.',
      },
      {
        title: 'Your last visit opens first',
        detail:
          'Coming back shows your collection, talents, stages and materials as you last saw them on that device, then updates to anything newer. Signing out deletes that copy.',
      },
      {
        title: 'Fixes across the site',
        detail:
          'Tabs open at the top again, number boxes keep what you type, and a page says so when your saved data didn’t load. In 118 stages, an enemy that comes at several strengths now shows them all.',
      },
      {
        title: 'Report a problem',
        detail:
          'Something wrong, or an idea? Use “Report a problem” at the bottom of any page or in the list of all tabs. If a page breaks while you’re signed in, the site also sends the error, the tab and your browser by itself, never who you are.',
      },
    ],
  },
  {
    // Counted 2026-12-12 against the 15.4.1 data in d827cb0.
    version: '16.0',
    date: '2026-12-12',
    summary:
      '14 new cats, the latest tier list, new talents and Ultra Talents, and 6 new stage maps.',
    items: [
      {
        title: '14 new cats',
        detail:
          '8 Uber Rares, 1 Legend Rare and 5 Special cats, including Eternis the Voyager and Seijuro Hiko. 7 more cats got a new True or Ultra Form, among them Ultimate Kalisa χ, Catman Forever and Teravolta.',
        to: '/collection',
        toLabel: 'Collection',
        // 886 Eternis, 881 Seijuro Hiko (LR), the other Ubers, then the Specials.
        cats: [886, 881, 872, 873, 874, 877, 878, 879, 880, 882, 883, 884, 885, 871],
      },
      {
        title: 'xskull’s latest tier list',
        detail:
          '210 Uber and Legend Rares ranked. 4 newcomers, with Eternis the Truthseeker and Mega Shark vs. The White Hare debuting at A+, and 28 cats moved up or down.',
        to: '/tiers',
        toLabel: 'Tier List',
      },
      {
        title: 'New talents and Ultra Talents',
        detail:
          '16 more cats have talents (Saber, Lucifer the Fallen, Hattori Hanzo and more), and 8 gained Ultra Talents, including Shining Amaterasu, Empress Chronos and Hades the Punisher.',
        to: '/talents',
        toLabel: 'Talents',
      },
      {
        title: '6 new stage maps',
        detail:
          'Four new Zero Legends chapters (Yandere Chemistry, Six Flans, Noodle Nirvana and Boogie Boroughs), Temptation’s Tower, and the new Growing Catfruit map. Six more Zero Legends chapters, Candy Paradise through En Garde Shrine, now have their second crown.',
        to: '/stages',
        toLabel: 'Stages',
      },
      {
        title: 'Old Growing stages retired',
        detail:
          'The game replaced Growing Yellow, Blue, Red, Purple and Green with Growing Catfruit. They stay listed, crossed out, and your clears are kept. Catfruit & Growing Stages are now grouped by type: XP, Crazed, Manic, Cyclone and more.',
        to: '/stages',
        toLabel: 'Stages',
      },
      {
        // Counted against d827cb0's stageEnemies.json: 271 of 433 Main Story
        // levels gained an enemy (none lost one), 21 gained their boss.
        title: 'Main Story enemy lists fixed',
        detail:
          '271 of the 433 Main Story stages were missing at least one enemy in the stage panel, and 21 Into the Future and Cats of the Cosmos stages were missing their boss. They all show now, and the unit suggestions for those stages use the full list.',
        to: '/stages',
        toLabel: 'Stages',
      },
      {
        title: 'Black is now Dark',
        detail:
          'The game renamed the Black trait to Dark, so trait filters, talents and stage threats say Dark too.',
      },
      {
        title: '5 new Cat Combos',
        detail:
          'Welcome!, Physical Exorcism, Love Me To Death and two more. PAC-MAN Fever and Traffic Safety Week also have English names now.',
        to: '/combos',
        toLabel: 'Combos',
      },
      {
        title: 'Roll Plan fixed',
        detail:
          'A format change in godfat’s seed data made Platinum and Legend capsules look like regular banners, which broke capsule and fest advice. Both work again, on the Seed Tracker too.',
        to: '/plan',
        toLabel: 'Roll Plan',
      },
      {
        title: 'Better on phones',
        detail:
          'Nothing gets cut off on small screens, buttons are easier to tap, and details that needed a mouse hover are written out.',
      },
      {
        title: 'A new name',
        detail: 'Battle Cats Companion is now The Battle Catalog. Same app, same data.',
      },
      {
        // Not a restyle but a new thing to play with, so it gets a line (owner's
        // call). Desktop only: the scene needs a window at least 1300px wide.
        title: 'A new look',
        detail:
          'On a wide screen, the empty sides of every page are now a night sky with a moon, drifting clouds and the Basic Cat. Click it to make it jump, drag it around and throw it, or leave it alone and it falls asleep.',
      },
    ],
  },
]
