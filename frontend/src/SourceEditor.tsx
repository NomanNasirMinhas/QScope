import { useLayoutEffect, useRef } from 'react'
import { EditorState, RangeSet, StateEffect, StateField } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  GutterMarker,
  gutterLineClass,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import type { Gate } from './trace'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'

// Leave Ctrl/Cmd+Enter for the workspace Run shortcut. CodeMirror normally inserts a line.
const editorKeys = defaultKeymap.filter((binding) => binding.key !== 'Mod-Enter')

type Highlight = { line: number; error: boolean }
const mark = StateEffect.define<Highlight>()
const active = StateField.define<Highlight>({
  create: () => ({ line: 0, error: false }),
  update(current, tx) {
    for (const effect of tx.effects) if (effect.is(mark)) return effect.value
    return tx.docChanged ? { line: 0, error: false } : current
  },
})
const gutterMarker = new (class extends GutterMarker {
  elementClass = 'step-marker'
})()
const gutter = gutterLineClass.compute([active, 'doc'], (state) => {
  const { line } = state.field(active)
  return line && line <= state.doc.lines
    ? RangeSet.of(gutterMarker.range(state.doc.line(line).from))
    : RangeSet.empty
})

// Use the parser's line numbers. Header lines, comments and stale drafts have no targets.
const gateMarker = new (class extends GutterMarker {
  elementClass = 'gate-line'
})()
const stopMarker = new (class extends GutterMarker {
  elementClass = 'gate-line breakpoint-line'
})()
const setLines = StateEffect.define<RangeSet<GutterMarker>>()
const gateLines = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(current, tx) {
    for (const effect of tx.effects) if (effect.is(setLines)) return effect.value
    return tx.docChanged ? RangeSet.empty : current
  },
  provide: (field) => gutterLineClass.from(field),
})

// Only highlight tokens. The Python parser is authoritative for the QASM subset.
const colors = EditorView.decorations.compute(['doc', active], (state) => {
  const ranges = []
  const current = state.field(active)
  if (current.line && current.line <= state.doc.lines) {
    ranges.push(
      Decoration.line({ class: current.error ? 'bad-line' : 'step-line' }).range(
        state.doc.line(current.line).from,
      ),
    )
  }
  const tokens =
    /\/\/[^\n]*|"[^"\n]*"|\b(?:OPENQASM|include|qreg|id|h|x|y|z|s|t|rx|ry|rz|cx|cz|swap|pi)\b/g
  for (const m of state.doc.toString().matchAll(tokens)) {
    const type = m[0][0] === '/' ? 'comment' : m[0][0] === '"' ? 'string' : 'keyword'
    ranges.push(Decoration.mark({ class: 'token-' + type }).range(m.index, m.index + m[0].length))
  }
  return Decoration.set(ranges, true)
})

type Props = Highlight & {
  initial: string
  onEdit: (value: string) => void
  gates?: Gate[]
  stops: number[]
  onToggle: (step: number) => void
}
export function SourceEditor({ initial, onEdit, line, error, gates, stops, onToggle }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const external = useRef(initial)
  external.current = initial
  const edit = useRef(onEdit)
  edit.current = onEdit
  const toggleLine = useRef<(sourceLine: number) => void>(() => {})
  toggleLine.current = (sourceLine) => {
    const index = gates?.findIndex((gate) => gate.line === sourceLine)
    if (index !== undefined && index >= 0) onToggle(index + 1)
  }
  // The parent keys this component by file load, never by keystroke.
  useLayoutEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers({
            domEventHandlers: {
              click(editor, block) {
                toggleLine.current(editor.state.doc.lineAt(block.from).number)
                return true
              },
            },
          }),
          gateLines,
          EditorView.domEventHandlers({
            keydown(event, editor) {
              if (event.key !== 'F9' || event.ctrlKey || event.altKey || event.metaKey) return false
              if (!event.repeat)
                toggleLine.current(editor.state.doc.lineAt(editor.state.selection.main.head).number)
              return true
            },
          }),
          active,
          gutter,
          colors,
          history(),
          keymap.of([...editorKeys, ...historyKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'OpenQASM source', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const source = update.state.doc.toString()
              if (source !== external.current) edit.current(source)
            }
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
  }, [])
  // A palette edit is one undoable CodeMirror transaction. Ignore its echo above.
  useLayoutEffect(() => {
    const editor = view.current!
    if (editor.state.doc.toString() !== initial)
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: initial } })
  }, [initial])
  useLayoutEffect(() => {
    const editor = view.current!
    const ranges = (gates ?? []).map((gate, i) => {
      const marker = stops.includes(i + 1) ? stopMarker : gateMarker
      return marker.range(editor.state.doc.line(gate.line).from)
    })
    editor.dispatch({ effects: setLines.of(RangeSet.of(ranges)) })
  }, [gates, stops])
  useLayoutEffect(() => {
    const editor = view.current!
    editor.dispatch({ effects: mark.of({ line, error }) })
    if (line && line <= editor.state.doc.lines) {
      const block = editor.lineBlockAt(editor.state.doc.line(line).from)
      const pane = editor.scrollDOM
      if (block.top < pane.scrollTop || block.bottom + 16 > pane.scrollTop + pane.clientHeight)
        pane.scrollTop = Math.max(0, block.top - pane.clientHeight / 2)
    }
  }, [line, error])
  return <div className="editor" ref={host} />
}
