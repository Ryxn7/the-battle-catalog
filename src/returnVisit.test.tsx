// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import App from './App'
import { AuthProvider } from './lib/auth'
import { keepRowsOf } from './lib/tableStore'
import { FakeServer, USER_ID } from './test/fakeServer'

const ctx = vi.hoisted(() => ({ server: null as unknown }))
vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: true,
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('./components/NightSides', () => ({ default: () => null }))

const SESSION = {
  access_token: 'old',
  refresh_token: 'r',
  user: { id: USER_ID, user_metadata: {} },
} as unknown as Session
const slow = { timeout: 10_000 }

let server: FakeServer
/** Answers the sign-in check, which a real visit waits for while it renews. */
let answer: (session: Session | null) => void
let announce: (event: string, session: Session | null) => void
const tokenKey = () => server.client.auth['storageKey'] as string
const copies = () => Object.keys(localStorage).filter((k) => k.startsWith('saved-copy:'))

const visit = () => {
  const checked = new Promise<Session | null>((r) => (answer = r))
  server.client.auth.getSession = (async () => ({
    data: { session: await checked },
    error: null,
  })) as unknown as typeof server.client.auth.getSession
  render(
    <MemoryRouter initialEntries={['/combos']}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )
}
const closeTab = () => {
  cleanup()
  keepRowsOf(undefined)
}
const page = () => screen.findByRole('heading', { level: 1, name: 'Combos' }, slow)
const frontDoor = () => screen.findByText('Continue with Google', {}, slow)

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {}
  window.scrollTo = () => {}
  localStorage.clear()
  sessionStorage.clear()
  server = new FakeServer()
  ctx.server = server
  server.client.auth.onAuthStateChange = ((listener: typeof announce) => {
    announce = listener
    return { data: { subscription: { unsubscribe: () => {} } } }
  }) as unknown as typeof server.client.auth.onAuthStateChange
  server.tables.user_cats = [
    { user_id: USER_ID, cat_id: 0, owned: true, form: 0, level: 1, plus_level: 0 },
  ]
  // An earlier visit, which leaves a copy and a stored sign-in behind.
  localStorage.setItem(tokenKey(), JSON.stringify(SESSION))
  visit()
  answer(SESSION)
  await page()
  await vi.waitFor(() => expect(copies()).toHaveLength(1), slow)
  closeTab()
  server.requests = []
})
afterEach(closeTab)

it('opens the page before the sign-in has been renewed', async () => {
  visit()
  await page()
  expect(server.requests).toEqual([])
  answer(SESSION)
  await vi.waitFor(() => expect(server.requests.length).toBeGreaterThan(0))
}, 20_000)

it('shows the front door and deletes the copy when the sign-in is no longer valid', async () => {
  visit()
  await page()
  localStorage.removeItem(tokenKey())
  await act(async () => answer(null))
  await frontDoor()
  expect(copies()).toEqual([])
}, 20_000)

it('stays open when the sign-in cannot be renewed for now', async () => {
  visit()
  await page()
  // supabase-js reports no session here too, but leaves the stored one.
  await act(async () => answer(null))
  act(() => announce('INITIAL_SESSION', null))
  await page()
  expect(await screen.findByText(/last saw on this device/, {}, slow)).toBeTruthy()
  expect(copies()).toHaveLength(1)
}, 20_000)

it('deletes the copy on signing out', async () => {
  visit()
  answer(SESSION)
  await page()
  server.client.auth.signOut = (async () => {
    localStorage.removeItem(tokenKey())
    announce('SIGNED_OUT', null)
    return { error: null }
  }) as unknown as typeof server.client.auth.signOut
  fireEvent.click(screen.getByText('Sign out'))
  await frontDoor()
  expect(copies()).toEqual([])
}, 20_000)

it('deletes a copy left behind without a sign-in', async () => {
  localStorage.removeItem(tokenKey())
  visit()
  await act(async () => answer(null))
  await frontDoor()
  expect(copies()).toEqual([])
}, 20_000)
