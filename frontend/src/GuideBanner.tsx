import { useState } from 'react'
import { IconBook2, IconCheck, IconX } from '@tabler/icons-react'
import { checkTask, guides, type Progress } from './guides'
import type { Result, Session } from './trace'
import type { ViewSettings } from './sessionFile'

type Props = {
  progress: Progress
  update: (progress: Progress | null) => void
  restart: () => void
  run?: Session & { result: Result }
  step: number
  view: ViewSettings
  stale: boolean
  busy: boolean
}

export function GuideBanner({ progress, update, restart, run, step, view, stale, busy }: Props) {
  const guide = guides.find((g) => g.id === progress.id)!
  const task = guide.tasks[progress.task]
  const last = progress.task === guide.tasks.length - 1
  const [feedback, setFeedback] = useState<'hint' | 'check' | null>(null)
  const verdict =
    feedback === 'check' && run && !busy && !stale
      ? checkTask(progress, run, { result: run.result, step, view })
      : null
  const passed = verdict?.passed
  const message = feedback === 'hint' ? task.hint : verdict?.message
  return (
    <section className="guide" aria-label="Guided exercise">
      <div className="guide-copy">
        <h2>
          <IconBook2 /> {guide.name}{' '}
          <span>
            Task {progress.task + 1} of {guide.tasks.length}
          </span>
        </h2>
        <p role="status" className={passed ? 'correct' : ''}>
          {passed ? message : task.prompt}
          {!passed && message && <span className="guide-hint"> {message}</span>}
        </p>
      </div>
      <div className="guide-actions">
        {passed ? (
          <button
            className="run"
            onClick={() => {
              setFeedback(null)
              update(last ? null : { ...progress, task: progress.task + 1 })
            }}
          >
            <IconCheck />
            {last ? 'Finish' : 'Next task'}
          </button>
        ) : (
          <>
            <button aria-pressed={!!message} onClick={() => setFeedback(message ? null : 'hint')}>
              {message ? 'Hide hint' : 'Hint'}
            </button>
            <button
              className="run"
              disabled={!run || busy || stale}
              title={stale ? 'Run the edited circuit before checking' : undefined}
              onClick={() => setFeedback('check')}
            >
              Check answer
            </button>
          </>
        )}
        <button onClick={restart} title="Restart this guide">
          Restart
        </button>
        <button onClick={() => update(null)} aria-label="Close guide" title="Close guide">
          <IconX />
        </button>
      </div>
    </section>
  )
}
