import { useAuth } from '../lib/auth'

/** Says that this is a made-up account, so nobody spends time entering theirs. */
export default function DemoNotice() {
  const { demo, setDemo } = useAuth()
  if (!demo) return null
  return (
    <div
      role="note"
      className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-xl bg-accent/10 px-4 py-3 text-[13px] leading-relaxed text-zinc-300 ring-1 ring-inset ring-accent/25"
    >
      <p>This is a sample account. Change anything you like, nothing is saved.</p>
      <button
        onClick={() => setDemo(false)}
        className="font-medium text-zinc-400 transition hover:text-zinc-100 touch:py-2"
      >
        Leave the demo
      </button>
    </div>
  )
}
