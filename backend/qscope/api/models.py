"""The public JSON contract. Engine classes never depend on FastAPI or Pydantic."""

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from ..engine.experiment import Channel, Mode
from ..engine.simulator import Gate, Trace

# Give the interactive docs a runnable example without reading files at startup.
_PHASE_FLIP = """OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
h q[0];
cx q[0],q[1];
z q[0];
h q[0];
h q[1];"""


class TraceRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=True,
        json_schema_extra={
            "examples": [
                {"source": _PHASE_FLIP, "reference": _PHASE_FLIP.replace("z q", "id q")}
            ]
        },
    )
    source: str = Field(description="Working OpenQASM 2 source, at most 16 KiB in UTF-8.")
    reference: str | None = Field(default=None, description="Optional pinned source.")


class Output(BaseModel):
    # Python uses snake_case. Only the JSON representation uses camelCase.
    model_config = ConfigDict(
        alias_generator=to_camel, validate_by_name=True, from_attributes=True
    )


class SnapshotData(Output):
    amplitudes: list[tuple[float, float]] = Field(
        description="Pairs [real, imaginary] in basis order, with q0 on the right."
    )


class TraceData(Output):
    num_qubits: int
    operations: list[Gate] = Field(description="Ordered gates with one-based source lines.")
    snapshots: list[SnapshotData] = Field(
        description="Step zero is the input. Snapshot k follows operations[k-1] for k > 0."
    )

    @classmethod
    def from_trace(cls, trace: Trace) -> "TraceData":
        return cls(
            num_qubits=trace.num_qubits,
            operations=[s.gate for s in trace.snapshots if s.gate is not None],
            snapshots=[
                SnapshotData(amplitudes=[(a.real, a.imag) for a in s.amplitudes])
                for s in trace.snapshots
            ],
        )


class StepData(Output):
    fidelity: float
    probability_distance: float = Field(
        validation_alias="distance", description="Total variation distance in the Z basis."
    )


class ComparisonData(Output):
    steps: list[StepData]
    first_state_step: int | None
    first_probability_step: int | None


class Problem(Output):
    code: str
    field: str
    message: str
    line: int | None = Field(default=None, description="One-based circuit line, when known.")


class ErrorResponse(Output):
    error: Problem


class TraceResponse(Output):
    working: TraceData
    reference: TraceData | None = None
    comparison: ComparisonData | None = None
    comparison_issue: Problem | None = Field(
        default=None, description="Present only when the two valid circuits cannot be aligned."
    )


class ExperimentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    source: str
    mode: Mode = "ensemble"
    channel: Channel = "bit"
    probability: float = Field(default=0, ge=0, le=1)
    shots: int = Field(default=1024, ge=1, le=100_000)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    wire: int | None = Field(default=None, ge=0, le=5)


class ProbeData(Output):
    probabilities: list[float]
    counts: list[int]
    purity: float
    outcome: str
    outcome_probability: float
    post_probabilities: list[float]
    post_purity: float
    errors: list[str]
