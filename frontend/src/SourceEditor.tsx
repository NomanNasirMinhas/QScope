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
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'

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

type Props = Highlight & { initial: string; onEdit: (value: string) => void }
export function SourceEditor({ initial, onEdit, line, error }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const edit = useRef(onEdit)
  edit.current = onEdit
  // The parent keys this component by file load, never by keystroke.
  useLayoutEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers(),
          active,
          gutter,
          colors,
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'OpenQASM source', spellcheck: 'false' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) edit.current(update.state.doc.toString())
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
