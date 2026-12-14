# QScope 0.1 · Engineering and verification notes

Watch the [76-second captioned walkthrough](qscope-walkthrough.mp4). It follows the [working circuit](../examples/phase_error.qasm) and [reference](../examples/reference.qasm) from their shared Bell pair through a sign flip, interference, repair and a separate noisy experiment.

## Why two comparisons?

Raw amplitudes can differ by an arbitrary common phase. Fidelity ignores that phase, but a relative sign can change it completely. Computational-basis probabilities miss the sign. For the two Bell states immediately after step 3, fidelity is zero while total variation distance is zero. At step 5 the distributions have disjoint support and distance reaches one. Checking both metrics also catches small rotations whose probability error crosses tolerance before infidelity does. See the [derivation](sessions.md) and [noise model](experiments.md).

## Reproduce the release checks

Follow [installation](../README.md#fresh-installation) and the [frontend checks](../frontend/README.md#checks). The [CI workflow](../.github/workflows/engine.yml) builds on a fresh Ubuntu checkout, tests the preview proxy against FastAPI, and uses the same example sources as the debugger.

| Area | Local checks |
|---|---|
| Python | 94 tests covering the engine, comparator, CLI, API, sampler adapter and every code cell in the notebook |
| TypeScript | 60 unit tests including settings, limits, serialization, gate edits and quantum math |
| Full stack | 23 live client tests through Vite and FastAPI |
| VS Code | Four client unit tests and one live client test for source lines, syntax errors and Bell probabilities |
| Static build | Four tests for asset routing and production package contents |
| Independent math | 420 reduced states from 120 seeded statevectors checked against Qiskit. Maximum absolute error below 10⁻¹⁴. |

The browser checks covered the measurement table, 128-shot trajectory resampling, source editing, reordering and undo, the reference repair, and responsive layouts at 390, 845 and 1280 CSS pixels. The packaged extension was checked at the client and archive level. The checks did not install it into anyone’s editor or submit physical hardware jobs.

### Performance

Run `python benchmarks/compare.py` and `python benchmarks/experiments.py` with the project environment active. These samples used Windows 11, Intel Core i7-12700H, Python 3.15.2, NumPy 2.5.5 and Qiskit 2.6.3. Each fixture uses six qubits and 60 gates. The noisy experiment uses 100,000 shots per step and 10% random Pauli errors per operand.

| Computation | Warm calls | Median | 95th percentile |
|---|---:|---:|---:|
| Parse, trace and compare two ideal circuits | 100 | 5.69 ms | 8.74 ms |
| Parse, trace and compute the noisy ensemble for one circuit | 100 | 56.02 ms | 61.18 ms |

The first noisy call after Python imports took 56.94 ms. These measurements cover in-process computation only. Process startup, HTTP, browser painting and the roadmap’s separate step-latency target need their own measurements. Timing depends on the machine and workload.

## Five-person usability pilot

**Status · Pending participants.** No human completion rate has been measured. The test below keeps the original roadmap criterion separate from automated correctness.

1. Use a fresh local debugger tab for each person. Select the phase-flip circuit and press Home outside the editor. Keep the guide closed and avoid showing the video in advance.
2. Ask each participant familiar with basic gates to find the first incorrect instruction, explain why a probability check misses it, and repair it. Start a three-minute timer. Give no hints.
3. Record the first selected line, explanation in their own words, verification method and elapsed time. Use anonymous participant numbers. Stop at three minutes.
4. Count a success only when they identify line 7, explain that the sign disappears upon squaring magnitude, and show a successful aligned rerun with both differences cleared. The target is four of five within three minutes.

| Participant | Correct line | Explanation | Verified repair | Seconds | Observed friction |
|---|---|---|---|---:|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |
