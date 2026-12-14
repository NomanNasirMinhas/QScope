# QScope Circuit Inspector

Inspect a small OpenQASM 2 program from VS Code. The extension needs a running [QScope FastAPI server](https://github.com/NomanNasirMinhas/QScope#open-the-react-debugger) on the same machine as the VS Code extension host.

1. In the Extensions view choose **Install from VSIX** and select the QScope package.
2. Open a `.qasm` file and run **QScope: Inspect OpenQASM Circuit** from the command palette, or click the step icon in the editor title.
3. Inspect the most probable outcomes at each gate. Choose a gate to select the corresponding source line. A parser error selects the offending line when available.

The command sends the active buffer, including unsaved changes, to `http://127.0.0.1:8000/api/trace` only when invoked. Redirects are disabled. The list shows at most four populated basis states per step. Use the browser debugger for relative phases and measurement experiments.

For development, run `npm test` in this folder. Build a local VSIX with `npx @vscode/vsce package --no-dependencies --allow-missing-repository --skip-license`.
