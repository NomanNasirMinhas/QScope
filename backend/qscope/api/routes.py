"""Translate validated HTTP inputs into engine calls."""

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..engine.comparator import AlignmentError, compare_traces
from ..engine.experiment import experiment
from ..engine.parser import QasmInputError, trace_qasm
from .models import (
    ComparisonData,
    ErrorResponse,
    ExperimentRequest,
    ProbeData,
    Problem,
    TraceData,
    TraceRequest,
    TraceResponse,
)

router = APIRouter(prefix="/api")


def invalid_input(problem: Problem) -> JSONResponse:
    payload = ErrorResponse(error=problem)
    return JSONResponse(status_code=422, content=payload.model_dump(mode="json", by_alias=True))


@router.get("/health", tags=["Service"])
def health() -> dict[str, str]:
    """Check that the API is running without starting a simulation."""
    return {"status": "ok"}


@router.post(
    "/trace",
    tags=["Simulation"],
    response_model=TraceResponse,
    responses={422: {"model": ErrorResponse, "description": "Invalid request or circuit"}},
)
def trace(body: TraceRequest) -> TraceResponse | JSONResponse:
    """Trace up to 60 gates on 1–6 qubits, optionally comparing aligned circuits.

    The example first changes the state at step 3 and the probabilities at step 5.
    A valid pair with different widths or lengths returns both traces and a comparisonIssue.
    """
    field = "source"
    try:
        working = trace_qasm(body.source)
        field = "reference"
        reference = trace_qasm(body.reference) if body.reference is not None else None
    except QasmInputError as exc:
        return invalid_input(
            Problem(code=exc.code, field=field, message=exc.message, line=exc.line)
        )

    result = TraceResponse(working=TraceData.from_trace(working))
    if reference is None:
        return result

    result.reference = TraceData.from_trace(reference)
    try:
        comparison = compare_traces(reference, working)
    except AlignmentError as exc:
        result.comparison_issue = Problem(
            code="incompatible_traces", field="reference", message=str(exc)
        )
    else:
        result.comparison = ComparisonData.model_validate(comparison)
    return result


@router.post(
    "/experiment",
    tags=["Simulation"],
    response_model=list[ProbeData],
    responses={422: {"model": ErrorResponse, "description": "Invalid experiment"}},
)
def probe(body: ExperimentRequest):
    """Estimate full-register counts and project the register or one wire at every prefix.

    Noise acts independently on each gate operand. A trajectory samples one
    error path and repeats measurement on that path. Each collapse is local to a step.
    """
    try:
        working = trace_qasm(body.source)
    except QasmInputError as exc:
        return invalid_input(
            Problem(code=exc.code, field="source", message=exc.message, line=exc.line)
        )
    if body.wire is not None and body.wire >= working.num_qubits:
        return invalid_input(
            Problem(code="invalid_wire", field="wire", message="Wire outside the register.")
        )
    return experiment(working, **body.model_dump(exclude={"source"}))
