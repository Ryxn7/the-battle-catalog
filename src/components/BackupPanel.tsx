import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useBackup } from '../hooks/useBackup'
import { readBackup, writeBackup, type Backup } from '../lib/backup'
import { savesPending, subscribeSaves } from '../lib/saveQueue'
import { GhostButton, Panel, SyncError } from './ui'

/** Far above any real backup, so choosing a video by mistake doesn't freeze the phone. */
const LARGEST = 5_000_000

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

function saveFile(backup: Backup) {
  const text = writeBackup(backup)
  // A backup that can't be loaded is found out when it's too late, so try now.
  readBackup(text)
  const at = new Date(backup.savedAt)
  const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, '0'))
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  link.download = `battle-catalog-backup-${day.join('-')}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

const sum = (numbers: Iterable<number>) => [...numbers].reduce((a, b) => a + b, 0)
const totals = (b: Backup): [string, number][] => [
  ['Cats owned', ownedIn(b)],
  ['Talent levels', sum([...b.talents.values()].map((t) => t.level))],
  ['Sub-chapters cleared', b.stages.size],
  ['Materials', sum(b.materials.values())],
  ['Cat Food', b.resources.cat_food],
  ['Tickets', b.resources.rare_tickets + b.resources.platinum_tickets + b.resources.legend_tickets],
]
const ownedIn = (b: Backup) => [...b.cats.values()].filter((c) => c.owned).length

type State =
  | { at: 'rest'; note?: ReactNode; problem?: string }
  | { at: 'busy'; doing: string }
  | { at: 'asking'; file: Backup; now: Backup; problem?: string }
  | { at: 'loaded'; file: Backup; before: Backup; problem?: string }
  | { at: 'undone' }

/** Saves everything the player entered to a file, and loads it back. */
export default function BackupPanel() {
  const { userId, demo, read, restore } = useBackup()
  const [state, setState] = useState<State>({ at: 'rest' })
  const pending = useSyncExternalStore(subscribeSaves, () => savesPending(userId))
  const input = useRef<HTMLInputElement>(null)
  const busy = state.at === 'busy'

  const download = async () => {
    setState({ at: 'busy', doing: 'Getting your data…' })
    try {
      saveFile(await read())
      setState({ at: 'rest', note: 'Your browser is saving the file now. Keep it somewhere you’ll find it again.' })
    } catch (e) {
      setState({ at: 'rest', problem: `No backup was made. ${messageOf(e)}` })
    }
  }

  const choose = async (file: File) => {
    setState({ at: 'busy', doing: 'Reading the file…' })
    try {
      const backup = readBackup(file.size > LARGEST ? '' : await file.text())
      if (backup.sample && !demo) {
        throw new Error('This backup is from the sample account, so its cats aren’t yours.')
      }
      setState({ at: 'asking', file: backup, now: await read() })
    } catch (e) {
      setState({ at: 'rest', problem: `Nothing was changed. ${messageOf(e)}` })
    }
  }

  const replace = async (file: Backup, now: Backup) => {
    setState({ at: 'busy', doing: 'Loading your backup…' })
    try {
      setState({ at: 'loaded', file, before: await restore(file) })
    } catch (e) {
      setState({ at: 'asking', file, now, problem: `Nothing was changed. ${messageOf(e)}` })
    }
  }

  const undo = async (file: Backup, before: Backup) => {
    setState({ at: 'busy', doing: 'Undoing…' })
    try {
      await restore(before, { undo: true })
      setState({ at: 'undone' })
    } catch (e) {
      setState({ at: 'loaded', file, before, problem: `Undo didn’t work yet. ${messageOf(e)}` })
    }
  }

  const problem = 'problem' in state ? state.problem : undefined

  return (
    <Panel tour="backup">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[15px] font-semibold text-zinc-100">Back up your data</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">
            Save your cats, talents, materials, stages, tickets and seed to a file. If something goes
            wrong, load it here to get them back.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GhostButton onClick={() => void download()} disabled={busy} className="touch:py-2.5">
            Download a backup
          </GhostButton>
          <GhostButton onClick={() => input.current!.click()} disabled={busy} className="touch:py-2.5">
            Load a backup
          </GhostButton>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            aria-label="Backup file"
            tabIndex={-1}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void choose(file)
              // Otherwise choosing the same file again would do nothing.
              e.target.value = ''
            }}
          />
        </div>
      </div>

      {state.at === 'asking' && (
        <div className="reveal mt-4 space-y-4 border-t border-white/[0.055] pt-4">
          <p className="text-sm leading-relaxed text-zinc-300">
            This backup is from {dayOf(state.file.savedAt)}. Loading it replaces what you have now.
          </p>
          <table className="w-full max-w-md text-left text-[13px] tabular-nums text-zinc-300">
            <thead className="text-zinc-500">
              <tr>
                <td />
                <th className="py-1 text-right font-medium">Now</th>
                <th className="py-1 text-right font-medium">In the backup</th>
              </tr>
            </thead>
            <tbody>
              {totals(state.now).map(([label, now], i) => (
                <tr key={label} className="border-t border-white/[0.055]">
                  <th className="py-1.5 font-normal text-zinc-400">{label}</th>
                  <td className="py-1.5 text-right">{now.toLocaleString()}</td>
                  <td className="py-1.5 text-right">{totals(state.file)[i][1].toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {ownedIn(state.file) < ownedIn(state.now) && (
            <SyncError tone="caution" message="You own more cats now than in this backup, so you would lose some." />
          )}
          {state.file.seed && state.now.seed && (
            <p className="text-[13px] leading-relaxed text-zinc-400">
              Your seed stays as it is now, because it changes with every roll.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void replace(state.file, state.now)}
              className="rounded-lg bg-zinc-100 px-3.5 py-1.5 text-[13px] font-semibold text-zinc-900 transition hover:bg-white touch:py-2.5"
            >
              Replace my data
            </button>
            <GhostButton onClick={() => setState({ at: 'rest' })} className="touch:py-2.5">
              Cancel
            </GhostButton>
          </div>
        </div>
      )}

      <div role="status" className="mt-3 text-[13px] leading-relaxed text-zinc-300 empty:hidden">
        {state.at === 'busy' && state.doing}
        {state.at === 'rest' && state.note}
        {(state.at === 'loaded' || state.at === 'undone') &&
          (pending
            ? 'Saving. Keep this page open until it’s done.'
            : state.at === 'undone'
              ? 'Your data is back to how it was.'
              : `Your backup from ${dayOf(state.file.savedAt)} is loaded${demo ? '' : ' and saved'}.`)}
      </div>
      {state.at === 'loaded' && (
        <p className="mt-2 flex flex-wrap items-center gap-3 text-[13px] text-zinc-400">
          Not what you wanted? You can undo it until you leave this page.
          <GhostButton onClick={() => void undo(state.file, state.before)} className="touch:py-2.5">
            Undo
          </GhostButton>
        </p>
      )}
      {problem && (
        <div className="mt-3">
          <SyncError message={problem} />
        </div>
      )}
    </Panel>
  )
}
