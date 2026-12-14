import { useEffect, useRef, useState } from 'react'
import {
  IconChevronDown,
  IconFileText,
  IconFolderOpen,
  IconPin,
  IconPlayerPlay,
  IconX,
  IconLoader2,
} from '@tabler/icons-react'
import { examples, qubitTour, simulate } from './trace'
import type { Session, Problem, Result } from './trace'
import { SourceEditor } from './SourceEditor'
import { Circuit } from './Circuit'
import { Inspector } from './Inspector'
import { TraceHistory } from './TraceHistory'
import { neighbors, rebaseBreakpoints, startStep, toggleBreakpoint } from './breakpoints'
import { QubitInspector } from './QubitInspector'
import { SessionDialog } from './SessionDialog'
import { GuideBanner } from './GuideBanner'
import { guides, type Progress } from './guides'
import noisyBell from '../../examples/noisy_bell.qscope.json?raw'
import {
  decodeSession,
  defaultView,
  fitView,
  type Checkpoint,
  type ViewSettings,
} from './sessionFile'
import './sessions.css'
import { GateEditor } from './GateEditor'
import { Measurement } from './Measurement'
import { defaults } from './experiment'
import './tools.css'

const tutorial = guides.find((g) => location.hash === '#guide-' + g.id)
const bellExperiment = decodeSession(noisyBell)
const labDemo = location.hash === '#measure'
const initial =
  tutorial?.session ??
  (labDemo ? bellExperiment.session : location.hash === '#qubit-tour' ? qubitTour : examples[0])
