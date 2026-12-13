"""Translate validated HTTP inputs into engine calls."""

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..engine.comparator import AlignmentError, compare_traces
from ..engine.parser import QasmInputError, trace_qasm
from .models import (
    ComparisonData,
    ErrorResponse,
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
