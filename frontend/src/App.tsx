import { useEffect, useRef, useState } from 'react'
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconFileText,
  IconPin,
  IconPlayerPlay,
  IconX,
  IconLoader2,
} from '@tabler/icons-react'
import { examples, qubitTour, simulate, gateName } from './trace'
import type { Session, Problem, Result } from './trace'
import { SourceEditor } from './SourceEditor'
import { Circuit } from './Circuit'
import { Inspector } from './Inspector'

import { QubitInspector } from './QubitInspector'

const initial = location.hash === '#qubit-tour' ? qubitTour : examples[0]
type Run = Session & { result: Result }
const blank: Session = {
  file: { name: 'untitled.qasm', source: 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\n' },
  reference: null,
}

export default function App() {
  const [draft, setDraft] = useState(initial)
  const [showQubits, setShowQubits] = useState(initial === qubitTour || location.hash === '#qubits')
  const [qubit, setQubit] = useState(0)
  const [revision, setRevision] = useState(0)
  const [run, setRun] = useState<Run>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Problem>()
  const [step, setStep] = useState(0)
  const request = useRef<AbortController | null>(null)
  const timeline = useRef<HTMLDivElement>(null)
  const result = run?.result
  const gates = result?.working.operations ?? []
  const comparison = result?.comparison
  const stale = run && (run.file.source !== draft.file.source || run.reference !== draft.reference)
  const active = gates[step - 1]
  const line = error?.field === 'source' ? (error.line ?? 0) : stale ? 0 : (active?.line ?? 0)

  async function execute(session: Session, position?: number) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(undefined)
    try {
      const data = await simulate(session, controller.signal)
      if (controller.signal.aborted) return
      setRun({ ...session, result: data })
      setQubit((q) => (q < data.working.numQubits ? q : 0))
      const last = data.working.operations.length
      setStep(Math.min(position ?? data.comparison?.firstStateStep ?? last, last))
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
    void execute(initial)
    return () => request.current?.abort()
  }, [])

  function edit(source: string) {
    request.current?.abort()
    setBusy(false)
    setError(undefined)
    setDraft({ ...draft, file: { ...draft.file, source } })
  }
  function open(session: Session) {
    if (stale && !window.confirm('Discard your unrun changes?')) return
    setDraft(session)
    setQubit(0)
    if (session === qubitTour) setShowQubits(true)
    setRevision((r) => r + 1)
    setRun(undefined)
    setStep(0)
    void execute(session)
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
    const el = timeline.current?.querySelector<HTMLElement>('[aria-current="step"]')
    const pane = timeline.current
    if (!pane || !el) return
    // Never scroll the document to reveal a history row below the mobile fold.
    const y = el.getBoundingClientRect().top - pane.getBoundingClientRect().top
    if (y < 0) pane.scrollTop += y
    else if (y + el.offsetHeight > pane.clientHeight)
      pane.scrollTop += y + el.offsetHeight - pane.clientHeight
  }, [step, result])

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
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
    <div className="app">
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
            onChange={(e) => open(examples[Number(e.target.value)])}
          >
            <option value="" disabled>
              Load example
            </option>
            {examples.map(({ file }, index) => (
              <option key={file.name} value={index}>
                {file.name}
              </option>
            ))}
          </select>
        </label>
        <span className="mode">
          <span aria-hidden="true" />
          Ideal simulation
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
      <div className="workspace">
        <aside>
          <section className="source">
            <div className="tab-strip">
              <div className="tab">
                <IconFileText />
                {draft.file.name}
                <button
                  aria-label="Close file and start a new circuit"
                  title="New circuit"
                  onClick={() => open(blank)}
                >
                  <IconX />
                </button>
              </div>
            </div>
            <SourceEditor
              key={revision}
              initial={draft.file.source}
              onEdit={edit}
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
          <section className="history">
            <h2>Trace history</h2>
            <div ref={timeline} className="steps">
              {result &&
                [undefined, ...gates].map((gate, k) => (
                  <button
                    key={k}
                    onClick={() => move(k)}
                    aria-current={step === k ? 'step' : undefined}
                  >
                    <span className="number">{String(k).padStart(2, '0')}</span>
                    <span className="gate-name">
                      {gateName(gate)}
                      {comparison?.firstStateStep === k && <small>First state change</small>}
                      {comparison?.firstProbabilityStep === k && (
                        <small>First probability change</small>
                      )}
                    </span>
                  </button>
                ))}
            </div>
            <nav aria-label="Trace history">
              <button disabled={!step} onClick={() => move(step - 1)}>
                <IconChevronLeft />
                Back
              </button>
              <button disabled={step >= gates.length} onClick={() => move(step + 1)}>
                Next
                <IconChevronRight />
              </button>
            </nav>
          </section>
        </aside>
        <main aria-busy={busy}>
          {run ? (
            <>
              <Circuit
                trace={run.result.working}
                step={step}
                move={move}
                selected={showQubits ? qubit : null}
                showQubits={setShowQubits}
                inspect={(q) => {
                  setQubit(q)
                  setShowQubits(true)
                }}
              />
              {showQubits ? (
                <QubitInspector
                  key={revision}
                  result={run.result}
                  step={step}
                  move={move}
                  qubit={qubit}
                  select={setQubit}
                />
              ) : (
                <Inspector key={revision} run={run} step={step} />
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
