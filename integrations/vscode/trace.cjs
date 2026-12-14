async function traceSteps(source, request = fetch) {
  if (Buffer.byteLength(source, 'utf8') > 16384) throw new Error('QScope accepts up to 16 KiB of OpenQASM.')
  let response
  try {
    response = await request('http://127.0.0.1:8000/api/trace', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    })
  } catch {
    throw new Error('Cannot reach QScope. Start the local FastAPI service on port 8000.')
  }
  if (response.status === 422) {
    const { error } = await response.json()
    throw Object.assign(new Error(error.message), { line: error.line })
  }
  if (!response.ok) throw new Error('QScope returned HTTP ' + response.status)
  const { working } = await response.json()
  return working.snapshots.map(({ amplitudes }, step) => {
    const gate = working.operations[step - 1]
    const populated = amplitudes.map(([r,i],k) => ({ k, p: r*r + i*i }))
      .filter(x => x.p > 1e-12).sort((a,b) => b.p - a.p)
    const choices = populated.slice(0,4).map(({ k,p }) =>
      '|' + k.toString(2).padStart(working.numQubits,'0') + '⟩ ' + (p*100).toFixed(2) + '%')
    if (populated.length > 4) choices.push('+' + (populated.length - 4) + ' more')
    return {
      label: gate ? step + '   ' + gate.name.toUpperCase() + '   ' + gate.qubits.map(q=>'q'+q).join(' → ') : '0   Initial state',
      line: gate?.line,
      description: gate ? 'Line ' + gate.line : '',
      detail: choices.join('     '),
    }
  })
}
module.exports = { traceSteps }
