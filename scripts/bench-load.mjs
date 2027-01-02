// Page-load benchmark. Serves one or more builds locally, opens them in a real
// (headless) Chromium on a simulated mid-range phone, and reports medians.
//
// Nothing here touches the live site or the real database: Supabase is a stub
// on localhost that returns a made-up account, and wiki icons are blocked.
// Builds take turns (A, B, A, B, …) so a busy moment on the machine hits both.
//
//   npm install --no-save playwright && npx playwright install chromium
//   VITE_SUPABASE_URL=https://localhost:4999 \
//     VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test npm run build
//   node scripts/bench-load.mjs --runs 15 before=/path/to/old/dist after=dist
//
// Conditions: 1.6 Mbps down, 150 ms added latency, CPU slowed 4x, 412x823
// viewport, HTTP/2 + Brotli, empty cache for every "cold" run.
//
// The `use-*` scenarios time actions inside tabs that have already downloaded,
// such as searching or opening a stage: `--only use-stages,use-collection`.
import { createSecureServer } from 'node:http2'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { brotliCompressSync, constants } from 'node:zlib'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i < 0 ? fallback : args.splice(i, 2)[1]
}
const RUNS = Number(flag('runs', 15))
const ONLY = flag('only', null)
const OUT = flag('out', null)
const builds = args.map((a) => {
  const [name, dir] = a.split('=')
  return { name, dir: resolve(dir) }
})
if (builds.length === 0) {
  console.error('usage: node scripts/bench-load.mjs [--runs 15] [--only name] [--out file] name=dist …')
  process.exit(1)
}

const API_PORT = 4999
const NETWORK = { offline: false, latency: 150, downloadThroughput: (1.6e6 / 8) * 0.9, uploadThroughput: 750e3 / 8 }

/* ── Local HTTPS servers ───────────────────────────────────────────────── */

const tmp = mkdtempSync(join(tmpdir(), 'bc-bench-'))
execFileSync('openssl', [
  'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost',
  '-keyout', join(tmp, 'k.pem'), '-out', join(tmp, 'c.pem'),
], { stdio: 'ignore' })
const tls = { key: readFileSync(join(tmp, 'k.pem')), cert: readFileSync(join(tmp, 'c.pem')), allowHTTP1: true }

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
}

function serveBuild(dir, port) {
  const packed = new Map()
  const server = createSecureServer(tls, (req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0])
    let file = resolve(dir, `.${path}`)
    if (!(file.startsWith(dir + sep) && existsSync(file) && statSync(file).isFile())) file = join(dir, 'index.html')
    if (!packed.has(file)) {
      const raw = readFileSync(file)
      const text = /\.(html|js|css|webmanifest|json)$/.test(file)
      packed.set(file, {
        text,
        body: text ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }) : raw,
      })
    }
    const { text, body } = packed.get(file)
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'public, max-age=0, must-revalidate',
      ...(text && { 'content-encoding': 'br' }),
    })
    res.end(body)
  })
  return new Promise((r) => server.listen(port, () => r(server)))
}

