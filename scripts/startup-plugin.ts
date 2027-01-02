// Starts the slow parts of opening the site from index.html itself.
//
// Without this they queue: the app's own code, then the page's code, then the
// player's rows, each a round trip that only starts when the one before it has
// run. A small inline script asks for all three at once, for players who are
// already signed in. Everyone else downloads nothing extra.
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { firstRequests, PAGE_TABLES } from '../src/lib/firstRequests.ts'

type Chunk = { type: string; isEntry?: boolean; facadeModuleId?: string | null; imports?: string[] }

export default function startup(env: { url?: string; key?: string }): Plugin {
  return {
    name: 'startup',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle || !env.url || !env.key) return html
        const chunks = bundle as unknown as Record<string, Chunk>
        const source = readFileSync(new URL('../src/lib/pages.tsx', import.meta.url), 'utf8')
        const pages = [...source.matchAll(/'(\/\w*)': \(\) => import\('\.\.(\/pages\/\w+)'\)/g)]

        // Chunk names once, and pages as positions in that list.
        const files: string[] = []
        const plan: Record<string, [number[], string[]]> = {}
        for (const [, path, module] of pages) {
          const entry = Object.keys(chunks).find((f) => chunks[f].facadeModuleId?.endsWith(`/src${module}.tsx`))
          if (!entry || !PAGE_TABLES[path]) throw new Error(`startup: nothing known about ${path}`)
          const needed = new Set<string>()
          const visit = (file: string) => {
            if (needed.has(file) || chunks[file]?.type !== 'chunk' || chunks[file].isEntry) return
            needed.add(file)
            chunks[file].imports?.forEach(visit)
          }
          visit(entry)
          plan[path] = [
            [...needed].map((f) => (files.includes(f) ? files.indexOf(f) : files.push(f) - 1)),
            firstRequests(path),
          ]
        }
        if (pages.length !== Object.keys(PAGE_TABLES).length) throw new Error('startup: pages.tsx has changed shape')

        return [
          {
            tag: 'script',
            children: `(${run})(${JSON.stringify(plan)},${JSON.stringify(files)},${JSON.stringify(env.url)},${JSON.stringify(env.key)})`.replace(/<\//g, '<\\/'),
            injectTo: 'head-prepend',
          },
        ]
      },
    },
  }
}

/** Runs in the browser, as text: it can use nothing from outside itself. */
const run = `function(plan, files, url, key) {
  try {
    var page = plan[location.pathname]
    var saved = localStorage.getItem('sb-' + new URL(url).hostname.split('.')[0] + '-auth-token')
    if (!page || !saved) return
    var link = function (rel, href) {
      var el = document.createElement('link')
      el.rel = rel
      el.href = href
      el.crossOrigin = ''
      document.head.appendChild(el)
    }
    link('preconnect', url)
    page[0].forEach(function (i) { link('modulepreload', '/' + files[i]) })
    // A sign-in about to run out is renewed first, and the rows wait for that.
    var session = JSON.parse(saved)
    if (!(session.expires_at * 1000 > Date.now() + 120000)) return
    var rows = {}
    page[1].forEach(function (path) {
      var address = url.replace(/\\/$/, '') + '/rest/v1/' + path
      rows[address] = fetch(address, {
        headers: { apikey: key, Authorization: 'Bearer ' + session.access_token }
      }).catch(function () { return null })
    })
    window.__early = { token: session.access_token, at: Date.now(), rows: rows }
  } catch (e) {}
}`
