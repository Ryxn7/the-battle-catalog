// Tiny TS runner for the verification scripts, so they can exercise the app's
// real modules (src/lib/optimizer, src/data/loader, JSON imports and all)
// instead of re-implementing their logic in plain JS and drifting from it.
//
// rolldown ships as a Vite 8 dependency, so this needs no extra install.
//
// `virtual:strategy` comes from a Vite plugin (data-plugin.ts) that doesn't run
// here. No verification script needs the strategy data, so it is empty. Anything
// that does has to be checked in the browser, not here.
//
// Usage: node scripts/run-ts.mjs scripts/verify-talent-queue.ts
import { rolldown } from 'rolldown'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { rmSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const entry = process.argv[2]
if (!entry) {
  console.error('usage: node scripts/run-ts.mjs <entry.ts>')
  process.exit(1)
}

const out = join(tmpdir(), `bc-run-${process.pid}-${Date.now()}.mjs`)

const bundle = await rolldown({
  input: resolve(ROOT, entry),
  platform: 'node',
  plugins: [
    {
      name: 'no-strategy',
      resolveId: (id) => (id === 'virtual:strategy' ? id : null),
      load: (id) => (id === 'virtual:strategy' ? 'export const PART = 10\nexport const parts = {}' : null),
    },
  ],
})

try {
  await bundle.write({ file: out, format: 'esm' })
  await import(pathToFileURL(out).href)
} finally {
  await bundle.close()
  rmSync(out, { force: true })
}
