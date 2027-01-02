// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { TOURS, type TourStep } from './data/tours'
import { AuthProvider } from './lib/auth'
import { rememberDemo } from './lib/demo'
import { keepRowsOf } from './lib/tableStore'
import { FakeServer, SERVER_ERROR, USER_ID } from './test/fakeServer'

const ctx = vi.hoisted(() => ({ server: null as unknown, rollsDown: false }))
vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: true,
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('./components/NightSides', () => ({ default: () => null }))
vi.mock('./lib/godfat', async (original) => ({
  ...(await original<typeof import('./lib/godfat')>()),
  loadGodfatData: async () => {
    if (ctx.rollsDown) throw new Error('GitLab responded 429')
    return { events: [], kinds: {}, cats: {}, gacha: {} }
  },
  groupEvents: () => ({ ongoing: [], upcoming: [], past: [], platinum: [], legend: [], otherCapsules: [] }),
  bannerNotice: () => null,
}))

let server: FakeServer
const open = (path: string, ...before: string[]) => {
  const router = createMemoryRouter([{ path: '*', element: <App /> }], {
    initialEntries: [...before, path],
  })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}
const slow = { timeout: 10_000 }
const step = (title: string) => screen.findByRole('dialog', { name: title }, slow)
const lit = () => waitFor(() => expect(document.querySelector('[data-tour-light]')).toBeTruthy(), slow)
const dashboard = () => screen.findByText('Do this next', {}, slow)
const ownsACat = () => {
  server.tables.user_cats = [{ user_id: USER_ID, cat_id: 0, owned: true, form: 0, level: 1, plus_level: 0 }]
}

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  window.scrollTo = () => {}
  sessionStorage.clear()
  localStorage.clear()
  server = new FakeServer()
  ctx.server = server
  ctx.rollsDown = false
  server.client.auth.getSession = (async () => ({
    data: {
      session: server.signedInAs ? { user: { id: server.signedInAs, user_metadata: {} } } : null,
    },
    error: null,
  })) as unknown as typeof server.client.auth.getSession
  // The real client would report its own, empty, session.
  server.client.auth.onAuthStateChange = (() => ({
    data: { subscription: { unsubscribe: () => {} } },
  })) as unknown as typeof server.client.auth.onAuthStateChange
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined)
})

it.each(Object.entries(TOURS))('%s finds something to light up at every step', async (id, steps) => {
  server.signedInAs = null
  rememberDemo(true)
  if (id !== 'welcome') localStorage.setItem('tour-seen:welcome', '1')
  const router = open('/')
  if (id !== 'welcome') {
    fireEvent.click(await screen.findByText('Show', {}, slow))
    const title = { 'seed-sync': 'Your seed follows you', 'unranked-cats': 'Unranked cats in the Optimizer', 'share-collection': 'Share your collection', friends: 'A friends list', backup: 'Backup files' }[id]!
    fireEvent.click(screen.getByText(title).parentElement!.querySelector('button')!)
  }
  for (const [i, { title, path, target }] of (steps as TourStep[]).entries()) {
    await step(title)
    if (target) await lit()
    else expect(document.querySelector('[data-tour-light]')).toBeNull()
    expect(router.state.location.pathname).toBe(path)
    fireEvent.click(screen.getByText(i < steps.length - 1 ? 'Next' : /Let’s go|Got it/))
  }
  expect(screen.queryByRole('dialog')).toBeNull()
}, 40_000)

it('greets an account with no cats once, and can be replayed from the menu', async () => {
  open('/')
  await step(TOURS.welcome[0].title)
  fireEvent.keyDown(screen.getByText('Next'), { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  cleanup()
  open('/')
  await dashboard()
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByLabelText('Show all tabs'))
  fireEvent.click(screen.getByText('Take the tour'))
  await step(TOURS.welcome[0].title)
}, 20_000)

it('does not interrupt a player who already has cats', async () => {
  ownsACat()
  open('/')
  await dashboard()
  expect(screen.queryByRole('dialog')).toBeNull()
}, 20_000)

it('does not mistake a failed load for a new player', async () => {
  ownsACat()
  server.fail = (_m, table) => (table === 'user_cats' ? SERVER_ERROR : null)
  open('/')
  await screen.findByText(/Failed to load collection/, {}, slow)
  expect(screen.queryByRole('dialog')).toBeNull()
}, 30_000)

it('ends when the reader leaves with the browser’s Back button', async () => {
  const router = open('/', '/materials')
  await step(TOURS.welcome[0].title)
  fireEvent.click(screen.getByText('Next'))
  await step(TOURS.welcome[1].title)
  fireEvent.click(screen.getByText('Next'))
  await step(TOURS.welcome[2].title)
  await lit()
  await router.navigate(-1)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(router.state.location.pathname).toBe('/materials')
}, 20_000)

it('says so and carries on when the roll data does not load', async () => {
  ctx.rollsDown = true
  open('/')
  const seed = TOURS.welcome.findIndex((s) => s.path === '/seed')
  for (const { title } of TOURS.welcome.slice(0, seed)) {
    await step(title)
    fireEvent.click(screen.getByText('Next'))
  }
  await screen.findByText(/hasn’t loaded yet/, {}, slow)
  fireEvent.click(screen.getByText('Next'))
  await step(TOURS.welcome[seed + 1].title)
  await lit()
}, 20_000)
