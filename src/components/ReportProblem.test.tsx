// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeServer, SERVER_ERROR, USER_ID } from '../test/fakeServer'
import Layout from './Layout'

const ctx = vi.hoisted(() => ({ server: null as unknown, session: null as unknown }))
vi.mock('../lib/supabase', () => ({
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ session: ctx.session, loading: false, demo: !ctx.session }) }))
vi.mock('./NightSides', () => ({ default: () => null }))

let server: FakeServer
const show = () => render(<MemoryRouter><Layout>page</Layout></MemoryRouter>)
const write = (text: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {}
  ctx.server = server = new FakeServer()
  ctx.session = { user: { id: USER_ID, user_metadata: {} } }
})
afterEach(cleanup)

it('sends what the player wrote, with no account', async () => {
  show()
  fireEvent.click(screen.getByText('Report a problem'))
  expect(screen.getByText('Send')).toHaveProperty('disabled', true)
  write('Bahamut is missing')
  fireEvent.click(screen.getByText('Send'))
  await screen.findByText(/your report was sent/)
  expect(server.requests.map((r) => [r.table, r.body[0]])).toEqual([
    ['send_player_report', { p_message: 'Bahamut is missing', p_page: '/', p_browser: expect.any(String), p_version: 'unknown' }],
  ])
})

it('keeps the text and says so when it was not saved', async () => {
  server.fail = () => SERVER_ERROR
  show()
  fireEvent.click(screen.getByText('Report a problem'))
  write('still here')
  fireEvent.click(screen.getByText('Send'))
  await screen.findByText(/didn’t send/)
  fireEvent.click(screen.getByRole('dialog')) // a stray tap outside
  expect(screen.getByRole('textbox')).toHaveProperty('value', 'still here')
})

it('is in the list of all tabs too, and nowhere in the demo', () => {
  show()
  fireEvent.click(screen.getByLabelText('Show all tabs'))
  fireEvent.click(screen.getAllByText('Report a problem').at(-1)!)
  expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Report a problem')
  cleanup()
  ctx.session = null
  show()
  expect(screen.queryByText('Report a problem')).toBeNull()
})
