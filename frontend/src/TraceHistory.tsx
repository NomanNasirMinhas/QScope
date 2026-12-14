import { useEffect, useRef } from 'react'
import {
  IconChevronLeft,
  IconChevronRight,
  IconPlayerSkipBack,
  IconPlayerPlayFilled,
  IconX,
} from '@tabler/icons-react'
import { gateName, type Result } from './trace'
import type { neighbors } from './breakpoints'

type Props = {
  result: Result | undefined
  step: number
  move: (step: number) => void
  stops: number[]
  targets: ReturnType<typeof neighbors>
  toggle: (step: number) => void
  clear: () => void
  clearNotice: () => void
  busy: boolean
  removed: number
}

export function TraceHistory({
  result,
  step,
  move,
  stops,
  targets,
  toggle,
  clear,
  clearNotice,
  busy,
  removed,
}: Props) {
  const timeline = useRef<HTMLDivElement>(null)
  const { previous, next } = targets
  const gates = result?.working.operations ?? []
  const comparison = result?.comparison
  useEffect(() => {
    const pane = timeline.current
    const el = pane?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!pane || !el) return
    // Only scroll the history pane, even when it sits below the fold on mobile.
    const y = el.getBoundingClientRect().top - pane.getBoundingClientRect().top
    if (y < 0) pane.scrollTop += y
    else if (y + el.offsetHeight > pane.clientHeight)
      pane.scrollTop += y + el.offsetHeight - pane.clientHeight
  }, [step, result])

  return (
    <section className="history">
      <div className="history-heading">
        <h2>Trace history</h2>
        <div
          className="stop-count"
          title="Click a gate’s circle or line number to toggle a breakpoint. F9 toggles the selected gate."
        >
          <span role="status">
            {stops.length} {stops.length === 1 ? 'breakpoint' : 'breakpoints'}
          </span>
          {!!stops.length && (
            <button
              disabled={busy}
              aria-label="Clear all breakpoints"
              title="Clear all breakpoints"
              onClick={clear}
            >
              <IconX />
            </button>
          )}
        </div>
      </div>
      {!!removed && (
        <p role="status" className="stop-notice">
          {removed} {removed === 1 ? 'breakpoint removed' : 'breakpoints removed'} after the circuit
          changed.
          <button aria-label="Dismiss breakpoint notice" onClick={clearNotice}>
            <IconX />
          </button>
        </p>
      )}
      <div className="steps" ref={timeline}>
        {result &&
          [undefined, ...gates].map((gate, k) => {
            const marked = stops.includes(k)
            const action = marked ? 'Remove breakpoint' : 'Add breakpoint'
            return (
              <div key={k} className={'trace-row' + (step === k ? ' current' : '')}>
                <button
                  className="step-jump"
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
                {gate && (
                  <button
                    className="stop-toggle"
                    onClick={() => toggle(k)}
                    aria-label={action + ' at step ' + k}
                    aria-pressed={marked}
                    title={action + ' after ' + gateName(gate) + ' · Line ' + gate.line}
                    disabled={busy}
                  >
                    <span />
                  </button>
                )}
              </div>
            )
          })}
      </div>
      <nav aria-label="Trace history">
        <button disabled={!step} onClick={() => move(step - 1)} aria-label="Back">
          <IconChevronLeft />
          <span>Back</span>
        </button>
        <div className="stop-controls">
          <button
            disabled={previous === undefined}
            onClick={() => previous !== undefined && move(previous)}
            aria-label="Previous breakpoint"
            aria-keyshortcuts="Shift+F8"
            title="Previous breakpoint (Shift+F8)"
          >
            <IconPlayerSkipBack />
          </button>
          <button
            disabled={next === undefined}
            onClick={() => next !== undefined && move(next)}
            aria-label="Continue"
            aria-keyshortcuts="F8"
            title="Continue to next breakpoint (F8)"
          >
            <IconPlayerPlayFilled /> Continue
          </button>
        </div>
        <button disabled={step >= gates.length} onClick={() => move(step + 1)} aria-label="Next">
          <span>Next</span>
          <IconChevronRight />
        </button>
      </nav>
    </section>
  )
}
