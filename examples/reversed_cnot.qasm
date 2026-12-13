OPENQASM 2.0;
include "qelib1.inc";
qreg q[2];
// Why does this CX leave the state unchanged?
h q[0];
cx q[1],q[0];
