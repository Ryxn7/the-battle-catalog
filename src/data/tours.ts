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
  /** The `data-tour` value of the element to light up. Left out, the card sits mid-page. */
  target?: string
  title: string
  body: string
  /** Shown instead when there is nothing to point at: the player's own data leaves it out, or it didn't load. */
  ifMissing?: string
}

export const TOURS = {
  welcome: [
    {
      path: '/',
      title: 'Welcome to The Battle Catalog',
      body: 'Keep track of your cats here, and the site works out what to do next. Here’s a quick look around. You can skip it any time.',
    },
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
      path: '/stages',
      target: 'stage-list',
      title: 'Plan your next fight',
      body: 'Open a chapter and tap “Stages” on a map to see its enemies and which of your cats to bring. Tick off what you clear, and the Optimizer adjusts its advice to match.',
    },
    {
      path: '/seed',
      target: 'seed',
      title: 'See your rolls before you roll',
      body: 'Put in your seed and pick a banner to see which cats are coming. Don’t know your seed? “How this works” on this page shows how to find it.',
      ifMissing:
        'This tab shows which cats your next rolls will give you. The roll data comes from another site and hasn’t loaded yet, so come back to this one later.',
    },
    {
      path: '/tiers',
      target: 'tiers',
      title: 'Know which cats are worth chasing',
      body: 'The community’s ranking of Uber and Legend Rares, best at the top. The bright ones are yours, and the “Missing” filter shows what’s left to roll for.',
    },
    {
      path: '/tiers',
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
  'share-collection': [
    {
      path: '/collection',
      target: 'share',
      title: 'Show off your collection',
      body: 'Turn this on to get a link to your cats that anyone can open, no account needed. Turn it off any time and the link stops working.',
      ifMissing: 'You’ll find sharing here on the Collection tab. It isn’t available right now, so come back to this one later.',
    },
  ],
  friends: [
    {
      path: '/friends',
      target: 'friends',
      title: 'Add your friends',
      body: 'Get a friend code here and swap codes with someone you know. Once one of you accepts, you can both look through each other’s cats.',
      ifMissing: 'Friends have their own tab. It isn’t available right now, so come back to this one later.',
    },
  ],
  backup: [
    {
      path: '/',
      target: 'backup',
      title: 'Keep a copy of your data',
      body: 'Download everything you’ve entered as a file. If something goes wrong, load the file here to get it back. You’ll see what changes before anything is replaced.',
    },
  ],
} satisfies Record<string, TourStep[]>

export type TourId = keyof typeof TOURS