// A made-up mid-game account: every other cat owned, some talents and stages.
const data = (f) => JSON.parse(readFileSync(new URL(`../src/data/16.0.0/${f}.json`, import.meta.url), 'utf8'))
const allCats = data('cats')
const talents = data('talents')
const TABLES = {
  user_cats: allCats.filter((_, i) => i % 2 === 0).map((c) => ({ cat_id: c.id, owned: true, form: Math.min(1, c.forms.length - 1), level: 30, plus_level: 0 })),
  user_talents: Object.entries(talents).filter((_, i) => i % 3 === 0).map(([id, t]) => ({ cat_id: Number(id), talent_id: t[0].id, level: 1 })),
  user_materials: data('materials').materials.map((m, i) => ({ material_id: m.id, quantity: i % 7 })),
  user_stage_progress: data('stages').categories.flatMap((c) => c.subChapters).filter((_, i) => i % 2 === 0).map((s) => ({ stage_id: s.id, cleared: true, stars: 1 })),
}
const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'bench@example.com', user_metadata: { full_name: 'Bench User' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' }

const api = createSecureServer(tls, (req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, x-client-info, accept-profile, content-profile, content-type, prefer, x-supabase-api-version', 'access-control-allow-methods': '*', 'access-control-max-age': '600' }
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  const path = req.url.split('?')[0]
  const body = path === '/auth/v1/token' ? session : path.startsWith('/auth/') ? user : (TABLES[path.split('/').pop()] ?? [])
  res.writeHead(200, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(body))
})
await new Promise((r) => api.listen(API_PORT, r))

/* ── Signed-in session, as supabase-js stores it ───────────────────────── */

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 86400
const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.c2ln`,
  refresh_token: 'bench', token_type: 'bearer', expires_in: 86400, expires_at: exp, user,
}

// Sign-ins last an hour, so most visits start by renewing one that has run out.
const expiredSession = { ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }

/* ── Scenarios ─────────────────────────────────────────────────────────── */

// "ready" is the moment real content (not a loading line) is on screen.
const SCENARIOS = [
  { name: 'sign-in', path: '/', signedIn: false, ready: 'h1' },
  { name: 'dashboard', path: '/', signedIn: true, ready: 'main h1' },
  { name: 'collection', path: '/collection', signedIn: true, ready: 'main h1' },
  { name: 'optimizer', path: '/optimizer', signedIn: true, ready: 'main h1' },
  { name: 'stages', path: '/stages', signedIn: true, ready: 'main h1' },
  { name: 'tiers', path: '/tiers', signedIn: true, ready: 'main h1' },
  // Second visit: browser and service-worker caches are already filled.
  { name: 'dashboard-repeat', path: '/', signedIn: true, ready: 'main h1', repeat: true },
  { name: 'stages-repeat', path: '/stages', signedIn: true, ready: 'main h1', repeat: true },
  // Second visit, more than an hour later.
  { name: 'dashboard-expired', path: '/', signedIn: true, ready: 'main h1', repeat: true, expired: true },
  { name: 'stages-expired', path: '/stages', signedIn: true, ready: 'main h1', repeat: true, expired: true },
  // Tab clicks from a settled dashboard. Only the last click is timed.
  { name: 'tab-to-collection', path: '/', signedIn: true, ready: 'main h1', clicks: ['/collection'] },
  { name: 'tab-to-optimizer', path: '/', signedIn: true, ready: 'main h1', clicks: ['/optimizer'] },
  { name: 'tab-to-stages', path: '/', signedIn: true, ready: 'main h1', clicks: ['/stages'] },
  { name: 'tab-back-to-dashboard', path: '/', signedIn: true, ready: 'main h1', clicks: ['/tiers', '/'] },
].filter((s) => !ONLY || ONLY.split(',').includes(s.name))

// Using a tab once it is open: the time from an action to the screen showing its
// result. `do` and `until` run in the page, where `btn(text)` finds a button and
// `type(text)` fills the search box. Actions without a name are untimed setup.
const TAB_TITLES = { '/collection': 'Collection', '/talents': 'Talents', '/optimizer': 'Optimizer', '/materials': 'Materials', '/combos': 'Combos', '/stages': 'Stages', '/tiers': 'Tier List', '/': 'Welcome' }
const USE = [
  // Every tab in turn, after all of them have downloaded in the background.
  { name: 'use-tabs', path: '/', actions: Object.entries(TAB_TITLES).map(([path, title]) => ({
    name: `switch to ${title}`,
    do: `document.querySelector('nav a[href="${path}"]').click()`,
    until: `document.querySelector('main h1')?.textContent.includes('${title}')`,
  })) },
  { name: 'use-stages', path: '/stages', actions: [
    { name: 'open Stories of Legend', do: `btn('Stories of Legend').click()`, until: `btn('The Legend Begins') || [...document.querySelectorAll('main span')].some((e) => e.textContent === 'The Legend Begins')` },
    { name: 'tick one crown', do: `document.querySelector('[aria-label="The Legend Begins 2 of 4 crowns"]').click()` },
    { do: `document.querySelectorAll('main section button[aria-expanded="false"]').forEach((b) => b.click())` },
    { name: 'tick one crown, all chapters open', do: `document.querySelector('[aria-label="The Legend Begins 3 of 4 crowns"]').click()` },
    { name: 'open stage details', press: `[title="Stage-by-stage enemies and strategy for The Legend Begins"]`, do: `document.querySelector('[title="Stage-by-stage enemies and strategy for The Legend Begins"]').click()`, until: `document.querySelector('[role=dialog] h3') && !document.querySelector('[role=dialog]').textContent.includes('Loading str')` },
    { name: 'pick another stage', do: `document.querySelectorAll('[role=dialog] button[aria-pressed]')[2].click()` },
    { do: `document.querySelector('[role=dialog] [aria-label=Close]').click()`, until: `!document.querySelector('[role=dialog]')` },
    { name: 'open Heavenly Tower details', press: `[title$="strategy for Heavenly Tower"]`, do: `document.querySelector('[title$="strategy for Heavenly Tower"]').click()`, until: `document.querySelector('[role=dialog] h3') && !document.querySelector('[role=dialog]').textContent.includes('Loading str')` },
    { name: 'close stage details', do: `document.querySelector('[role=dialog] [aria-label=Close]').click()`, until: `!document.querySelector('[role=dialog]')` },
  ] },
  { name: 'use-collection', path: '/collection', actions: [
    { name: 'mark a cat owned', do: `document.querySelector('main [aria-label="Not owned, click to mark owned"]').click()` },
    { name: 'open a cat', do: `document.querySelector('main [aria-label$="show details"]').click()` },
    { name: 'search, first letter', do: `type('a')` },
    { name: 'search, second letter', do: `type('an')` },
    { name: 'clear search', do: `type('')` },
  ] },
  { name: 'use-talents', path: '/talents', actions: [
    { name: 'show all cats', do: `btn('All with talents').click()` },
    { name: 'search, first letter', do: `type('a')` },
  ] },
  { name: 'use-combos', path: '/combos', actions: [
    { name: 'search, first letter', do: `type('a')` },
    { name: 'clear search', do: `type('')` },
  ] },
  { name: 'use-optimizer', path: '/optimizer', actions: [
    { name: 'show the whole queue', do: `btn('more').click()` },
    { name: 'show every build', do: `btn('Show builds').click()` },
  ] },
  { name: 'use-tiers', path: '/tiers', actions: [
    { name: 'search, first letter', do: `type('a')` },
    { name: 'clear search', do: `type('')` },
  ] },
].filter((s) => !ONLY || ONLY.split(',').includes(s.name))

const act = async ({ action, until, press }) => {
  window.btn = (text) => [...document.querySelectorAll('main button')].find((b) => b.textContent.includes(text))
  window.type = (text) => {
    const input = document.querySelector('main input[type=search], main input[type=text], main input:not([type])')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  // A frame, then a task after it: the browser has painted the result.
  const painted = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
  await painted()
  if (press) {
    // A real tap: the finger is down for a moment before the click counts.
    document.querySelector(press).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 80))
  }
  const start = performance.now()
  eval(action)
  for (;;) {
    await painted()
    if (!until || eval(until)) return performance.now() - start
  }
}

const observe = `(() => {
  const m = (window.__m = { fcp: 0, lcp: 0, cls: 0, blocking: 0, ready: 0 })
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') m.fcp = e.startTime }).observe({ type: 'paint', buffered: true })
  new PerformanceObserver((l) => { for (const e of l.getEntries()) m.lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) m.cls += e.value }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver((l) => { for (const e of l.getEntries()) m.blocking += Math.max(0, e.duration - 50) }).observe({ type: 'longtask', buffered: true })
  const poll = () => {
    if (!m.ready && document.querySelector(window.__ready)) m.ready = performance.now()
    if (!m.ready) requestAnimationFrame(poll)
  }
  requestAnimationFrame(poll)
})()`

const browser = await chromium.launch({
  args: ['--ignore-certificate-errors'],
})

async function use(build, s) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 412, height: 823 }, serviceWorkers: 'block' })
  await context.addInitScript(`localStorage.setItem('sb-localhost-auth-token', ${JSON.stringify(JSON.stringify(session))})`)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setBlockedURLs', { urls: ['*static.wikitide.net*'] })
  await page.goto(`https://localhost:${build.port}${s.path}`)
  await page.waitForSelector('main h1')
  await page.waitForTimeout(4000) // let the other tabs finish downloading
  await cdp.send('Network.emulateNetworkConditions', NETWORK)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const times = {}
  for (const a of s.actions) {
    const ms = await page.evaluate(act, { action: a.do, until: a.until, press: a.press })
    if (a.name) times[a.name] = ms
    await page.waitForTimeout(600) // past the save delay
  }
  await context.close()
  if (errors.length) throw new Error(`${build.name}/${s.name}: ${errors.join('; ')}`)
  return times
}

