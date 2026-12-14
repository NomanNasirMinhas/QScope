const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { traceSteps } = require('./trace.cjs')

test('the VS Code client can locate a real Bell circuit and QASM errors through FastAPI', async () => {
  const source = readFileSync(join(__dirname, '../../examples/bell.qasm'), 'utf8')
  const rows = await traceSteps(source)
  assert.equal(rows[2].line, 5)
  assert.match(rows[2].detail, /00⟩ 50\.00%/)
  assert.match(rows[2].detail, /11⟩ 50\.00%/)
  await assert.rejects(traceSteps(source.replace('q[1]', 'q[8]')), {line: 5})
})
