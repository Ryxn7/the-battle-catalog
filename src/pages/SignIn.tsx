import { signInWithProvider, useAuth } from '../lib/auth'
import { Paw } from '../components/icons'

/**
 * The front door for a public tool. The product is a record of *your* account,
 * so signing in leads, and the demo shows a made-up account to anyone who wants
 * to look around first.
 */
export default function SignIn() {
  const { setDemo } = useAuth()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm text-center">
        <span
          aria-hidden
          className="mx-auto grid h-14 w-14 place-items-center rounded-xl bg-accent/15 text-accent ring-1 ring-inset ring-accent/25"
        >
          <Paw size={28} />
        </span>

        {/* The pun, made visible: Battle Cat + catalog. */}
        <h1 className="mt-6 text-3xl font-semibold text-zinc-100">
          The Battle <span className="text-accent">Cat</span>alog
        </h1>
        <p className="mx-auto mt-3 text-sm leading-relaxed text-zinc-400">
          Track your collection, plan your talents, and see every roll your seed has coming, in one
          place.
        </p>

        <button
          onClick={() => void signInWithProvider('google')}
          className="mt-8 w-full rounded-xl bg-zinc-100 px-4 py-3 text-sm font-semibold text-zinc-900 transition hover:bg-white"
        >
          Continue with Google
        </button>
        <button
          onClick={() => void signInWithProvider('discord')}
          className="mt-3 w-full rounded-xl bg-white/[0.06] px-4 py-3 text-sm font-semibold text-zinc-100 ring-1 ring-inset ring-white/10 transition hover:bg-white/10"
        >
          Continue with Discord
        </button>
        <button
          onClick={() => setDemo(true)}
          className="mt-3 w-full rounded-xl px-4 py-3 text-sm font-semibold text-zinc-100 ring-1 ring-inset ring-white/15 transition hover:bg-white/[0.06]"
        >
          Try it without signing in
        </button>
        <p className="mt-3 text-xs leading-relaxed text-zinc-500">
          Opens a sample account you can click around in.
        </p>

        <p className="mt-8 border-t border-white/5 pt-6 text-xs leading-relaxed text-zinc-500">
          Your data is private to your account unless you choose to share it. Unofficial fan project, not affiliated with or
          endorsed by PONOS Corporation.
        </p>
      </div>
    </div>
  )
}
