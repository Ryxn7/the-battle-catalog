import { Warning } from './icons'

export default function SetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-xl bg-zinc-900 p-6">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-500/25">
          <Warning size={20} />
        </span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight text-zinc-100">
          Supabase is not configured yet
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          Copy <code className="text-zinc-200">.env.example</code> to{' '}
          <code className="text-zinc-200">.env.local</code> and fill in{' '}
          <code className="text-zinc-200">VITE_SUPABASE_URL</code> and{' '}
          <code className="text-zinc-200">VITE_SUPABASE_PUBLISHABLE_KEY</code> from the Supabase
          dashboard, then restart the dev server.
        </p>
        <p className="mt-4 border-t border-white/5 pt-4 text-xs leading-relaxed text-zinc-500">
          Only the publishable key belongs here. The secret key must never be given a{' '}
          <code>VITE_</code> prefix.
        </p>
      </div>
    </div>
  )
}
