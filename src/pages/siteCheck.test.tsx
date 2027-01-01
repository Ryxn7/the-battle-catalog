// @vitest-environment jsdom
// One test for each mistake found by clicking through the whole site.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Layout from '../components/Layout'
import { catById } from '../data/loader'
import type { GodfatData, GodfatEvent } from '../lib/godfat'
import { NO_POSITION, parseSeed, setDeviceState } from '../lib/seedState'
import { keepRowsOf } from '../lib/tableStore'
import { FakeServer, USER_ID } from '../test/fakeServer'
import SeedTracker from './SeedTracker'
import Stages from './Stages'

const ctx = vi.hoisted(() => ({
  server: null as unknown,
  session: null as unknown,
  ball: null as unknown,
}))
vi.mock('../lib/supabase', () => ({
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: ctx.session, loading: false }) }))
vi.mock('../components/NightSides', () => ({ default: () => null }))
vi.mock('../components/RollPlanner', () => ({ default: () => null }))
vi.mock('../lib/godfat', async (original) => ({
  ...(await original<typeof import('../lib/godfat')>()),
  loadGodfatData: async () => ctx.ball,
}))

const event = (key: string, startOn: string, endOn: string): GodfatEvent => ({
  key, startOn, endOn, name: `Banner ${key}`, id: 1, rare: 7000, supa: 2500, uber: 500,
  guaranteed: false, stepUp: false, rate: 'no_legend', capsule: null,
})

let server: FakeServer
beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  server = new FakeServer()
  ctx.server = server
  ctx.session = { user: { id: USER_ID, user_metadata: {} } }
  ctx.ball = {
    cats: { 1: { name: ['R'], rarity: 2 }, 2: { name: ['S'], rarity: 3 }, 3: { name: ['U'], rarity: 4 } },
    gacha: { 1: [1, 2, 3] },
    gachaRate: {},
    events: [event('old', '2020-01-01', '2020-01-05'), event('now', '2020-02-01', '2099-01-01')],
    kinds: { readable: true },
    fetchedAt: '',
  } as unknown as GodfatData
})
afterEach(() => {
  cleanup()
  keepRowsOf(undefined)
  setDeviceState({ ...NO_POSITION, eventKey: '' })
  vi.unstubAllGlobals()
})

it('opens a tab at its top, and leaves the browser to restore the place on Back', async () => {
  const scrollTo = vi.fn()
  vi.stubGlobal('scrollTo', scrollTo)
  let go: ReturnType<typeof useNavigate>
  function Page() {
    go = useNavigate()
    return null
  }
  render(
    <MemoryRouter initialEntries={['/collection']}>
      <Layout>
        <Page />
      </Layout>
    </MemoryRouter>,
  )
  expect(scrollTo).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Materials'))
  expect(scrollTo.mock.calls).toEqual([[0, 0]])
  await act(async () => go(-1))
  expect(scrollTo).toHaveBeenCalledTimes(1)
})

const showSeed = async () => {
  server.tables.user_seed_state = [{ user_id: USER_ID, seed: 222, last_id: 0, history: [] }]
  render(
    <MemoryRouter>
      <SeedTracker />
    </MemoryRouter>,
  )
  const picker = await screen.findByLabelText<HTMLSelectElement>('Gacha banner')
  return picker.selectedOptions[0].text
}

it('shows the current banner when the one picked earlier is gone', async () => {
  setDeviceState({ eventKey: 'removed-by-godfat' })
  expect(await showSeed()).toContain('Banner now')
  expect(screen.queryByText(/no pool data/)).toBeNull()
  expect(document.querySelectorAll('tbody tr').length).toBeGreaterThan(0)
})

it('names the banner it is showing even when that one ended long ago', async () => {
  setDeviceState({ eventKey: 'old' })
  expect(await showSeed()).toContain('Banner old')
})

it('refuses a number too big to be a seed instead of rolling a different one', async () => {
  expect(parseSeed('4294967295')).toBe(4294967295)
  expect(parseSeed('4294967296')).toBeNull()
  await showSeed()
  fireEvent.change(screen.getByDisplayValue('222'), { target: { value: '99999999999' } })
  expect(screen.getByText(/too big to be a seed/)).toBeTruthy()
  expect(document.querySelectorAll('tbody tr')).toHaveLength(0)
})

const showStage = async () => {
  render(
    <MemoryRouter>
      <Stages />
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByText('Catfruit & Growing Stages'))
  fireEvent.click(screen.getByTitle(/ for Fish Maniac$/))
}

it('offers a retry when a stage strategy fails to download, not "no strategy"', async () => {
  vi.doMock('../data/16.0.0/strategy/growing_14046.json', () => {
    throw new Error('offline')
  })
  await showStage()
  const retry = await screen.findByText('Try again')
  expect(screen.queryByText(/No wiki strategy/)).toBeNull()
  vi.doUnmock('../data/16.0.0/strategy/growing_14046.json')
  fireEvent.click(retry)
  expect(await screen.findByText(/The fewer Waves the Berserkory releases/)).toBeTruthy()
})

it('shows every strength an enemy comes at in a stage', async () => {
  await showStage()
  // Croco is the boss at 200% and joins again at 3,000%.
  expect(await screen.findByText('200% / 3,000%')).toBeTruthy()
})

it('counts talent levels as levels, not NP', async () => {
  const { default: TalentCard } = await import('../components/TalentCard')
  const { talentsFor } = await import('../data/loader')
  const cat = [...catById.values()].find((c) => talentsFor(c.id).length > 0)!
  render(<TalentCard cat={cat} catLevel={60} getLevel={() => 1} setLevel={() => {}} />)
  expect(screen.getByText(/^\d+\/\d+ levels$/)).toBeTruthy()
})

it('gives every grid a column that can shrink on a phone', () => {
  // Without a base `grid-cols-*`, one long unbroken line widens the whole page.
  const files = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true })
  const loose = Object.entries(files).flatMap(([file, text]) =>
    [...text.matchAll(/(["'`])((?:(?!\1)[^\n])*\bgrid\b(?:(?!\1)[^\n])*:grid-cols-(?:(?!\1)[^\n])*)\1/g)]
      .filter((m) => !/(^|\s)grid-cols-/.test(m[2]))
      .map((m) => `${file}: ${m[2]}`),
  )
  expect(Object.keys(files).length).toBeGreaterThan(20)
  expect(loose).toEqual([])
})
