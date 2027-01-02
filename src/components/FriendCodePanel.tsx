import { useEffect, useState, type FormEvent } from 'react'
import { useFriends } from '../hooks/useFriends'
import { useUserShare } from '../hooks/useUserShare'
import { parseCode, showCode } from '../lib/friends'
import { GhostButton, Panel } from './ui'

const PRIMARY =
  'h-9 shrink-0 rounded-lg bg-zinc-100 px-3.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-white disabled:opacity-50 touch:h-11'
const INPUT =
  'h-9 min-w-0 rounded-lg bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 touch:h-11'

function NameInput({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <label className="block w-full sm:w-72">
      <span className="text-xs font-medium text-zinc-500">Your name for other players</span>
      <input
        value={value}
        maxLength={30}
        onChange={(e) => onChange(e.target.value)}
        placeholder="A nickname, not your real name"
        autoComplete="off"
        className={`mt-1.5 w-full ${INPUT}`}
      />
    </label>
  )
}

/** Adding friends starts here: nobody can send a request until there is a code. */
function SetUp({ onDone }: { onDone: () => void }) {
  const { name, setName } = useUserShare()
  const [typed, setTyped] = useState(name)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setName(typed.trim())
    onDone()
  }
  return (
    <Panel tour="friends">
      <h2 className="text-[15px] font-semibold text-zinc-100">Get your friend code</h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-zinc-400">
        Friends can see this name and the cats you own, with their forms and levels. Nobody can find you
        without your code, and you choose who to accept. If you share your collection with a link, that
        page shows this name too.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
        <NameInput value={typed} onChange={setTyped} />
        <button disabled={!typed.trim()} className={PRIMARY}>
          Get my code
        </button>
      </form>
    </Panel>
  )
}

const PROBLEM = {
  not_found: 'No player has this code. Check it with your friend, they may have made a new one.',
  yourself: 'That’s your own code. Send it to a friend, or type in theirs.',
  no_name: 'Add your name first, so they can tell who is asking.',
  full: 'One of you already has 200 friends and requests, which is the most there can be.',
  demo: 'This is the sample account. Sign in to add real friends.',
}

function AddFriend({ ask }: { ask: ReturnType<typeof useFriends>['ask'] }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const code = parseCode(typed)
    if (!code) return setMessage('A friend code has 8 letters and numbers, like ABCD-2345.')
    setBusy(true)
    setMessage('')
    try {
      const answer = await ask(code)
      if (answer.result === 'ok') {
        setTyped('')
        const who = answer.friend.name.trim() || 'this player'
        setMessage(
          answer.friend.status === 'friend' ? `You and ${who} are friends.` : `Request sent to ${who}.`,
        )
      } else setMessage(PROBLEM[answer.result])
    } catch {
      setMessage('The request didn’t go through. Check your connection and try again.')
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit}>
      <label className="block">
        <span className="text-xs font-medium text-zinc-500">Add a friend by their code</span>
        <span className="mt-1.5 flex gap-2">
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="ABCD-2345"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={`flex-1 uppercase tabular-nums ${INPUT}`}
          />
          <button disabled={busy || !typed.trim()} className={PRIMARY}>
            Send request
          </button>
        </span>
      </label>
      <p role="status" className="mt-2 text-[13px] text-zinc-300 empty:hidden">
        {message}
      </p>
    </form>
  )
}

export default function FriendCodePanel({ friends }: { friends: ReturnType<typeof useFriends> }) {
  const { code, makeCode, ask } = friends
  const { name, setName } = useUserShare()
  const [confirming, setConfirming] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  useEffect(() => {
    if (copied !== 'yes') return
    const timer = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  if (!code) return <SetUp onDone={makeCode} />

  const copy = () =>
    navigator.clipboard.writeText(showCode(code)).then(
      () => setCopied('yes'),
      () => setCopied('failed'),
    )

  return (
    <Panel tour="friends">
      <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
        <div>
          <h2 className="text-xs font-medium text-zinc-500">Your friend code</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="select-all font-mono text-2xl font-semibold tracking-wide text-zinc-100">
              {showCode(code)}
            </span>
            <button onClick={copy} className={PRIMARY}>
              {copied === 'yes' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p role="status" className="mt-2 text-[13px] text-zinc-400 empty:hidden">
            {copied === 'failed' && 'Your browser blocked copying. Select the code and copy it yourself.'}
          </p>
        </div>
        <AddFriend ask={ask} />
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-t border-white/[0.055] pt-5">
        <NameInput value={name} onChange={setName} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {confirming ? (
            <>
              <span className="text-[13px] text-zinc-400">Your old code will stop working. Friends stay.</span>
              <GhostButton
                onClick={() => {
                  makeCode()
                  setConfirming(false)
                }}
                className="touch:py-2.5"
              >
                Yes, change it
              </GhostButton>
              <GhostButton onClick={() => setConfirming(false)} className="touch:py-2.5">
                Keep it
              </GhostButton>
            </>
          ) : (
            <GhostButton onClick={() => setConfirming(true)} className="touch:py-2.5">
              Get a new code
            </GhostButton>
          )}
        </div>
      </div>
    </Panel>
  )
}
