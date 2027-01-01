/**
 * Guided tours: the page dims, one part stays lit, and a card explains it.
 *
 * To give a new feature its own walkthrough, add a tour here, put `data-tour`
 * on whatever each step points at, and name the tour in the feature's patch
 * note (`tour: 'my-feature'`), which then gets a "Show me" button.
 */
export interface TourStep {
  /** The tab this step happens on. The tour switches to it by itself. */
  path: string
  /** The `data-tour` value of the element to light up. */
  target: string
  title: string
  body: string
  /** Shown instead when a player's own data leaves nothing to point at. */
  ifMissing?: string
}

export const TOURS = {
  welcome: [
    {
      path: '/',
      target: 'do-next',
      title: 'Start with “Do this next”',
      body: 'These cards work out your best next moves from the cats you own: what to upgrade, which combo is closest, and who can evolve.',
    },
    {
      path: '/optimizer',
      target: 'upgrade-next',
      title: 'Spend NP where it counts',
      body: 'The Optimizer puts every talent upgrade in order, so you always know which one is worth your NP first.',
    },
    {
      path: '/seed',
      target: 'seed',
      title: 'See your rolls before you roll',
      body: 'Put in your seed and pick a banner to see which cats are coming. Don’t know your seed? “How this works” on this page shows how to find it.',
    },
    {
      path: '/seed',
      target: 'all-tabs',
      title: 'Find everything else here',
      body: 'This menu lists every tab and what it does. You can take this tour again from here too.',
    },
    {
      path: '/collection',
      target: 'first-cat',
      title: 'First job: mark your cats',
      body: 'Tap the round button on each cat you own. All the advice on the site is built from this list, so start here.',
    },
  ],
  'unranked-cats': [
    {
      path: '/optimizer',
      target: 'unranked-cats',
      title: 'Cats without a talent score',
      body: 'These cats have talents but are missing from the community scores. They used to be left out, and now they have their own list.',
      ifMissing:
        'Cats that have talents but no community score get their own list on this page. You don’t own any right now, so there’s nothing to show yet.',
    },
  ],
  'seed-sync': [
    {
      path: '/seed',
      target: 'seed',
      title: 'Your seed follows you',
      body: 'Your seed is now saved to your account. Set it on your phone and it’s there on your computer, along with the rolls you’ve marked.',
    },
  ],
} satisfies Record<string, TourStep[]>

export type TourId = keyof typeof TOURS
