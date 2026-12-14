import { useEffect, useRef, useState } from 'react'
import { IconCopy, IconDownload, IconFolderOpen, IconUpload, IconX } from '@tabler/icons-react'
import { encodeSession, replay, sessionLimit, type Checkpoint } from './sessionFile'
import type { Result } from './trace'

type Props = {
  checkpoint: Checkpoint | null
  restore: (saved: Checkpoint, result: Result) => boolean
  close: () => void
}

export function SessionDialog({ checkpoint, restore, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pasted, setPasted] = useState('')
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => {
      request.current?.abort()
      element.close()
    }
  }, [])

  async function save(copy: boolean) {
    if (!checkpoint) return
    setError('')
    setMessage('')
    try {
      const text = encodeSession(checkpoint)
      if (copy) {
        try {
          await navigator.clipboard.writeText(text)
          setMessage('Session JSON copied.')
        } catch {
          setExpanded(true)
          setPasted(text)
          setMessage('Select and copy the session text below.')
        }
      } else {
        const link = document.createElement('a')
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
        link.href = url
        link.download = checkpoint.session.file.name.replace(/\.qasm$/i, '') + '.qscope.json'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 30000)
        setMessage('Download requested. You can also copy the JSON.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this session.')
    }
  }

  async function open(value: File | string) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError('')
    setMessage('')
    try {
      if (typeof value !== 'string' && value.size > sessionLimit)
        throw new Error('Session files must fit in 256 KiB.')
      const text = typeof value === 'string' ? value : await value.text()
      controller.signal.throwIfAborted()
      const { saved, result } = await replay(text, controller.signal)
      if (!controller.signal.aborted && restore(saved, result)) close()
    } catch (reason) {
      if (controller.signal.aborted) return
      if (
        reason instanceof TypeError ||
        (reason instanceof Error && reason.message.startsWith('HTTP '))
      )
        setError('Could not reach the simulation service. Check FastAPI and try again.')
      else if (reason instanceof Error) setError(reason.message)
      else {
        const issue = reason as { field?: string; line?: number; message?: string } | null
        setError(
          (issue?.field === 'reference' ? 'Reference' : 'Circuit') +
            (issue?.line ? ' line ' + issue.line : '') +
            ' · ' +
            (issue?.message ?? 'Invalid session.'),
        )
      }
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="session-dialog"
      aria-labelledby="session-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="section-title">
        <h2 id="session-title">
          <IconFolderOpen /> Debugging session
        </h2>
        <button onClick={close} aria-label="Close session dialog">
          <IconX />
        </button>
      </div>
      <section>
        <h3>Save current session</h3>
        {checkpoint ? (
          <>
            <p className="saved-name">
              {checkpoint.session.file.name} · Step {checkpoint.step} ·{' '}
              {checkpoint.breakpoints.length}{' '}
              {checkpoint.breakpoints.length === 1 ? 'breakpoint' : 'breakpoints'}
            </p>
            <p>
              The file includes your source
              {checkpoint.session.reference ? ' and pinned reference' : ''}, breakpoints and
              inspector settings.{' '}
              {checkpoint.view.experiment ? 'Measurement settings and seed are included. ' : ''}
              Review the code before sharing.
            </p>
            <div className="session-actions">
              <button className="run" disabled={pending} onClick={() => void save(false)}>
                <IconDownload /> Download
              </button>
              <button className="outline" disabled={pending} onClick={() => void save(true)}>
                <IconCopy /> Copy JSON
              </button>
            </div>
          </>
        ) : (
          <p>Run your current source successfully before saving a session.</p>
        )}
      </section>
      <section>
        <h3>Open a session</h3>
        <p>
          QScope reruns both circuits when a reference is present. Your workspace stays intact if
          validation fails.
        </p>
        <div className="session-actions">
          <input
            ref={input}
            aria-label="QScope session file"
            type="file"
            hidden
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void open(file)
            }}
          />
          <button className="outline" disabled={pending} onClick={() => input.current?.click()}>
            <IconUpload /> Open file
          </button>
          <button
            aria-expanded={expanded}
            disabled={pending}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Hide JSON' : 'Paste JSON'}
          </button>
        </div>
        {expanded && (
          <div className="session-text">
            <textarea
              aria-label="Session JSON"
              spellCheck={false}
              placeholder="Paste the contents of a .qscope.json file"
              value={pasted}
              disabled={pending}
              onChange={(e) => setPasted(e.target.value)}
            />
            <button
              className="run"
              disabled={pending || !pasted.trim()}
              onClick={() => void open(pasted)}
            >
              Open session
            </button>
          </div>
        )}
      </section>
      {error && (
        <p role="alert" className="session-error">
          {error}
        </p>
      )}
      {(pending || message) && (
        <p role="status">{pending ? 'Validating and simulating…' : message}</p>
      )}
    </dialog>
  )
}
