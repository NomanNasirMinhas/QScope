# QScope · Following a trace request through FastAPI

For seeded sampling and noisy evolution, see the [experiment endpoint](experiments.md#http-and-replay). This walkthrough covers the ideal trace API.

The goal of this milestone is to let a browser run the same simulations as the terminal debugger. The browser sends OpenQASM text once per edit and receives an entire trace. A cursor in the browser can then step forward or backward without contacting the server.

## 1 · Send your first request

In PowerShell, go to the checkout and check whether the server is running.

~~~powershell
Invoke-RestMethod 'http://127.0.0.1:8000/api/health'
~~~

If the server is stopped, run the following command in the project directory. It occupies the terminal until you press Ctrl+C. Open another PowerShell window for the examples below.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn qscope.main:app --host 127.0.0.1 --port 8000
~~~

Uvicorn imports the Python module `qscope.main` and serves the object named `app`. The virtual environment has an editable installation of the backend, so Python can import it from the repository root. For development, append `--reload --reload-dir backend/qscope` to restart when Python files change.

Open [Swagger UI](http://127.0.0.1:8000/docs), expand **POST /api/trace**, and select **Execute**. The sample request includes a reference and a working copy. Swagger UI loads its scripts from a CDN. The following PowerShell version works without the browser or CDN.

~~~powershell
$uri = 'http://127.0.0.1:8000/api/trace'
$pair = @{
    source    = Get-Content -Raw examples/phase_error.qasm
    reference = Get-Content -Raw examples/reference.qasm
}
$result = Invoke-RestMethod -Method Post -Uri $uri -ContentType 'application/json' -Body ($pair | ConvertTo-Json)
$result.comparison | Select-Object firstStateStep, firstProbabilityStep
$result.working.operations[2]
$result.working.snapshots[3].amplitudes[3]
~~~

Expect **3 and 5**, then the Z gate on qubit 0 at source line 7, then the real and imaginary parts of the amplitude of |11⟩, approximately −0.707107 and 0. The interactive docs use a shorter source without comments. The step numbers match even when source line numbers differ.

## 2 · Follow the request through the code

| Open this file under `backend/qscope/` | Look for | What happens |
|---|---|---|
| `main.py` | `app.include_router(router)` | FastAPI registers the two endpoints. Its validation handler gives bad JSON and invalid request fields a consistent error format. |
| `api/models.py` | `TraceRequest` | Pydantic checks the shape of the submitted JSON. A required string holds the working source, and the reference defaults to null. Extra fields are rejected. |
| `api/routes.py` | `trace()` | The handler calls the engine once for each supplied source. A normal synchronous function lets FastAPI execute this CPU work in its thread pool. |
| `engine/parser.py` | `trace_qasm()` | The parser checks size, grammar and supported gates before simulation. A structured error carries the original line number. |
| `engine/simulator.py` | `trace_circuit()` | Starting from the all-zero input, the engine saves each successive state. |
| `engine/comparator.py` | `compare_traces()` | Equal-width, equal-length traces produce a fidelity and probability distance at each step. |
| `api/models.py` | `TraceData.from_trace()` | The adapter represents complex amplitudes as numeric pairs. Pydantic translates Python field names such as `num_qubits` to JSON names such as `numQubits`. |

The engine can still run directly from Python and the CLI. It has no FastAPI imports. The endpoint calls the existing quantum math so both interfaces agree.

## 3 · Read a response without guessing at indices

Try a single circuit by omitting the reference.

~~~powershell
$one = @{source = Get-Content -Raw examples/bell.qasm} | ConvertTo-Json
$bell = Invoke-RestMethod -Method Post -Uri $uri -ContentType 'application/json' -Body $one
$bell.working | ConvertTo-Json -Depth 8
~~~

| Field | Meaning |
|---|---|
| `working.numQubits` | Register width. The Bell example has two qubits. |
| `working.operations[k-1]` | Gate applied at step k, for k greater than zero. Includes name, ordered wire indices, numerical parameters and one-based source line. |
| `working.snapshots[k].amplitudes[i]` | Complex amplitude of basis index i at step k, encoded as [real, imaginary]. Snapshot zero precedes all gates. |
| `reference` | The pinned circuit trace in the same format, or null when omitted. |
| `comparison.steps[k]` | Fidelity and total variation distance at the same step k. |
| `comparison.firstStateStep` | First k where 1 − fidelity exceeds 10⁻⁹. Null when the threshold is never crossed. |
| `comparison.firstProbabilityStep` | First k where the probability distance exceeds 10⁻⁹. May differ from the first state change. |
| `comparisonIssue` | An explanation when both sources are valid but have different widths or gate counts. |

For two qubits, index 3 means binary 11. For any width, q0 is the least significant bit. At step 3 in the phase example, |11⟩ has amplitude −1/√2 in the working copy and +1/√2 in the reference. Both have probability 1/2. The final two Hadamards turn the phase difference into different outcomes.

For the future TypeScript client, the probability of a single outcome is a one-line calculation.

~~~typescript
const [re, im] = result.working.snapshots[step].amplitudes[basisIndex];
const probability = re * re + im * im;
~~~

Use the server's comparison markers for navigation. Round values only when displaying them. A simulated probability of 0.9999999999999996 can display as 100%. A match for one input cannot establish equivalence for all possible inputs.

## 4 · Distinguish four successful outcomes

| Request | HTTP | How the client should respond |
|---|---|---|
| Working source only | 200 | Show the working trace. Reference, comparison and comparison issue are null. |
| Aligned pair with differences | 200 | Enable jumps for the non-null markers. |
| Aligned pair with no differences | 200 | A comparison object exists. Both markers are null. |
| Valid pair of different widths or lengths | 200 | Both traces remain available. Comparison is null. Show the comparison issue and let the user inspect either circuit independently. |

If a user removes a gate while editing, the two timelines may no longer align. A placeholder identity gate can deliberately reserve a step. QScope never silently inserts gates.

## 5 · Diagnose a bad edit

Use the file-based reference from section 1. This example changes only the in-memory copy of the circuit.

~~~powershell
$broken = @{
    source    = $pair.source
    reference = $pair.reference.Replace('id q[0];', 'h q[8];')
}
try {
    Invoke-RestMethod -Method Post -Uri $uri -ContentType 'application/json' -Body ($broken | ConvertTo-Json)
} catch {
    $_.ErrorDetails.Message
}
~~~

HTTP 422 reports the original source line and the affected editor.

~~~json
{
  "error": {
    "code": "invalid_qasm",
    "field": "reference",
    "message": "Qubit index outside 0..1.",
    "line": 7
  }
}
~~~

Use `error.code` for program logic and `error.message` for display. The line can be null for request-level errors. Invalid JSON syntax uses `invalid_json`. Missing or incorrectly typed fields use `invalid_request`. The circuit parser can also return `unsupported_gate`, `source_too_large` and `too_many_gates`. An alignment issue is separate and uses `incompatible_traces`.

## 6 · Verify and integrate

~~~powershell
.\.venv\Scripts\python.exe -m pytest -q backend/tests/test_api.py
.\.venv\Scripts\python.exe -m pytest -q backend
~~~

The API tests send requests through the ASGI application in memory with HTTPX. This exercises routing, validation, simulation and serialization without requiring a running server. A separate check against localhost verifies the real Uvicorn process. The [OpenAPI document](http://127.0.0.1:8000/openapi.json) describes the request and response types.

The development server binds to 127.0.0.1. It stores no sessions and has no authentication. Each source is limited to 16 KiB in UTF-8, six qubits and 60 gates. That source limit is checked after parsing the JSON envelope. It is not an HTTP upload limit. Keep this local service off the public internet. For a future React development server, proxy relative `/api` requests through Vite. Keep a request counter or cancel old requests to prevent a slow run from replacing a newer edit.
