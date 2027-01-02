// Makes public/preview.png, the picture chat apps show under a link to the site:
// the name on the left, the sample account's shared page on the right.
//
// Playwright isn't a dependency of this project, so install it somewhere first.
// Run it against a build, which has the sample account (see README.md):
//
//   npm run build && npx vite preview --port 4173
//   node scripts/preview-image.mjs http://localhost:4173
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const site = process.argv[2] ?? 'http://localhost:4173'
const out = fileURLToPath(new URL('../public/preview.png', import.meta.url))

const proxy = process.env.HTTPS_PROXY
const browser = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost' } } : {})
const shot = await browser.newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 2, ignoreHTTPSErrors: true })
await shot.goto(`${site}/c/sample`)
await shot.getByRole('heading', { name: 'Legend Rare' }).waitFor()
await shot.waitForTimeout(3000) // the cats' icons
const page = (await shot.screenshot()).toString('base64')

// The site's own page carries the fonts and colours, so draw on top of it.
const card = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await card.goto(`${site}/c/sample`)
await card.getByRole('heading', { name: 'Legend Rare' }).waitFor()
await card.evaluate((image) => {
  document.getElementById('root').innerHTML = `
    <div style="position:relative;width:1200px;height:630px;overflow:hidden">
      <div style="position:absolute;left:72px;top:0;height:630px;width:480px;display:flex;flex-direction:column;justify-content:center">
        <h1 style="font-size:76px;line-height:1.02;font-weight:600;color:var(--color-zinc-100)">The Battle <span style="color:var(--color-accent)">Cat</span>alog</h1>
        <p style="margin-top:26px;font-size:30px;line-height:1.4;color:var(--color-zinc-300)">Track your Battle Cats collection and plan what to do next.</p>
      </div>
      <img src="data:image/png;base64,${image}" style="position:absolute;left:610px;top:64px;width:640px;border-radius:20px;box-shadow:0 0 0 1px rgb(255 255 255 / .12),0 30px 80px rgb(0 0 0 / .7)">
    </div>`
}, page)
await card.evaluate(() => document.fonts.ready)
await card.waitForTimeout(300)
await card.screenshot({ path: out })
await browser.close()
