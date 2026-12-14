const vscode = require('vscode')
const { traceSteps } = require('./trace.cjs')

function reveal(editor, line) {
  if (!line || line > editor.document.lineCount) return
  const range = editor.document.lineAt(line - 1).range
  editor.selection = new vscode.Selection(range.start, range.end)
  editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport)
}

exports.activate = function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('qscope.trace', async () => {
    const editor = vscode.window.activeTextEditor
    if (!editor || !editor.document.fileName.toLowerCase().endsWith('.qasm')) {
      return vscode.window.showInformationMessage('Open a .qasm file to trace its gates.')
    }
    const version = editor.document.version
    const current = () => editor === vscode.window.activeTextEditor && editor.document.version === version
    try {
      const items = await traceSteps(editor.document.getText())
      if (!current()) return
      const item = await vscode.window.showQuickPick(items, {
        title: 'QScope · Z-basis probabilities',
        placeHolder: 'Select a gate to jump to its source line',
        matchOnDetail: true,
      })
      if (item && current()) reveal(editor, item.line)
    } catch (error) {
      if (!current()) return
      reveal(editor, error.line)
      vscode.window.showErrorMessage(error.message)
    }
  }))
}
