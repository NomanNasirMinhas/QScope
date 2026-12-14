import { useLayoutEffect, useMemo, useRef } from 'react'
import { IconLink, IconUnlink } from '@tabler/icons-react'
import { BlochSphere } from './BlochSphere'
import { reduceQubit, localDistance, type LocalState } from './qubit'
import { percent } from './analysis'
import { gateName, type Complex, type Result, type Trace } from './trace'
import './qubits.css'

function decimal(value: number) {
  if (Math.abs(value) < 1e-12) return '0.0000'
  if (Math.abs(value) < 0.00005) return value.toExponential(1).replace('-', '−')
  return value.toFixed(4).replace('-', '−')
}

function entry([r, i]: Complex) {
  if (Math.abs(i) < 1e-12) return decimal(r)
  if (Math.abs(r) < 1e-12) return decimal(i) + 'i'
  return decimal(r) + (i < 0 ? ' − ' : ' + ') + decimal(Math.abs(i)) + 'i'
}

function Density({ local, qubit }: { local: LocalState; qubit: number }) {
  return (
    <div className="density">
      <h3>
        Reduced density matrix{' '}
        <span>
          ρ<sub>{qubit}</sub>
        </span>
      </h3>
      <div
        className="matrix"
        role="table"
        aria-label="Reduced density matrix in the zero, one basis"
      >
        {local.matrix.map((row, i) => (
          <div role="row" key={i}>
            {row.map((value, j) => (
              <span role="cell" key={j} title={'ρ' + i + j + ' = ' + value.join(', ')}>
                {entry(value)}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="qubit-probability">
        <span>
          |0⟩ <b>{percent(local.matrix[0][0][0])}</b>
        </span>
        <div aria-hidden="true">
          <div style={{ width: 100 * local.matrix[0][0][0] + '%' }} />
        </div>
        <span>
          |1⟩ <b>{percent(local.matrix[1][1][0])}</b>
        </span>
      </div>
      <dl className="qubit-metrics">
        <div title="Tr(ρ²) ranges from 0.5 for a maximally mixed qubit to 1 for a pure qubit.">
          <dt>Purity</dt>
          <dd>{decimal(local.purity)}</dd>
        </div>
        <div title="Distance from the center of the sphere. A pure state lies on its surface.">
          <dt>Vector length</dt>
          <dd>{decimal(local.radius)}</dd>
        </div>
      </dl>
    </div>
  )
}

type HistoryProps = {
  trace: Trace
  series: LocalState[]
  step: number
  move: (index: number) => void
}
function EntropyHistory({ trace, series, step, move }: HistoryProps) {
  const bits = series[step].entropy
  const scroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = scroll.current
    const point = box?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!box || !point) return
    const { offsetLeft: left, offsetWidth: width } = point
    if (left < box.scrollLeft || left + width > box.scrollLeft + box.clientWidth)
      box.scrollLeft = left - (box.clientWidth - width) / 2
  }, [step, trace])
  return (
    <div className="entropy-history">
      <div className="section-title">
        <h3>Entanglement entropy</h3>
        <strong>
          {decimal(bits)} {Math.abs(bits - 1) < 1e-9 ? 'bit' : 'bits'}
        </strong>
      </div>
      <div className="entropy-chart">
        <div className="entropy-scale" aria-hidden="true">
          <span>1</span>
          <span>0</span>
        </div>
        <div className="entropy-scroll" ref={scroll}>
          <div className="entropy-steps" style={{ minWidth: series.length * 2.95 + 'rem' }}>
            {series.map(({ entropy }, i) => {
              const label =
                'Step ' +
                i +
                ' · ' +
                gateName(trace.operations[i - 1]) +
                ' · ' +
                decimal(entropy) +
                ' bits'
              return (
                <button
                  key={i}
                  aria-label={label}
                  title={label}
                  aria-current={i === step ? 'step' : undefined}
                  onClick={() => move(i)}
                >
                  <span className="entropy-point">
                    {i + 1 < series.length && (
                      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
                        <line
                          x1="0"
                          x2="100"
                          y1={100 * (1 - entropy)}
                          y2={100 * (1 - series[i + 1].entropy)}
                          stroke="var(--blue)"
                          strokeWidth="2"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                    )}
                    <span style={{ bottom: 100 * entropy + '%' }} />
                  </span>
                  <span className="entropy-label">
                    {i} {i ? trace.operations[i - 1].name.toUpperCase() : 'Start'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

type Props = {
  result: Result
  step: number
  move: (step: number) => void
  qubit: number
  select: (q: number) => void
  showReference: boolean
  setShowReference: (on: boolean) => void
}

export function QubitInspector({
  result,
  step,
  move,
  qubit,
  select,
  showReference,
  setShowReference,
}: Props) {
  const { working, comparison, comparisonIssue } = result
  const reference = comparison ? result.reference : null
  const trace = showReference && reference ? reference : working
  const series = useMemo(
    () => trace.snapshots.map((snapshot) => reduceQubit(snapshot.amplitudes, qubit)),
    [trace, qubit],
  )
  const local = series[step]
  const other =
    reference &&
    reduceQubit((showReference ? working : reference).snapshots[step].amplitudes, qubit)
  const distance = other && localDistance(local.vector, other.vector)
  const q = 'q' + qubit
  const state = local.maximallyMixed ? 'Maximally mixed' : local.entangled ? 'Mixed' : 'Pure'
  const summary = !comparison
    ? local.entangled
      ? q + ' is entangled with the rest of the register.'
      : trace.numQubits === 1
        ? 'One qubit in the register.'
        : q + ' is independent of the rest of the register.'
    : distance !== null && distance > 1e-9
      ? 'Local trace distance ' + decimal(distance) + ' between runs.'
      : 1 - comparison.steps[step].fidelity > 1e-9
        ? 'The runs match on ' + q + ' but differ as a whole.'
        : 'Both runs match at this step.'

  return (
    <section className="qubit-inspector" aria-label="Single-qubit inspector">
      <div className="qubit-heading">
        <h2>Qubit inspector</h2>
        <div className="wire-picker" role="group" aria-label="Inspect qubit">
          {Array.from({ length: trace.numQubits }, (_, i) => (
            <button key={i} aria-pressed={i === qubit} onClick={() => select(i)}>
              q{i}
            </button>
          ))}
        </div>
        {reference && (
          <div role="group" className="view-switch run-picker" aria-label="Inspected run">
            <button aria-pressed={showReference} onClick={() => setShowReference(true)}>
              Reference
            </button>
            <button aria-pressed={!showReference} onClick={() => setShowReference(false)}>
              Working
            </button>
          </div>
        )}
      </div>
      <div className="qubit-status" role="status">
        <strong className={local.entangled ? 'entangled' : ''}>
          {local.entangled ? <IconLink /> : <IconUnlink />}
          {local.entangled ? 'Entangled' : 'Separable'}
        </strong>
        <span>
          {state} · {summary}
        </span>
      </div>
      {comparisonIssue && <p className="warning">{comparisonIssue.message}</p>}
      <div className="qubit-detail">
        <div className="globe">
          <BlochSphere vector={local.vector} qubit={qubit} />
          <div className="coordinates">
            {local.vector.map((value, i) => (
              <span key={i}>
                <b>{'XYZ'[i]}</b> {decimal(value)}
              </span>
            ))}
          </div>
        </div>
        <Density local={local} qubit={qubit} />
      </div>
      <EntropyHistory trace={trace} series={series} step={step} move={move} />
    </section>
  )
}
