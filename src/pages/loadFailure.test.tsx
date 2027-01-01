// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeServer, SERVER_ERROR, USER_ID } from '../test/fakeServer'
import { keepRowsOf } from '../lib/tableStore'
import Layout from '../components/Layout'
import Collection from './Collection'
import Materials from './Materials'
import RollPlan from './RollPlan'
import SeedTracker from './SeedTracker'
import Stages from './Stages'
import Talents from './Talents'

const ctx = vi.hoisted(() => ({ server: null as unknown, session: null as unknown }))
vi.mock('../lib/supabase', () => ({
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: ctx.session, loading: false }) }))
vi.mock('../components/NightSides', () => ({ default: () => null }))
vi.mock('../lib/godfat', async (original) => ({
  ...(await original<typeof import('../lib/godfat')>()),
  loadGodfatData: async () => ({ events: [], kinds: {}, cats: {}, gacha: {} }),
  groupEvents: () => ({ ongoing: [], upcoming: [], past: [], platinum: [], legend: [], otherCapsules: [] }),
  bannerNotice: () => null,
}))

let server: FakeServer
const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const show = (page: ReactNode) =>
  render(
    <MemoryRouter>
      <Layout>{page}</Layout>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.scrollIntoView = () => {}
  server = new FakeServer()
  ctx.server = server
  ctx.session = { user: { id: USER_ID, user_metadata: {} } }
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined) // so the next test starts with nothing loaded
  vi.useRealTimers()
})

it.each([
  ['Collection', <Collection />],
  ['Talents', <Talents />],
  ['Materials', <Materials />],
  ['Stages', <Stages />],
  ['Seed Tracker', <SeedTracker />],
])('%s offers a retry instead of an editable page when loading fails', async (_name, page) => {
  server.fail = (m) => (m === 'GET' ? SERVER_ERROR : null)
  show(page)
  await later(20_000)
  const main = document.querySelector('main')!
  expect(main.textContent).toContain('Failed to load')
  // "Try again" is the only control left, so nothing can be edited.
  expect([...main.querySelectorAll('button, input')].map((b) => b.textContent)).toEqual(['Try again'])
  server.fail = () => null
  fireEvent.click(screen.getByText('Try again'))
  await later(1_000)
  expect(main.textContent).not.toContain('Failed to load')
  expect(main.querySelectorAll('button').length).toBeGreaterThan(1)
})

it('locks the Roll Plan budget until it has loaded', async () => {
  server.fail = (m) => (m === 'GET' ? SERVER_ERROR : null)
  show(<RollPlan />)
  await later(20_000)
  const fields = () => [...document.querySelectorAll<HTMLInputElement>('main input[type=number]')]
  expect(fields().map((f) => f.disabled)).toEqual([true, true, true, true])
  server.fail = () => null
  fireEvent.click(screen.getByText('Try again'))
  await later(1_000)
  expect(fields().map((f) => f.disabled)).toEqual([false, false, false, false])
})

it('does not ask for a seed on the Roll Plan when the saved one failed to load', async () => {
  server.tables.user_seed_state = [{ user_id: USER_ID, seed: 222, last_id: 0, history: [] }]
  server.fail = (m, table) => (m === 'GET' && table === 'user_seed_state' ? SERVER_ERROR : null)
  show(<RollPlan />)
  await later(20_000)
  expect(screen.queryByText(/Enter your seed/)).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain('Failed to load your seed')
})

it('keeps an unsaved change in view across pages until it is saved', async () => {
  const view = show(<Collection />)
  await later(1_000)
  server.fail = (m) => (m === 'GET' ? null : SERVER_ERROR)
  fireEvent.click(screen.getAllByTitle('Mark owned')[0])
  await later(1_000)
  expect(screen.getByRole('alert').textContent).toContain('1 change is not saved yet')
  view.rerender(
    <MemoryRouter>
      <Layout>
        <Stages />
      </Layout>
    </MemoryRouter>,
  )
  await later(1_000)
  expect(screen.getByRole('alert').textContent).toContain('1 change is not saved yet')
  server.fail = () => null
  fireEvent.click(screen.getByText('Try again'))
  await later(100)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(server.tables.user_cats).toHaveLength(1)
})
