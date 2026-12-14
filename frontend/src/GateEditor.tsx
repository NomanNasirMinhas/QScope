import { useEffect, useRef, useState } from 'react'
import { IconArrowDown, IconArrowUp, IconGripVertical, IconTrash, IconX } from '@tabler/icons-react'
import {
  parseProgram,
  editProgram,
  printProgram,
  instruction,
  pair,
  rotation,
  names,
  type Name,
} from './gateProgram'
import type { Trace } from './trace'

type Props = {
  source: string
  trace: Trace
  step: number
  close: () => void
  apply: (source: string, step: number) => void
}
export function GateEditor({ source, trace, step, close, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ name: Name } | { from: number } | null>(null)
  const [program, setProgram] = useState(() => parseProgram(source, trace))
  const [index, setIndex] = useState(Math.max(0, step - 1))
  const [name, setName] = useState<Name>('h')
  const [a, setA] = useState(0),
    [b, setB] = useState(1)
  const [theta, setTheta] = useState('pi/2')
  const [error, setError] = useState('')
  const rows = program.rows
  const width = trace.numQubits
  const edited = printProgram(program)
  const change = (
    i: number,
    kind: 'insert' | 'replace' | 'remove' | 'move',
    gate = name,
    from = index,
  ) => {
    try {
      const next = editProgram(
        program,
        i,
        kind === 'remove'
          ? { kind }
          : kind === 'move'
            ? { kind, from }
            : { kind, code: instruction(gate, a, b, theta, width) },
      )
      if (new TextEncoder().encode(printProgram(next)).length > 16384)
        throw new Error('Circuit source exceeds 16 KiB.')
      setProgram(next)
      setIndex(Math.max(0, Math.min(i, next.rows.length - 1)))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const inspect = (i: number) => {
    setIndex(i)
    setError('')
    const text = rows[i].line.split('//')[0]
    const wires = Array.from(text.matchAll(/q\s*\[\s*(\d+)/g), (m) => +m[1])
    setName(text.trim().match(/^[a-z]+/)![0] as Name)
    setA(wires[0])
    setB(wires[1] ?? (wires[0] === 0 ? 1 : 0))
    setTheta(text.match(/\(([^)]+)\)/)?.[1] ?? 'pi/2')
  }
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    if (rows.length) inspect(index)
    return () => d.close()
  }, [])
  useEffect(() => {
    dialog.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' })
  }, [index, rows.length])
  const drop = (i: number) => {
    const item = drag.current
    drag.current = null
    if (!item) return
    if ('name' in item) {
      setName(item.name)
      change(i, 'insert', item.name)
    } else change(Math.min(i, rows.length - 1), 'move', name, item.from)
  }
  const wires = Array.from({ length: width }, (_, q) => (
    <option value={q} key={q}>
      q{q}
    </option>
  ))
  return (
    <dialog
      className="session-dialog gate-editor"
      ref={dialog}
      aria-label="Gate editor"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="section-title">
        <h2>Gate editor</h2>
        <button aria-label="Close gate editor" onClick={close}>
          <IconX />
        </button>
      </div>
      <p>
        Choose a gate and its wires. Drag a gate onto a step to insert it there, or use the buttons
        below.
      </p>
      <div className="gate-layout">
        <div>
          <h3>Gate palette</h3>
          <div className="palette">
            {names.map((g) => (
              <button
                key={g}
                aria-pressed={g === name}
                disabled={width < 2 && pair(g)}
                draggable={width > 1 || !pair(g)}
                onClick={() => {
                  setName(g)
                  setError('')
                }}
                onDragStart={(e) => {
                  drag.current = { name: g }
                  e.dataTransfer.setData('text/plain', g)
                  setName(g)
                }}
                onDragEnd={() => {
                  drag.current = null
                }}
              >
                {g.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="gate-fields">
            <label>
              {pair(name) ? (name === 'swap' ? 'First wire' : 'Control') : 'Wire'}
              <select value={a} onChange={(e) => setA(+e.target.value)}>
                {wires}
              </select>
            </label>
            {width > 1 && (
              <label>
                {pair(name) && name !== 'swap' ? 'Target' : 'Second wire'}
                <select value={b} onChange={(e) => setB(+e.target.value)}>
                  {wires}
                </select>
              </label>
            )}
            {rotation(name) && (
              <label>
                Angle
                <input value={theta} onChange={(e) => setTheta(e.target.value)} />
              </label>
            )}
          </div>
          <div className="gate-actions">
            <button
              className="outline"
              onClick={() => change(rows.length ? index + 1 : 0, 'insert')}
            >
              {rows.length ? 'Insert after ' + (index + 1) : 'Add first gate'}
            </button>
            <button
              className="outline"
              disabled={!rows.length}
              onClick={() => change(index, 'insert')}
            >
              Insert before
            </button>
            <button
              className="outline"
              disabled={!rows.length}
              onClick={() => change(index, 'replace')}
            >
              Replace
            </button>
          </div>
          {error && (
            <p role="alert" className="session-error">
              {error}
            </p>
          )}
        </div>
        <div>
          <h3>Sequence · {rows.length} / 60</h3>
          <div className="sequence">
            {rows.map((row, i) => (
              <button
                key={i}
                aria-current={i === index ? 'step' : undefined}
                draggable
                onClick={() => inspect(i)}
                onDragStart={(e) => {
                  drag.current = { from: i }
                  e.dataTransfer.setData('text/plain', row.line)
                }}
                onDragEnd={() => {
                  drag.current = null
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  drop(i)
                }}
              >
                <IconGripVertical />
                {i + 1}
                <code>{row.line.split('//')[0]}</code>
              </button>
            ))}
            <div
              className="drop-end"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                drop(rows.length)
              }}
            >
              Drop at end
            </div>
          </div>
          <div className="gate-actions">
            <button
              className="outline"
              aria-label="Move gate up"
              disabled={!index}
              onClick={() => change(index - 1, 'move')}
            >
              <IconArrowUp />
            </button>
            <button
              className="outline"
              aria-label="Move gate down"
              disabled={index >= rows.length - 1}
              onClick={() => change(index + 1, 'move')}
            >
              <IconArrowDown />
            </button>
            <button
              className="outline"
              disabled={!rows.length}
              onClick={() => change(index, 'remove')}
            >
              <IconTrash />
              Remove
            </button>
          </div>
        </div>
      </div>
      <footer>
        <button onClick={close}>Cancel</button>
        <button
          className="run"
          disabled={edited === source}
          onClick={() => apply(edited, rows.length ? index + 1 : 0)}
        >
          Apply and run
        </button>
      </footer>
    </dialog>
  )
}
