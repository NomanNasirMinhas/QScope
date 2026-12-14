import { useLayoutEffect, useRef } from 'react'
import {
  IconFlask,
  IconChevronLeft,
  IconSphere,
  IconChartBar,
  IconChevronRight,
  IconCirclePlus,
  IconPointFilled,
  IconX,
} from '@tabler/icons-react'
import { gateName, type Trace } from './trace'

type Props = {
  trace: Trace
  step: number
  move: (n: number) => void
  stops: number[]
  onToggle: (step: number) => void
  selected: number | null
  measuring: boolean
  measure: () => void
  showQubits: (active: boolean) => void
  inspect: (q: number) => void
}

export function Circuit({
  trace,
  step,
  move,
  selected,
  measuring,
  measure,
  showQubits,
  inspect,
  stops,
  onToggle,
}: Props) {
  const chart = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { operations, numQubits } = trace
  const count = operations.length
  // The canvas draws the data grid and wires. Real buttons above it keep
  // every operation keyboard accessible, including multi-qubit gates.
  useLayoutEffect(() => {
    const element = chart.current!
    const surface = canvas.current!
    const observer = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect()
      const scale = window.devicePixelRatio || 1
      surface.width = Math.round(width * scale)
      surface.height = Math.round(height * scale)
      const ctx = surface.getContext('2d')!
      ctx.scale(scale, scale)
      const firstWire = element.querySelector<HTMLElement>('.wire-label')!
      const gridTop = firstWire.offsetTop,
        start = firstWire.offsetWidth * 0.82
      const gap = (height - gridTop) / numQubits
      ctx.fillStyle = '#d4deed'
      for (let x = 8; x < width; x += 18)
        for (let y = gridTop; y < height; y += 18) ctx.fillRect(x, y, 1.5, 1.5)
      ctx.fillStyle = '#202334'
      for (let i = 0; i < numQubits; i++)
        ctx.fillRect(start, Math.round(gridTop + (i + 0.5) * gap), width - start, 1.7)
      operations.forEach((gate, index) => {
        if (gate.qubits.length < 2) return
        const column = element.querySelectorAll<HTMLElement>('.operation')[index]
        const [a, b] = gate.qubits
        ctx.fillRect(
          Math.round(column.offsetLeft + column.offsetWidth / 2) - 1,
          gridTop + (Math.min(a, b) + 0.5) * gap,
          2,
          Math.abs(a - b) * gap,
        )
      })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [trace])
  useLayoutEffect(() => {
    const column = chart.current?.querySelector<HTMLButtonElement>('[aria-current="step"]')
    const pane = chart.current?.parentElement
    if (!pane) return
    if (!column) {
      pane.scrollTo(0, 0)
      return
    }
    const left = column.offsetLeft
    if (left < pane.scrollLeft) pane.scrollLeft = left
    if (left + column.offsetWidth > pane.scrollLeft + pane.clientWidth)
      pane.scrollLeft = left + column.offsetWidth - pane.clientWidth
    const gate = column.querySelector<HTMLElement>('.on-wire')
    if (gate && pane.scrollHeight > pane.clientHeight) {
      const y = gate.getBoundingClientRect().top - pane.getBoundingClientRect().top
      if (y < 0 || y + gate.offsetHeight > pane.clientHeight)
        pane.scrollTop += y + gate.offsetHeight / 2 - pane.clientHeight / 2
    }
  }, [step, trace])

  return (
    <section className="circuit">
      <div className="section-title">
        <h2>Circuit</h2>
        <div className="view-switch" role="group" aria-label="Inspector view">
          <button aria-pressed={selected === null && !measuring} onClick={() => showQubits(false)}>
            <IconChartBar /> Statevector
          </button>
          <button aria-pressed={selected !== null} onClick={() => showQubits(true)}>
            <IconSphere /> Qubits
          </button>
          <button aria-pressed={measuring} onClick={measure}>
            <IconFlask /> Measure
          </button>
        </div>
        <div className="controls">
          <button
            className="outline"
            aria-label="Previous gate"
            onClick={() => move(step - 1)}
            disabled={!step}
          >
            <IconChevronLeft />
          </button>
          <span aria-live="polite">
            Step {step} of {count}
          </span>
          <button
            className="outline"
            aria-label="Next gate"
            onClick={() => move(step + 1)}
            disabled={step === count}
          >
            <IconChevronRight />
          </button>
        </div>
      </div>
      <div className="canvas-scroll">
        <div
          ref={chart}
          className="diagram"
          style={{
            minWidth: count <= 5 ? '100%' : 9 + count * 3.75 + 'rem',
            minHeight: 1.8 + numQubits * 3.25 + 'rem',
          }}
        >
          <canvas ref={canvas} aria-hidden="true" />
          <div className="labels">
            {Array.from({ length: numQubits }, (_, q) => (
              <div key={q} className="wire-label">
                <button
                  aria-label={'Inspect q' + q}
                  title={'Inspect q' + q}
                  aria-pressed={selected === q}
                  onClick={() => inspect(q)}
                >
                  q{q}
                </button>
              </div>
            ))}
          </div>
          {operations.map((gate, i) => (
            <button
              key={i}
              aria-current={step === i + 1 ? 'step' : undefined}
              aria-label={
                'Step ' +
                (i + 1) +
                ', ' +
                gateName(gate) +
                (stops.includes(i + 1) ? ', breakpoint' : '')
              }
              title={
                gateName(gate) +
                ' · Line ' +
                gate.line +
                ' · Shift+click to ' +
                (stops.includes(i + 1) ? 'remove' : 'add') +
                ' breakpoint'
              }
              className={'operation' + (stops.includes(i + 1) ? ' marked' : '')}
              onClick={(event) => (event.shiftKey ? onToggle(i + 1) : move(i + 1))}
            >
              <span className="ordinal">{i + 1}</span>
              <span className="targets">
                {gate.qubits.map((q, j) => (
                  <span
                    className="on-wire"
                    key={q}
                    style={{ top: ((q + 0.5) / numQubits) * 100 + '%' }}
                  >
                    {gate.name === 'swap' ? (
                      <IconX className="swap" />
                    ) : gate.name === 'cx' || gate.name === 'cz' ? (
                      j === 0 || gate.name === 'cz' ? (
                        <IconPointFilled className="control" />
                      ) : (
                        <IconCirclePlus className="target" />
                      )
                    ) : (
                      <span className="unitary">
                        {gate.name === 'id' ? 'I' : gate.name.toUpperCase()}
                      </span>
                    )}
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
