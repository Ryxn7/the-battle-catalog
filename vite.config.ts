import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import dataPlugins from './scripts/data-plugin.ts'
import startup from './scripts/startup-plugin.ts'

const unused = fileURLToPath(new URL('./src/lib/noSupabaseExtras.ts', import.meta.url))

/**
 * Writes the commit into index.html, for error reports. Not into the code: that
 * would rename every file on every deploy, and players would download it all again.
 */
const buildVersion: Plugin = {
  name: 'build-version',
  apply: 'build',
  transformIndexHtml() {
    let commit = process.env.VERCEL_GIT_COMMIT_SHA
    try {
      commit ||= execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
    } catch {
      /* not a git checkout */
    }
    return [{ tag: 'meta', attrs: { name: 'build', content: commit?.slice(0, 7) ?? 'unknown' }, injectTo: 'head' }]
  },
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [
      react(),
      tailwindcss(),
      ...dataPlugins,
      buildVersion,
      startup({ url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_PUBLISHABLE_KEY }),
    ],
    resolve: {
      alias:
        command === 'build'
          ? {
              '@supabase/realtime-js': unused,
              '@supabase/storage-js': unused,
              '@supabase/functions-js': unused,
            }
          : {},
    },
  }
})
