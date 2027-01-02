// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { FakeServer } from '../test/fakeServer'

const ctx = vi.hoisted(() => ({ server: null as unknown }))
vi.mock('./supabase', () => ({
  get supabase() {
    return (ctx.server as { client: unknown }).client
  },
}))

let server: FakeServer
let lib: typeof import('./errorReports')
const settle = () => new Promise((done) => setTimeout(done, 20))
const reports = () => server.requests.filter((r) => r.table === 'report_error').map((r) => r.body[0])

beforeEach(async () => {
  vi.resetModules() // what was already sent is kept per visit
  const { FakeServer } = await import('../test/fakeServer')
  ctx.server = server = new FakeServer()
  lib = await import('./errorReports')
  window.history.replaceState(null, '', '/stages?who=me#access_token=secret')
})
afterEach(cleanup)

const errorAt = (message: string, ...places: string[]) =>
  Object.assign(new TypeError(message), { stack: [`TypeError: ${message}`, ...places.map((p) => `    at x (${p})`)].join('\n') })
const OURS = `${window.location.origin}/assets/Stages-Ab12Cd34.js:1:200`

it('sends the error, tab and browser, and nothing about the player', async () => {
  await lib.reportError('crash', errorAt('no cat for bob.smith@mail.com', OURS))
  expect(reports()).toEqual([
    {
      p_kind: 'crash',
      p_message: 'TypeError: no cat for [email]',
      p_page: '/stages',
      p_stack: '    at x (/assets/Stages-Ab12Cd34.js:1:200)',
      p_browser: expect.stringMatching(/ on /),
      p_version: 'unknown',
    },
  ])
  expect(JSON.stringify(reports())).not.toMatch(/secret|who=me|user-a|bob/)
})

it.each([
  ['at https://x.co/cb?code=abc#access_token=eyJhbGci.x.y now', 'at https://x.co/cb now'],
  ['redirect /#access_token=abc', 'redirect /'],
  ['row 3fa85f64-5717-4562-b3fc-2c963f66afa6 missing', 'row [id] missing'],
  ['token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.c2ln', 'token [id]'],
  [`Unexpected token 'B', ..."name":"Bob "x" is not valid JSON`, `Unexpected token 'B', ..."…" is not valid JSON`],
  ['invalid input syntax for type integer: "my secret"', 'invalid input syntax for type integer'],
  ['value "99999999999" is out of range for type integer', 'value is out of range for type integer'],
  ['violates check constraint "user_stage_progress_stage_id_check"', 'violates check constraint "user_stage_progress_stage_id_check"'],
])('cleans %s', (text, clean) => {
  expect(lib.withoutPersonalInfo(text)).toBe(clean)
})

it('sends nothing for the demo or a signed-out visitor', async () => {
  server.signedInAs = null
  await lib.reportError('crash', new Error('x'))
  expect(server.requests).toEqual([])
})

it('sends each error once, and five at most', async () => {
  for (let i = 0; i < 20; i++) await lib.reportError('crash', new Error(`e${i >> 1}`))
  expect(reports()).toHaveLength(5)
})

it('stays silent when the report itself fails', async () => {
  server.fail = () => ({ status: 404, body: { code: 'PGRST202', message: 'no function' } })
  await expect(lib.reportError('crash', new Error('x'))).resolves.toBeUndefined()
  server.client.auth.getSession = () => Promise.reject(new Error('broken'))
  await expect(lib.reportError('crash', new Error('y'))).resolves.toBeUndefined()
})

it('reports uncaught errors from our code only, and not a dropped connection', async () => {
  const stop = lib.watchForErrors()
  const uncaught = (error: unknown) => window.dispatchEvent(Object.assign(new Event('error'), { error }))
  const rejected = (reason: unknown) => window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
  uncaught(errorAt('extension', 'chrome-extension://abc/a.js:1:1'))
  uncaught(errorAt('injected', `${window.location.origin}/:1:1`))
  uncaught(null)
  rejected(errorAt('Failed to fetch', OURS))
  rejected('a string')
  uncaught(errorAt('ours', OURS))
  rejected(errorAt('ours too', OURS))
  await settle()
  stop()
  expect(reports().map((r) => r.p_message)).toEqual(['TypeError: ours', 'TypeError: ours too'])
})

it('reports what the database refused, but not being offline or signed out', async () => {
  lib.reportRefusal('save', { message: 'Failed to fetch' })
  lib.reportRefusal('load', { message: 'JWT expired', code: 'PGRST303' })
  lib.reportRefusal('save', { message: 'violates check constraint "level"', code: '23514' })
  await settle()
  expect(reports().map((r) => [r.p_kind, r.p_message])).toEqual([['save', '23514: violates check constraint "level"']])
})

it('hears about a refused save and a refused load', async () => {
  const refused = { message: 'permission denied for table user_cats', code: '42501' }
  const { saveQueues } = await import('./saveQueue')
  const { storeFor } = await import('./tableStore')
  const queueFor = saveQueues<number, number>(async () => ({ error: refused }))
  queueFor('user-a').put([[1, 1]])
  await queueFor('user-a').flush()
  const load = async () => ({ data: null, error: refused })
  storeFor({ label: 'cats', load, sample: () => new Map(), queueFor, apply: (_, v: number) => v }, 'user-a').open()
  await settle()
  expect(reports().map((r) => r.p_kind)).toEqual(['save', 'load'])
})

it('shows a way out instead of a blank page when a tab crashes, and reports it', async () => {
  const { default: CrashGuard } = await import('../components/CrashGuard')
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  const Broken = () => {
    throw new Error('cannot draw')
  }
  render(
    <CrashGuard>
      <Broken />
    </CrashGuard>,
  )
  quiet.mockRestore()
  expect(screen.getByText('Reload')).toBeTruthy()
  await settle()
  expect(reports().map((r) => [r.p_kind, r.p_message])).toEqual([['crash', 'Error: cannot draw']])
})

it('names the browser without the details that tell people apart', () => {
  const like = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
  expect(lib.browserName(`Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) ${like} Version/18.1 Mobile/15E148 Safari/604.1`)).toBe('Safari 18 on iPhone')
  expect(lib.browserName(`Mozilla/5.0 (Linux; Android 14; SM-S911B) ${like} Chrome/130.0.0.0 Mobile Safari/537.36`)).toBe('Chrome 130 on Android')
  expect(lib.browserName(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${like} Chrome/130.0.0.0 Safari/537.36 Edg/130.0.1`)).toBe('Edge 130 on Windows')
})
