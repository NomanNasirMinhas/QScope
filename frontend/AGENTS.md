# Prototype Instructions

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.

## QScope workspace

Keep the approved white, cobalt and orange palette. Group OpenQASM and trace history on the left and the circuit, comparison and basis states on the right. Use a single step for every panel and keep edits separate from the last good run. The default view highlights the first state change in the phase-flip example, with a trusted reference pinned.

The running workspace needs the FastAPI backend. Use Vite's local /api proxy during development and run `npm run test:live` with both servers up to check the connection. Static packaging alone cannot run a simulation.
