OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
// Watch q0 at step 3.
ry(pi/3) q[0];
rz(-pi/4) q[0];
cx q[0],q[1];
cx q[0],q[1];
