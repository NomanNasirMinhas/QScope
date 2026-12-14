const { test } = require('node:test')
const assert = require('node:assert/strict')
const {traceSteps} = require('./trace.cjs')

test('the command sends only source to loopback and maps basis labels to source lines',async()=>{
  const rows = await traceSteps('sample',async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:8000/api/trace')
    assert.deepEqual(JSON.parse(options.body),{source:'sample'})
    assert.equal(options.redirect,'error')
    return Response.json({working:{numQubits:2, operations:[{name:'x',qubits:[0],line:7}],
      snapshots:[{amplitudes:[[1,0],[0,0],[0,0],[0,0]]},{amplitudes:[[0,0],[0,1],[0,0],[0,0]]}]}})
  })
  assert.equal(rows[1].line,7)
  assert.equal(rows[1].detail,'|01⟩ 100.00%')
})
test('a syntax error points to the original line',async()=>{
  await assert.rejects(traceSteps('invalid',async()=>Response.json({error:{message:'Bad gate',line:3}},{status:422})),{message:'Bad gate',line:3})
})
test('an unavailable API reports a local setup error',async()=>{
  await assert.rejects(traceSteps('sample',async()=>{throw new Error('offline')}),/8000/)
})
test('the inspector rejects oversized source before making a request',async()=>{
  await assert.rejects(traceSteps('π'.repeat(9000)),/16 KiB/)
})