async function once(build, s) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 412, height: 823 },
    serviceWorkers: s.repeat ? 'allow' : 'block',
  })
  const origin = `https://localhost:${build.port}`
  await context.addInitScript(`window.__ready = ${JSON.stringify(s.ready)}; ${
    s.signedIn ? `localStorage.setItem('sb-localhost-auth-token', ${JSON.stringify(JSON.stringify(s.expired ? expiredSession : session))})` : ''
  }; ${observe}`)
  let page = await context.newPage()
  if (s.repeat) {
    // Two visits: the first installs the worker, the second fills its cache.
    for (let i = 0; i < 2; i++) {
      await page.goto(origin + s.path)
      await page.waitForSelector(s.ready)
      await page.waitForLoadState('networkidle')
      await page.waitForTimeout(1200) // the copy for the next visit is written after a second
    }
    await page.close()
    page = await context.newPage()
  }
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setBlockedURLs', { urls: ['*static.wikitide.net*'] })
  await cdp.send('Network.emulateNetworkConditions', NETWORK)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const kinds = new Map()
  const sizes = { js: 0, total: 0, requests: 0 }
  let counting = true
  cdp.on('Network.responseReceived', (e) => {
    if (new URL(e.response.url).port === String(build.port)) kinds.set(e.requestId, e.response.mimeType)
  })
  cdp.on('Network.loadingFinished', (e) => {
    if (!counting || !kinds.has(e.requestId)) return
    sizes.requests++
    sizes.total += e.encodedDataLength
    if (/javascript/.test(kinds.get(e.requestId))) sizes.js += e.encodedDataLength
  })
  await page.goto(origin + s.path, { waitUntil: 'commit' })
  await page.waitForFunction('window.__m && window.__m.ready > 0', null, { timeout: 60000 })
  counting = false // only what had to arrive before the page was usable
  const atReady = { jsKB: sizes.js / 1000, totalKB: sizes.total / 1000, requests: sizes.requests }
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
  let click
  for (const to of s.clicks ?? []) {
    click = await page.evaluate(async (to) => {
      const start = performance.now()
      const before = document.querySelector('main h1').textContent
      document.querySelector(`nav a[href="${to}"]`).click()
      for (;;) {
        await new Promise((r) => requestAnimationFrame(r))
        const h1 = document.querySelector('main h1')
        if (h1 && h1.textContent !== before) return performance.now() - start
      }
    }, to)
    await page.waitForTimeout(500)
  }
  const m = await page.evaluate(() => window.__m)
  await context.close()
  if (errors.length) throw new Error(`${build.name}/${s.name}: ${errors.join('; ')}`)
  return { ready: m.ready, fcp: m.fcp, lcp: m.lcp, blocking: m.blocking, cls: m.cls, ...atReady, ...(s.clicks && { click }) }
}

