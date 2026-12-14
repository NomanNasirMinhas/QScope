"""Analytic channel checks and a real local V2 primitive, with no cloud account."""

from pathlib import Path

import pytest
from qiskit.primitives import StatevectorSampler
from qiskit.providers.fake_provider import GenericBackendV2

from qscope import experiment, job_counts, measured_circuit, submit_sampler, trace_qasm

EXAMPLES = Path(__file__).resolve().parents[2] / "examples"
HEADER = 'OPENQASM 2.0;\ninclude "qelib1.inc";\nqreg q[2];\n'
BELL = trace_qasm((EXAMPLES / "bell.qasm").read_text(encoding="utf-8"))


@pytest.mark.parametrize("mode", ["ensemble", "trajectory"])
def test_no_noise_matches_every_ideal_snapshot(mode):
    source = (EXAMPLES / "qubit_tour.qasm").read_text(encoding="utf-8")
    trace = trace_qasm(source + "\ny q[0];\nswap q[1],q[0];\nry(pi/2) q[0];\ncz q[1],q[0];")
    for record, snapshot in zip(experiment(trace, mode=mode), trace.snapshots, strict=True):
        assert record.probabilities == pytest.approx(snapshot.probabilities)
        assert sum(record.counts) == 1024
        assert record.purity == pytest.approx(1)
        assert sum(record.post_probabilities) == pytest.approx(1)
        assert not record.errors


def test_bell_measurement_is_correlated_and_only_changes_the_local_probe():
    records = experiment(BELL, wire=0)
    assert records[-1].probabilities == pytest.approx((0.5, 0, 0, 0.5))
    last = records[-1]
    assert last.outcome_probability == pytest.approx(0.5)
    assert last.post_probabilities[3 * int(last.outcome)] == pytest.approx(1)
    assert last.post_purity == pytest.approx(1)
    assert experiment(BELL, wire=1)[1].outcome == "0"


def test_single_wire_projection_retains_unmeasured_superposition():
    pair = trace_qasm(HEADER + "h q[0];\nh q[1];")
    probe = experiment(pair, wire=0)[-1]
    assert probe.post_purity == pytest.approx(1)
    assert sorted(probe.post_probabilities) == pytest.approx([0, 0, 0.5, 0.5])


def test_pauli_channel_and_noisy_projection():
    probe = experiment(
        trace_qasm(HEADER + "id q[0];"), channel="pauli", probability=0.75, wire=1
    )[-1]
    assert probe.probabilities == pytest.approx((0.5, 0.5, 0, 0))
    assert probe.purity == pytest.approx(0.5)
    assert probe.post_purity == pytest.approx(0.5)
    assert probe.outcome == "0"


def test_hidden_phase_errors_become_visible_after_interference():
    trial = trace_qasm(HEADER + "h q[0];\nh q[0];")
    steps = experiment(trial, channel="phase", probability=0.25)
    assert steps[1].probabilities == pytest.approx((0.5, 0.5, 0, 0))
    assert steps[1].purity == pytest.approx(0.625)
    assert steps[2].probabilities == pytest.approx((0.75, 0.25, 0, 0))


def test_independent_error_on_both_cx_operands():
    result = experiment(BELL, probability=0.1)[-1]
    assert result.probabilities == pytest.approx((0.41, 0.09, 0.09, 0.41))
    path = experiment(BELL, mode="trajectory", probability=1)
    assert path[1].errors == ("X q0",)
    assert path[2].errors == ("X q0", "X q1")


def test_replay_and_independent_random_streams():
    options = dict(mode="trajectory", channel="pauli", probability=0.8, seed=173)
    one = experiment(BELL, **options)
    assert one == experiment(BELL, **options)
    changed = experiment(BELL, shots=17, wire=1, **options)
    assert [p.errors for p in one] == [p.errors for p in changed]
    assert [p.probabilities for p in one] == [p.probabilities for p in changed]
    assert all(sum(p.counts) == 17 for p in changed)


@pytest.mark.parametrize(
    "bad",
    [
        {"seed": -1},
        {"shots": False},
        {"shots": 100001},
        {"wire": 2},
        {"channel": "unknown"},
        {"mode": "unknown"},
        {"probability": float("nan")},
    ],
)
def test_invalid_options(bad):
    with pytest.raises(ValueError):
        experiment(BELL, **bad)


def test_v2_sampler_job_and_transpilation():
    device = GenericBackendV2(num_qubits=3, seed=9)
    sampler = StatevectorSampler(seed=42)
    job = submit_sampler(BELL, sampler, backend=device, shots=128)
    counts = job_counts(job)
    assert set(counts) == {"00", "11"}
    assert sum(counts.values()) == 128
    assert job_counts(submit_sampler(BELL, sampler, step=0, shots=4)) == {"00": 4}
    with pytest.raises(ValueError):
        measured_circuit(BELL, step=3)
    with pytest.raises(ValueError):
        submit_sampler(BELL, sampler, shots=0)
