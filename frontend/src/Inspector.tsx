import type { ViewSettings } from './sessionFile'
import { IconChevronDown } from '@tabler/icons-react'
import { amplitude, explanation, inspect, ket, percent, phaseText } from './analysis'
import type { Complex, FileData, Gate, Result, Session } from './trace'

function SignedAxis({ value, label }: { value: number; label?: string }) {
  return (
    <div className="axis" role="img" aria-label={(label ?? 'Amplitude') + ' ' + value}>
      <div className="track">
        <span
          style={{ left: 50 + Math.min(value, 0) * 50 + '%', width: Math.abs(value) * 50 + '%' }}
        />
      </div>
      <div className="ticks">
        <span>−1</span>
        <span>{label ?? '0'}</span>
        <span>+1</span>
      </div>
    </div>
  )
}

function Reading({
  title,
  gate,
  file,
  value,
  changed,
}: {
  title: string
  gate?: Gate
  file: FileData
  value: Complex
  changed: boolean
}) {
  const code = gate ? file.source.split(/\r?\n/)[gate.line - 1] : 'Initial state'
  const complex = Math.abs(value[1]) > 1e-12
  return (
    <div className={'reading' + (changed ? ' changed' : '')}>
      <h3>{title}</h3>
      <code title={code}>
        <span>{gate?.line ?? '–'}</span>
        <b>{code.trim().split(/\s+/)[0]}</b>
        {code.trim().replace(/^\S+/, '')}
      </code>
      <strong className={complex ? 'complex' : ''} title={value.join(', ')}>
        {amplitude(value)}
      </strong>
      <div className="axes">
        <SignedAxis value={value[0]} label={complex ? 'Re' : undefined} />
        {complex && <SignedAxis value={value[1]} label="Im" />}
      </div>
    </div>
  )
}

type Props = {
  run: Session & { result: Result }
  step: number
  view: ViewSettings
  updateView: (patch: Partial<ViewSettings>) => void
}

export function Inspector({ run, step, view, updateView }: Props) {
  const { basis, changedOnly: filter } = view
  const { working, comparison, comparisonIssue } = run.result
  const reference = comparison ? run.result.reference : null
  const { rows, shared } = inspect(
    working.snapshots[step].amplitudes,
    reference?.snapshots[step].amplitudes,
  )
  const selected =
    (basis !== null && rows[basis]) ||
    rows.find((r) => r.changed) ||
    rows.find((r) => r.probability > 1e-12) ||
    rows[0]
  const visible = filter && comparison ? rows.filter((r) => r.changed) : rows
  const anchor = shared >= 0 ? ket(shared, working.numQubits) : 'separate anchors'
  const anchorNote =
    'Amplitudes aligned to ' + anchor + '. Probability bars show the working circuit.'
  return (
    <>
      <section className="compare" title={anchorNote}>
        <div className="section-title">
          <h2>{comparison ? 'Compare runs' : 'Working state'}</h2>
          <label className="picker outline basis-picker">
            {ket(selected.index, working.numQubits)}
            <IconChevronDown />
            <select
              aria-label="Inspect basis state"
              value={selected.index}
              onChange={(e) => updateView({ basis: Number(e.target.value) })}
            >
              {rows.map((row) => (
                <option key={row.index} value={row.index}>
                  {ket(row.index, working.numQubits)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className={comparisonIssue ? 'warning' : ''} role="status">
          {comparisonIssue?.message ?? explanation(selected, comparison?.steps[step], shared)}
        </p>
        <div className="readings">
          {reference && run.reference && selected.ref && (
            <Reading
              title="Reference"
              file={run.reference}
              gate={reference.operations[step - 1]}
              value={selected.ref}
              changed={false}
            />
          )}
          <Reading
            title="Working"
            file={run.file}
            gate={working.operations[step - 1]}
            value={selected.value}
            changed={selected.changed}
          />
        </div>
      </section>
      <section className="basis">
        <div className="section-title">
          <h2>Basis states</h2>
          {comparison && (
            <label className="filter">
              Changed only
              <input
                type="checkbox"
                role="switch"
                checked={filter}
                onChange={(e) => updateView({ changedOnly: e.target.checked })}
              />
            </label>
          )}
        </div>
        <div className="table-wrap">
          <table aria-label="Basis states" title={anchorNote}>
            <thead>
              <tr>
                <th>Basis</th>
                {comparison && <th>Reference</th>}
                <th>{comparison ? 'Working' : 'Amplitude'}</th>
                <th>{comparison ? 'Phase shift' : 'Phase'}</th>
                <th title="Reference → working when probabilities differ">Probability</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const diff =
                  row.referenceProbability !== undefined &&
                  Math.abs(row.referenceProbability - row.probability) > 1e-9
                return (
                  <tr
                    key={row.index}
                    className={row.changed ? 'changed' : ''}
                    onClick={() => updateView({ basis: row.index })}
                  >
                    <td>
                      <button aria-pressed={selected.index === row.index}>
                        {ket(row.index, working.numQubits)}
                      </button>
                    </td>
                    {row.ref && <td title={row.ref.join(', ')}>{amplitude(row.ref)}</td>}
                    <td title={row.value.join(', ')} className="value">
                      {amplitude(row.value)}
                    </td>
                    <td>{phaseText(row.phase)}</td>
                    <td>
                      <div className="probability">
                        <span>
                          {diff && percent(row.referenceProbability!) + ' → '}
                          {percent(row.probability)}
                        </span>
                        <progress
                          value={row.probability}
                          max={1}
                          aria-label="Working probability"
                        />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!visible.length && <p className="none">No amplitudes changed at this step.</p>}
        </div>
      </section>
    </>
  )
}
