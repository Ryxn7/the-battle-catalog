// Turns the stack of a row in error_reports back into lines of our own code.
//
// The live site's code is squashed into files like assets/Stages-Ab12Cd34.js, so
// a report says where in those it went wrong. This builds the same code again
// with a map back to the source, and looks each place up.
//
//   git checkout <version from the row>
//   node scripts/explain-error.mjs < stack.txt      (the row's stack, pasted in a file)
//
// It needs .env.local like any build (made-up values will do, see README.md).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

/** Sources are written relative to the temporary folder. */
const sourcePath = (source) =>
  relative(process.cwd(), source.startsWith('file:') ? fileURLToPath(source) : join(outDir, 'assets', source))

const stack = readFileSync(0, 'utf8')
const outDir = mkdtempSync(join(tmpdir(), 'explain-error-'))
try {
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true, sourcemap: 'hidden' } })
  const files = readdirSync(join(outDir, 'assets')).filter((f) => f.endsWith('.js'))
  // The end of a name depends on the whole build, database address included.
  const withoutHash = (file) => file.replace(/-[\w-]{8}\.js$/, '')

  for (const line of stack.split('\n')) {
    const at = /assets\/([\w.-]+\.js):(\d+):(\d+)/.exec(line)
    if (!at) continue
    const [, file, row, column] = at
    const same = files.includes(file) ? [file] : files.filter((f) => withoutHash(f) === withoutHash(file))
    if (same.length === 0) console.log(`${file}: not in this build, is this the right version?`)
    for (const match of same) {
      const map = new SourceMap(JSON.parse(readFileSync(join(outDir, 'assets', `${match}.map`), 'utf8')))
      const { originalSource, originalLine } = map.findEntry(row - 1, column - 1)
      const where = originalSource ? `${sourcePath(originalSource)}:${originalLine + 1}` : 'unknown'
      console.log(`${where}${same.length > 1 ? `   (one of ${same.length} files called ${withoutHash(file)})` : ''}`)
    }
  }
} finally {
  rmSync(outDir, { recursive: true, force: true })
}
