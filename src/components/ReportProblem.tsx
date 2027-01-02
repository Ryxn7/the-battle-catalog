import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { sendPlayerReport } from '../lib/errorReports'
import { Close } from './icons'
import { GhostButton } from './ui'

/** As long as the database keeps, see migration 0009. */
const LONGEST = 1000

/** Lets a player say in their own words what went wrong. */
export function ReportDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [state, setState] = useState<'writing' | 'sending' | 'sent' | 'failed'>('writing')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const send = async () => {
    setState('sending')
    setState((await sendPlayerReport(text)) ? 'sent' : 'failed')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 text-left sm:items-center sm:p-8"
      // A stray tap must not throw away what was typed.
      onClick={() => (text.trim() === '' || state === 'sent') && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Report a problem"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="reveal raised pad-safe-bottom w-full max-w-lg rounded-t-2xl bg-zinc-900 sm:rounded-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.055] px-5 py-4">
          <h2 className="text-[15px] font-semibold text-zinc-100">Report a problem</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-100 touch:-m-1 touch:p-2.5"
          >
            <Close size={16} />
          </button>
        </div>
        {state === 'sent' ? (
          <div role="status" className="space-y-4 px-5 py-6 text-sm text-zinc-300">
            <p>Thanks, your report was sent.</p>
            <GhostButton onClick={onClose}>Done</GhostButton>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
            className="space-y-4 px-5 py-5"
          >
            <label className="block space-y-2 text-sm text-zinc-300">
              <span className="block">What went wrong, or what could be better?</span>
              <textarea
                autoFocus
                required
                rows={5}
                maxLength={LONGEST}
                value={text}
                disabled={state === 'sending'}
                onChange={(e) => setText(e.target.value)}
                className="block w-full resize-none rounded-lg bg-zinc-950 px-3 py-2.5 text-base text-zinc-100 ring-1 ring-inset ring-white/10 placeholder:text-zinc-600 sm:text-sm"
              />
            </label>
            <p className="text-[13px] leading-relaxed text-zinc-500">
              The tab you&rsquo;re on and your browser are sent too, but not your name or account. If
              you&rsquo;d like an answer, add a way to reach you.
            </p>
            {state === 'failed' && (
              <p role="alert" className="text-[13px] text-amber-300">
                That didn&rsquo;t send. Your text is still here, so you can try again in a while.
              </p>
            )}
            <button
              type="submit"
              disabled={state === 'sending' || text.trim() === ''}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:brightness-110 disabled:opacity-40"
            >
              {state === 'sending' ? 'Sending…' : 'Send'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

/** Hidden when signed out: the demo never contacts the database. */
export const useCanReport = () => Boolean(useAuth().session)

/** The button with its form, for a page that crashed. */
export default function ReportProblem() {
  const [open, setOpen] = useState(false)
  if (!useCanReport()) return null
  return (
    <>
      <GhostButton onClick={() => setOpen(true)}>Report a problem</GhostButton>
      {open && <ReportDialog onClose={() => setOpen(false)} />}
    </>
  )
}
