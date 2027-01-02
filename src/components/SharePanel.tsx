import { useEffect, useState } from 'react'
import { useUserShare } from '../hooks/useUserShare'
import { shareUrl } from '../lib/sharing'
import { GhostButton, Panel, SyncError } from './ui'

/** Turns the public link to this collection on and off. Off until the player says so. */
export default function SharePanel() {
  const { code, name, available, turnOn, turnOff, setName, loading, loadError, retryLoad } =
    useUserShare()
  // Folded once it is set up, so it doesn't push the cats down on every visit.
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  useEffect(() => {
    if (copied !== 'yes') return
    const timer = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  if (!available) return null
  if (loadError) return <SyncError message={loadError} onRetry={retryLoad} />

  const url = code && shareUrl(code)
  const copy = () =>
    navigator.clipboard.writeText(url!).then(
      () => setCopied('yes'),
      () => setCopied('failed'),
    )

  return (
    <Panel tour="share">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[15px] font-semibold text-zinc-100">Share your collection</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">
            {!url
              ? 'Get a link that shows off the cats you own. It’s off until you turn it on.'
              : open
                ? 'Anyone with this link can see the cats you own, with their forms and levels. Nothing else from your account is shown.'
                : 'On. Anyone with your link can see the cats you own.'}
          </p>
        </div>
        {url ? (
          <GhostButton onClick={() => setOpen((v) => !v)} aria-expanded={open} className="touch:py-2.5">
            {open ? 'Done' : 'Manage'}
          </GhostButton>
        ) : (
          <button
            onClick={() => {
              turnOn()
              setOpen(true)
            }}
            disabled={loading}
            className="shrink-0 rounded-lg bg-zinc-100 px-3.5 py-2 text-[13px] font-semibold text-zinc-900 transition hover:bg-white disabled:opacity-50 touch:py-2.5"
          >
            Turn on sharing
          </button>
        )}
      </div>

      {url && open && (
        <div className="reveal mt-4 space-y-4">
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={url}
              aria-label="Link to your collection"
              onFocus={(e) => e.target.select()}
              className="h-9 min-w-0 flex-1 rounded-lg bg-zinc-800 px-3 text-sm text-zinc-100"
            />
            <button
              onClick={copy}
              className="h-9 shrink-0 rounded-lg bg-zinc-100 px-3.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-white"
            >
              {copied === 'yes' ? 'Copied' : 'Copy link'}
            </button>
          </div>
          <p role="status" className="text-[13px] text-zinc-400 empty:hidden">
            {copied === 'failed' && 'Your browser blocked copying. Select the link and copy it yourself.'}
          </p>

          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <label className="block w-full sm:w-72">
              <span className="text-xs font-medium text-zinc-500">Name on the page (optional)</span>
              <input
                value={name}
                maxLength={30}
                onChange={(e) => setName(e.target.value)}
                placeholder="A nickname, not your real name"
                autoComplete="off"
                className="mt-1.5 h-9 w-full rounded-lg bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-500"
              />
            </label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {confirming ? (
                <>
                  <span className="text-[13px] text-zinc-400">This link will stop working for good.</span>
                  <GhostButton
                    onClick={() => {
                      turnOff()
                      setConfirming(false)
                    }}
                    className="touch:py-2.5"
                  >
                    Yes, turn off
                  </GhostButton>
                  <GhostButton onClick={() => setConfirming(false)} className="touch:py-2.5">
                    Keep sharing
                  </GhostButton>
                </>
              ) : (
                <>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-[13px] font-medium text-zinc-300 transition hover:bg-zinc-700 hover:text-zinc-100 touch:py-2.5"
                  >
                    See the page
                  </a>
                  <GhostButton onClick={() => setConfirming(true)} className="touch:py-2.5">
                    Turn off
                  </GhostButton>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}