type Run = Session & { result: Result }
const blank: Session = {
  file: { name: 'untitled.qasm', source: 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\n' },
  reference: null,
}

export default function App() {
  const [draft, setDraft] = useState(initial)
  const [view, setView] = useState<ViewSettings>(
    labDemo
      ? bellExperiment.view
      : {
          ...defaultView,
          inspector:
            initial === qubitTour || location.hash === '#qubits' ? 'qubits' : 'statevector',
        },
  )
  const [guide, setGuide] = useState<Progress | null>(
    tutorial ? { id: tutorial.id, task: 0 } : null,
  )
  const [editing, setEditing] = useState(false)
  const [sessionOpen, setSessionOpen] = useState(false)
  const loadedSource = useRef(initial.file.source)
  const showQubits = view.inspector === 'qubits'
  const measuring = view.inspector === 'measure'
  function updateView(change: Partial<ViewSettings>) {
    setView((previous) => ({ ...previous, ...change }))
  }
  const [revision, setRevision] = useState(0)
  const [run, setRun] = useState<Run>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Problem>()
  const [step, setStep] = useState(0)
  const request = useRef<AbortController | null>(null)
  const [stops, setStops] = useState<number[]>([])
  const [removed, setRemoved] = useState(0)
  const targets = neighbors(stops, step)
  const result = run?.result
  const gates = result?.working.operations ?? []
  const stale = run && (run.file.source !== draft.file.source || run.reference !== draft.reference)
  const active = gates[step - 1]
  const line = error?.field === 'source' ? (error.line ?? 0) : stale ? 0 : (active?.line ?? 0)

  function toggle(at: number) {
    if (busy) return
    setStops((old) => toggleBreakpoint(old, at, gates.length))
    setRemoved(0)
  }

  function clear() {
    setStops([])
    setRemoved(0)
  }

  async function execute(session: Session, position?: number, freshStops?: number[]) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(undefined)
    try {
      const data = await simulate(session, controller.signal)
      if (controller.signal.aborted) return
      setRun({ ...session, result: data })
      setView((current) => fitView(current, data))
      // Change breakpoints only after this request has produced a valid trace.
      const marks =
        freshStops ?? (run ? rebaseBreakpoints(stops, run.result.working, data.working) : [])
      setStops(marks)
      setRemoved(freshStops ? 0 : stops.length - marks.length)
      setStep(startStep(data, marks, position))
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(
        reason instanceof Error
          ? {
              code: 'unavailable',
              field: 'body',
              line: null,
              message: 'Could not reach the simulation API. Check FastAPI and run again.',
            }
          : (reason as Problem),
      )
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    void execute(initial, tutorial ? 0 : undefined, location.hash === '#breakpoints' ? [3, 5] : [])
    return () => request.current?.abort()
  }, [])

  function edit(source: string) {
    request.current?.abort()
    setBusy(false)
    setError(undefined)
    setDraft({ ...draft, file: { ...draft.file, source } })
  }
  function canReplace() {
    return (
      (!stale && draft.file.source === loadedSource.current) ||
      window.confirm(
        stale || !run
          ? 'Replace your unsaved source? Your edits will be lost.'
          : 'Replace your edited circuit? Download a session first if you want to keep it.',
      )
    )
  }

  function restore(saved: Checkpoint, result: Result) {
    if (!canReplace()) return false
    request.current?.abort()
    loadedSource.current = saved.session.file.source
    setDraft(saved.session)
    setRun({ ...saved.session, result })
    setStep(saved.step)
    setStops(saved.breakpoints)
    setView(saved.view)
    setGuide(saved.guide)
    setRemoved(0)
    setError(undefined)
    setRevision((n) => n + 1)
    return true
  }

  function open(session: Session, lesson?: Progress, preset?: ViewSettings) {
    if (!canReplace()) return
    loadedSource.current = session.file.source
    setDraft(session)
    setView(
      preset ?? {
        ...defaultView,
        inspector: session === qubitTour || (!lesson && showQubits) ? 'qubits' : 'statevector',
      },
    )
    setGuide(lesson ?? null)
    setRevision((r) => r + 1)
    setRun(undefined)
    setStep(0)
    clear()
    void execute(session, lesson ? 0 : undefined, [])
  }
  function startGuide(id: string) {
    const selected = guides.find((g) => g.id === id)
    if (selected) open(selected.session, { id, task: 0 })
  }
  function toggleReference() {
    if (!run || stale) return
    const session = { ...draft, reference: draft.reference ? null : run.file }
    setDraft(session)
    void execute(session, step)
  }
  function move(to: number) {
    setStep(Math.max(0, Math.min(to, gates.length)))
  }

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (sessionOpen || editing || event.defaultPrevented || event.isComposing) return
      if (!event.ctrlKey && !event.altKey && !event.metaKey) {
        if (event.key === 'F8') {
          event.preventDefault()
          const to = event.shiftKey ? targets.previous : targets.next
          if (to !== undefined) move(to)
          return
        }
        if (event.key === 'F9') {
          event.preventDefault()
          if (!event.repeat) toggle(step)
          return
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        void execute(draft)
        return
      }
      const target = event.target as HTMLElement
      if (
        !(target instanceof Element) ||
        target.closest('input, select, [contenteditable=true]') ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      const jumps: Record<string, number> = {
        ArrowLeft: step - 1,
        ArrowRight: step + 1,
        Home: 0,
        End: gates.length,
      }
      if (Object.hasOwn(jumps, event.key)) {
        event.preventDefault()
        move(jumps[event.key])
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  })

  return (
    <div className={'app' + (guide ? ' learning' : '')}>
      <header className="toolbar">
        <h1>
          <img src="/qscope.png" alt="" />
          QScope
        </h1>
        <label className="picker examples">
          Examples <IconChevronDown />
          <select
            aria-label="Examples"
            value=""
            onChange={(e) => {
              const value = e.target.value
              if (value.startsWith('guide-')) startGuide(value.slice(6))
              else if (value === 'measure')
                open(bellExperiment.session, undefined, bellExperiment.view)
              else open(examples[Number(value)])
            }}
          >
            <option value="" disabled>
              Load example
            </option>
            <optgroup label="Guided exercises">
              {guides.map((g) => (
                <option key={g.id} value={'guide-' + g.id}>
                  {g.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Experiments">
              <option value="measure">Noisy Bell pair</option>
            </optgroup>
            <optgroup label="Circuits">
              {examples.map(({ file }, index) => (
                <option key={file.name} value={index}>
                  {file.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <button
          className="session-button"
          onClick={() => setSessionOpen(true)}
          disabled={busy}
          aria-label="Session"
          title="Save or open a session"
          aria-haspopup="dialog"
        >
          <IconFolderOpen />
          <span>Session</span>
        </button>
        <span className="mode">
          <span aria-hidden="true" />
          {measuring ? 'Measurement' : 'Ideal simulation'}
        </span>
        <button
          className="pin outline"
          onClick={toggleReference}
          disabled={busy || !run || !!stale}
          title={draft.reference ? 'Clear reference' : 'Pin the last successful run'}
          aria-label={draft.reference ? 'Clear reference' : 'Pin as reference'}
        >
          <IconPin />
          <span>{draft.reference?.name ?? 'Pin as reference'}</span>
          {draft.reference && <IconX />}
        </button>
        <button
          className="run"
          onClick={() => execute(draft)}
          disabled={busy}
          title="Run (Ctrl+Enter)"
        >
          {busy ? <IconLoader2 className="spin" /> : <IconPlayerPlay />}Run
        </button>
      </header>
      {guide && (
        <GuideBanner
          key={revision}
          progress={guide}
          run={run}
          step={step}
          view={view}
          stale={!!stale}
          busy={busy}
          update={setGuide}
          restart={() => startGuide(guide.id)}
        />
      )}
      {editing && run && (
        <GateEditor
          source={draft.file.source}
          trace={run.result.working}
          step={step}
          close={() => setEditing(false)}
          apply={(source, position) => {
            const next = { ...draft, file: { ...draft.file, source } }
            setEditing(false)
            setDraft(next)
            void execute(next, position)
          }}
        />
      )}
      {sessionOpen && (
        <SessionDialog
          close={() => setSessionOpen(false)}
          restore={restore}
          checkpoint={
            run && !stale ? { session: draft, step, breakpoints: stops, view, guide } : null
          }
        />
      )}
      <div className="workspace">
        <aside>
          <section className="source">
            <div className="tab-strip">
              <div className="tab">
                <IconFileText />
                <span className="file-name" title={draft.file.name}>
                  {draft.file.name}
                </span>
                <button
                  aria-label="Close file and start a new circuit"
                  title="New circuit"
                  onClick={() => open(blank)}
                >
                  <IconX />
                </button>
              </div>
              <button
                className="edit-gates"
                aria-haspopup="dialog"
                title={
                  stale
                    ? 'Run your edits before opening the gate editor'
                    : 'Open visual gate editor'
                }
                disabled={!!stale || busy || !run}
                onClick={() => setEditing(true)}
              >
                Edit gates
              </button>
            </div>
            <SourceEditor
              key={revision}
              initial={draft.file.source}
              onEdit={edit}
              gates={stale || !result ? undefined : gates}
              stops={stops}
              onToggle={toggle}
              line={line}
              error={!!error}
            />
            {error && (
              <div role="alert" className="problem">
                {error.field === 'reference' && 'Reference · '}
                {error.line && 'Line ' + error.line + ' · '}
                {error.message}
              </div>
            )}
            {stale && (
              <div role="status" className="stale">
                Showing the last run. Run to update.
              </div>
            )}
          </section>
          <TraceHistory
            result={result}
            step={step}
            move={move}
            stops={stops}
            targets={targets}
            toggle={toggle}
            clear={clear}
            busy={busy}
            removed={removed}
            clearNotice={() => setRemoved(0)}
          />
        </aside>
        <main aria-busy={busy}>
          {run ? (
            <>
              <Circuit
                trace={run.result.working}
                step={step}
                move={move}
                stops={stops}
                onToggle={toggle}
                selected={showQubits ? view.qubit : null}
                measuring={measuring}
                measure={() =>
                  updateView({ inspector: 'measure', experiment: view.experiment ?? defaults })
                }
                showQubits={(active) =>
                  updateView({ inspector: active ? 'qubits' : 'statevector' })
                }
                inspect={(q) => updateView({ qubit: q, inspector: 'qubits' })}
              />
              {measuring ? (
                <Measurement
                  key={revision}
                  trace={run.result.working}
                  source={run.file.source}
                  step={step}
                  settings={view.experiment ?? defaults}
                  replayed={run.result.replayed}
                  change={(experiment) => updateView({ experiment })}
                />
              ) : showQubits ? (
                <QubitInspector
                  key={revision}
                  result={run.result}
                  step={step}
                  move={move}
                  qubit={view.qubit}
                  select={(qubit) => updateView({ qubit })}
                  showReference={view.showReference}
                  setShowReference={(showReference) => updateView({ showReference })}
                />
              ) : (
                <Inspector
                  key={revision}
                  run={run}
                  step={step}
                  view={view}
                  updateView={updateView}
                />
              )}
            </>
          ) : (
            <section className="empty">
              <h2>{busy ? 'Running circuit…' : 'No trace yet'}</h2>
              {!busy && (
                <button className="outline" onClick={() => execute(draft)}>
                  Retry simulation
                </button>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
