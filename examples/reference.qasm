OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
// Keep the time slots aligned by doing nothing at step 3.
h q[0];
cx q[0],q[1];
id q[0];
h q[0];
h q[1];
