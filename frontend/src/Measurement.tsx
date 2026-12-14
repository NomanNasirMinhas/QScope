import { useEffect, useState } from 'react'
import { IconRefresh, IconDownload } from '@tabler/icons-react'
import { distributionDistance, measure, type Probe, type Settings } from './experiment'
import type { Trace } from './trace'

type Props = {
  trace: Trace
  source: string
  replayed?: { settings: Settings; data: Probe[] }
  step: number
  settings: Settings
  change: (next: Settings) => void
}
const pct = (p: number) => (100 * p).toFixed(2) + '%'
const options = [
  ['bit', 'Bit flip · X'],
  ['phase', 'Phase flip · Z'],
  ['pauli', 'Random X / Y / Z'],
] as const

function Numeric({
  name,
  value,
  min,
  max,
  commit,
}: {
  name: string
  value: number
  min: number
  max: number
  commit: (v: number) => void
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <label>
      {name}
      <input
        type="number"
        value={text}
        min={min}
        max={max}
        step="1"
        onChange={(e) => {
          setText(e.target.value)
          if (e.target.value && e.target.validity.valid) commit(+e.target.value)
        }}
        onBlur={() => setText(String(value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </label>
  )
}

export function Measurement({ trace, source, step, settings, change, replayed }: Props) {
  const [retry, setRetry] = useState(0)
  const [response, setResponse] = useState<{
    source: string
    settings: Settings
    data?: Probe[]
    error?: string
  }>()
  const restored = replayed?.settings === settings ? replayed : undefined
  const patch = (next: Partial<Settings>) => change({ ...settings, ...next })
  useEffect(() => {
    if (restored) return
    const request = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const data = await measure(source, settings, request.signal)
        if (!request.signal.aborted) setResponse({ source, settings, data })
      } catch (error) {
        if (!request.signal.aborted)
          setResponse({
            source,
            settings,
            error: error instanceof Error ? error.message : 'Measurement failed.',
          })
      }
    }, 160)
    return () => {
      window.clearTimeout(timer)
      request.abort()
    }
  }, [source, settings, retry, restored])
  const current =
    response?.source === source && response.settings === settings ? response : undefined
  const all = restored?.data ?? current?.data
  const record = all?.[step]
  const path = settings.mode === 'trajectory'
  const errors = all
    ?.slice(0, step + 1)
    .flatMap((r, i) => r.errors.map((e) => 'Step ' + i + ' · ' + e))
  const ideal = trace.snapshots[step].amplitudes.map(([r, i]) => r * r + i * i)
  const basis = (i: number) => i.toString(2).padStart(trace.numQubits, '0')
  function download() {
    if (!record) return
    const csv = [
      'basis,ideal,model,shots,frequency,post_measurement',
      ...record.counts.map((n, i) =>
        [
          basis(i),
          ideal[i],
          record.probabilities[i],
          n,
          n / settings.shots,
          record.postProbabilities[i],
        ].join(','),
      ),
    ]
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([csv.join('\n') + '\n'], { type: 'text/csv' }))
    link.href = url
    link.download = 'qscope-step-' + step + '.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  return (
    <section className="measurement" aria-label="Measurement and noise">
      <div className="lab-title">
        <h2>Measurement</h2>
        <span>Working circuit · Step {step}</span>
        <button onClick={download} disabled={!record} title="Export distribution">
          <IconDownload />
          CSV
        </button>
      </div>
      <div className="lab-settings">
        <label>
          Evolution
          <select
            value={settings.mode}
            onChange={(e) => patch({ mode: e.target.value as Settings['mode'] })}
          >
            <option value="ensemble">Ensemble</option>
            <option value="trajectory">Trajectory</option>
          </select>
        </label>
        <label>
          After each gate
          <select
            value={settings.channel}
            onChange={(e) => patch({ channel: e.target.value as Settings['channel'] })}
          >
            {options.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Per wire · {Number((100 * settings.probability).toFixed(3))}%
          <input
            type="range"
            min="0"
            max="100"
            aria-label="Error probability percent"
            step="0.1"
            value={100 * settings.probability}
            onChange={(e) => patch({ probability: Number(e.target.value) / 100 })}
          />
        </label>
        <Numeric
          name="Shots"
          min={1}
          max={100000}
          value={settings.shots}
          commit={(shots) => patch({ shots })}
        />
        <Numeric
          name="Seed"
          min={0}
          max={4294967295}
          value={settings.seed}
          commit={(seed) => patch({ seed })}
        />
        <button
          className="outline"
          title="Sample with the next seed"
          aria-label="New sample"
          onClick={() => patch({ seed: (settings.seed + 1) >>> 0 })}
        >
          <IconRefresh />
        </button>
      </div>
      <p className="lab-note">
        {path
          ? 'Shots repeat one sampled error history.'
          : 'Shots sample the distribution averaged over all error histories.'}{' '}
        Each step measures a fresh circuit prefix.
      </p>
      {current?.error ? (
        <div role="alert">
          {current.error}{' '}
          <button
            onClick={() => {
              setResponse(undefined)
              setRetry((n) => n + 1)
            }}
          >
            Retry
          </button>
        </div>
      ) : !record ? (
        <p role="status">Simulating measurements…</p>
      ) : (
        <>
          {path && (
            <div className="faults">Errors through this step · {errors?.join(' / ') || 'None'}</div>
          )}
          <div className="collapse">
            <label>
              Measure{' '}
              <select
                aria-label="Measure target"
                value={settings.wire ?? 'all'}
                onChange={(e) => patch({ wire: e.target.value === 'all' ? null : +e.target.value })}
              >
                <option value="all">All wires</option>
                {Array.from({ length: trace.numQubits }, (_, q) => (
                  <option key={q} value={q}>
                    q{q}
                  </option>
                ))}
              </select>
            </label>
            <span role="status">
              Outcome <strong>{record.outcome}</strong> · {pct(record.outcomeProbability)}
            </span>
            <span title="Full-register purity before and after projection">
              Purity{' '}
              <b>
                {record.purity.toFixed(3)} → {record.postPurity.toFixed(3)}
              </b>
            </span>
            <span title="Total variation distance from the ideal distribution">
              Distance <b>{distributionDistance(ideal, record.probabilities).toFixed(3)}</b>
            </span>
          </div>
          <div className="table-wrap">
            <table aria-label="Measurement results">
              <thead>
                <tr>
                  <th>Basis</th>
                  <th>Ideal</th>
                  <th>{path ? 'Path' : 'Ensemble'}</th>
                  <th>Counts</th>
                  <th>Observed</th>
                  <th>After collapse</th>
                </tr>
              </thead>
              <tbody>
                {record.counts.map((n, i) => (
                  <tr key={i} className={record.postProbabilities[i] > 1e-12 ? 'projected' : ''}>
                    <td>|{basis(i)}⟩</td>
                    <td>{pct(ideal[i])}</td>
                    <td>{pct(record.probabilities[i])}</td>
                    <td>{n}</td>
                    <td>
                      <div className="sample-bar">
                        {pct(n / settings.shots)}
                        <meter
                          min="0"
                          max={settings.shots}
                          value={n}
                          aria-label={'Count for ' + basis(i)}
                        />
                      </div>
                    </td>
                    <td>{pct(record.postProbabilities[i])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lab-note">
            Counts cover all wires. The orange rows show one separate Z-basis measurement.
            Subsequent gates use the unmeasured state.
          </p>
        </>
      )}
    </section>
  )
}
