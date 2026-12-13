OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
// At which gate do the probabilities reveal the phase flip?
h q[0];
cx q[0],q[1];
z q[0];
h q[0];
h q[1];