const median = (xs) => {
  const v = [...xs].sort((a, b) => a - b)
  const i = v.length >> 1
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2
}

let port = 5100
for (const b of builds) {
  b.port = port++
  b.server = await serveBuild(b.dir, b.port)
}
const report = []
for (const s of SCENARIOS) {
  const runs = Object.fromEntries(builds.map((b) => [b.name, []]))
  for (const b of builds) await once(b, s) // warm-up, thrown away
  for (let i = 0; i < RUNS; i++) for (const b of builds) runs[b.name].push(await once(b, s))
  for (const b of builds) {
    const row = { scenario: s.name, build: b.name }
    for (const k of Object.keys(runs[b.name][0])) row[k] = +median(runs[b.name].map((r) => r[k])).toFixed(k === 'cls' ? 3 : 0)
    const r = runs[b.name].map((x) => x.ready)
    row.readyRange = `${Math.round(Math.min(...r))}-${Math.round(Math.max(...r))}`
    if (s.clicks) {
      const c = runs[b.name].map((x) => x.click)
      row.clickRange = `${Math.round(Math.min(...c))}-${Math.round(Math.max(...c))}`
    }
    report.push({ ...row, runs: runs[b.name] })
  }
}
const usage = []
for (const s of USE) {
  const runs = Object.fromEntries(builds.map((b) => [b.name, []]))
  for (let i = 0; i < RUNS; i++) for (const b of builds) runs[b.name].push(await use(b, s))
  for (const { name } of s.actions.filter((a) => a.name)) {
    const row = { tab: s.path, action: name }
    for (const b of builds) {
      const t = runs[b.name].map((r) => r[name])
      row[b.name] = Math.round(median(t))
      row[`${b.name}Range`] = `${Math.round(Math.min(...t))}-${Math.round(Math.max(...t))}`
    }
    usage.push(row)
  }
}
if (usage.length) console.table(usage)
if (report.length) console.table(report.map(({ runs, ...row }) => row))
if (OUT) writeFileSync(OUT, JSON.stringify({ date: new Date().toISOString(), runs: RUNS, chromium: browser.version(), report, usage }, null, 1))
await browser.close()
for (const b of builds) b.server.close()
api.close()
process.exit(0)
