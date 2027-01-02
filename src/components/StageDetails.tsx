import { useEffect, useState, type ComponentProps } from 'react'
import { LoadingState } from './ui'

/**
 * The stage details panel and the data behind it (every enemy in every stage,
 * and every cat's abilities) are ten times the size of the Stages tab itself, so
 * they are a separate download. It starts as soon as the tab is on screen, and
 * is normally finished before anyone opens a sub-chapter.
 */
type PanelModule = typeof import('./LoadoutPanel')

let panel: PanelModule | null = null

export const loadStagePanel = async (): Promise<PanelModule> =>
  (panel ??= await import('./LoadoutPanel'))

/** A finger is down on, or a pointer is over, this sub-chapter's button. */
export function prepareStage(subChapterId: string) {
  loadStagePanel()
    .then((m) => m.prepareStrategy(subChapterId))
    .catch(() => {})
}

export default function StageDetails(props: ComponentProps<PanelModule['default']>) {
  // In an object: a bare component would be called as a state updater.
  const [{ module, failed }, setState] = useState({ module: panel, failed: false })
  const { onClose } = props

  useEffect(() => {
    if (module) return
    let live = true
    loadStagePanel().then(
      (m) => live && setState({ module: m, failed: false }),
      () => live && setState({ module: null, failed: true }),
    )
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      live = false
      window.removeEventListener('keydown', onKey)
    }
  }, [module, onClose])

  if (module) return <module.default {...props} />
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Stages in ${props.sub.name}`}
    >
      <LoadingState>
        {failed
          ? 'Stage details couldn’t load. Check your connection, then tap to close and try again.'
          : 'Loading stages…'}
      </LoadingState>
    </div>
  )
}
