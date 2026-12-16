"""Exercise FastAPI's complete ASGI stack without requiring a listening socket."""

from math import sqrt
from pathlib import Path

import httpx
import pytest

from qscope.main import app

pytestmark = pytest.mark.anyio
EXAMPLES = Path(__file__).resolve().parents[2] / "examples"
HEADER = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[1];\n'


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as session:
        yield session


def circuit(name):
    return (EXAMPLES / f"{name}.qasm").read_text(encoding="utf-8")


async def test_docs_contain_a_runnable_example(client):
    assert (await client.get("/api/health")).json() == {"status": "ok"}
    assert (await client.get("/docs")).status_code == 200
    schema = (await client.get("/openapi.json")).json()
    post = schema["paths"]["/api/trace"]["post"]
    assert {"200", "422"} <= post["responses"].keys()
    example = schema["components"]["schemas"]["TraceRequest"]["examples"][0]
    response = await client.post("/api/trace", json=example)
    assert response.status_code == 200
    assert response.json()["comparison"]["firstStateStep"] == 3


async def test_hidden_phase_flip_and_source_lines(client):
    payload = {"source": circuit("phase_error"), "reference": circuit("reference")}
    response = await client.post("/api/trace", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["comparisonIssue"] is None
    working = body["working"]
    assert working["numQubits"] == 2
    assert len(working["operations"]) == 5
    assert len(working["snapshots"]) == 6
    assert working["operations"][2] == {"name": "z", "params": [], "qubits": [0], "line": 7}
    assert body["reference"]["operations"][2]["name"] == "id"
    assert working["snapshots"][3]["amplitudes"][3] == pytest.approx([-1 / sqrt(2), 0])
    result = body["comparison"]
    assert len(result["steps"]) == 6
    assert result["firstStateStep"] == 3
    assert result["firstProbabilityStep"] == 5
    assert result["steps"][3] == pytest.approx({"fidelity": 0.0, "probabilityDistance": 0.0})
    assert result["steps"][5]["probabilityDistance"] == pytest.approx(1)


async def test_complex_amplitudes_and_no_reference(client):
    response = await client.post("/api/trace", json={"source": HEADER + "h q[0];\ns q[0];"})
    assert response.status_code == 200
    body = response.json()
    assert body["comparison"] is body["reference"] is body["comparisonIssue"] is None
    states = body["working"]["snapshots"]
    assert states[0]["amplitudes"] == [[1, 0], [0, 0]]
    assert states[2]["amplitudes"][1] == pytest.approx([0, 1 / sqrt(2)])


async def test_global_phase_is_a_completed_comparison(client):
    payload = {"source": HEADER + "rz(pi) q[0];", "reference": HEADER + "id q[0];"}
    response = await client.post("/api/trace", json=payload)
    body = response.json()
    assert body["comparisonIssue"] is None
    comparison = body["comparison"]
    assert comparison["firstStateStep"] is comparison["firstProbabilityStep"] is None
    assert comparison["steps"][1]["fidelity"] == pytest.approx(1)


@pytest.mark.parametrize("other", ["ghz", "reference"])
async def test_keep_unaligned_traces_for_inspection(client, other):
    payload = {"source": circuit("bell"), "reference": circuit(other)}
    response = await client.post("/api/trace", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["comparison"] is None
    assert body["comparisonIssue"]["code"] == "incompatible_traces"
    assert body["reference"]["snapshots"] and body["working"]["snapshots"]


@pytest.mark.parametrize(
    "data, field, code, line",
    [
        ({}, "source", "invalid_request", None),
        ({"source": 12}, "source", "invalid_request", None),
        ({"source": HEADER, "extra": "x"}, "extra", "invalid_request", None),
        ({"source": HEADER, "reference": ""}, "reference", "invalid_qasm", None),
        ({"source": HEADER + "reset q[0];"}, "source", "unsupported_gate", 4),
        ({"source": HEADER + "x q[0];\n" * 61}, "source", "too_many_gates", 64),
        ({"source": HEADER.replace("[1]", "[7]")}, "source", "invalid_qasm", 3),
        (
            {"source": HEADER, "reference": HEADER + "// comment\nmeasure q[0] -> c[0];"},
            "reference",
            "invalid_qasm",
            5,
        ),
        (
            {"source": HEADER, "reference": HEADER + "//" + "é" * 8200},
            "reference",
            "source_too_large",
            None,
        ),
    ],
)
async def test_input_problems_have_stable_locations(client, data, field, code, line):
    response = await client.post("/api/trace", json=data)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == code
    assert error["field"] == field
    assert error["line"] == line
    assert error["message"]


async def test_invalid_json(client):
    response = await client.post(
        "/api/trace", content=b'{"source":', headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_json"


async def test_maximum_trace_and_independent_followup(client):
    source = HEADER.replace("[1]", "[6]") + "h q[0];\n" * 60
    response = await client.post("/api/trace", json={"source": source, "reference": source})
    assert response.status_code == 200
    snapshots = response.json()["working"]["snapshots"]
    assert len(snapshots) == 61
    assert all(len(s["amplitudes"]) == 64 for s in snapshots)
    fresh = await client.post("/api/trace", json={"source": HEADER, "reference": None})
    assert fresh.json()["reference"] is None
    assert len(fresh.json()["working"]["snapshots"]) == 1


async def test_experiment_replay_and_contract(client):
    payload = {"source": circuit("bell"), "wire": 0, "shots": 4096, "seed": 7}
    first = await client.post("/api/experiment", json=payload)
    assert first.status_code == 200
    results = first.json()
    assert results == (await client.post("/api/experiment", json=payload)).json()
    assert len(results) == 3
    assert results[-1]["outcomeProbability"] == pytest.approx(0.5)
    assert sum(results[-1]["counts"]) == 4096
    assert max(results[-1]["postProbabilities"]) == pytest.approx(1)


@pytest.mark.parametrize(
    "field,bad",
    [
        ("shots", True),
        ("shots", 0),
        ("probability", 1.001),
        ("seed", 2**32),
        ("source", "bad program"),
        ("wire", 2),
        ("mode", "live"),
        ("unknown", "bad"),
    ],
)
async def test_experiment_errors(client, field, bad):
    response = await client.post(
        "/api/experiment", json={"source": circuit("bell"), field: bad}
    )
    assert response.status_code == 422
    assert response.json()["error"]["field"] == field
