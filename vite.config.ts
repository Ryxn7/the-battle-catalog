import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import dataPlugins from './scripts/data-plugin.ts'
import startup from './scripts/startup-plugin.ts'

const unused = fileURLToPath(new URL('./src/lib/noSupabaseExtras.ts', import.meta.url))

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [
      react(),
      tailwindcss(),
      ...dataPlugins,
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
