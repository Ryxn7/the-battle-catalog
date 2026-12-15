// Tiny TS runner for the verification scripts, so they can exercise the app's
// real modules (src/lib/optimizer, src/data/loader, JSON imports and all)
// instead of re-implementing their logic in plain JS and drifting from it.
//
// rolldown ships as a Vite 8 dependency, so this needs no extra install.
//
// `import.meta.glob` is a Vite compile-time feature, not a real function, so it
// blows up under any plain-Node runner. loader.ts uses it for the lazy per-
// sub-chapter strategy chunks, which no verification script needs — so we
// replace the call with an empty map. Anything that actually depends on lazy
// strategy data has to be checked in the browser, not here.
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
      name: 'stub-import-meta-glob',
      transform(code) {
        if (!code.includes('import.meta.glob')) return null
        // Keep it a CALL, not a parenthesized expression: the real call spans
        // lines and ends with a trailing comma, which calls allow and parens
        // do not.
        return {
          code: code.replace(
            /import\.meta\.glob\s*(<[\s\S]*?>)?\s*\(/g,
            '/* stubbed by run-ts.mjs */ (() => ({}))(',
          ),
        }
      },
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
