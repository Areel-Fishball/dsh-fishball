/**
 * A coding agent's request on this computer is judged by the rules for a DSH's request. Those are the connector's, and core imports no
 * connector code, so core holds a copy (src/asks/assess.js, assess-constants.js). Requirement: the two judge alike; the first case
 * fails on any difference in the text, the second on one in what they answer.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { caseTest } from 'fishball-test-helpers/cases'
import * as copy from '../src/asks/assess.js'
import * as copied from '../src/asks/assess-constants.js'

/** A file of the installed connector (this repository's dependency). */
const from = (path) => new URL('src/' + path, import.meta.resolve('dsh-agent-connector/package.json'))
const after = (text) => { const at = text.indexOf('// COPY\n'); assert.ok(at >= 0, 'the mark COPY is gone'); return text.slice(at + '// COPY\n'.length).trim() }

caseTest('ASSESS-COPY-DT-01', 'the text', 'the rules in core are the connector\'s, word for word', () => {
  const own = after(fs.readFileSync(new URL('../src/asks/assess.js', import.meta.url), 'utf8'))
  const original = fs.readFileSync(from('domain/assess.js'), 'utf8')
  assert.ok(original.trim().endsWith(own), 'src/asks/assess.js differs from the connector\'s src/domain/assess.js')
  // Nothing of it but its head (its comment and imports) is left out.
  assert.doesNotMatch(original.trim().slice(0, -own.length), /^(?:const|let|function|export|class)\b/m)
})
caseTest('ASSESS-COPY-DT-02', 'the values', 'the names, labels and limits those rules use are the connector\'s', async () => {
  const original = { ...await import('dsh-agent-connector/mcp-schema'), ...await import(from('domain/constants.js')) }
  const same = (value, there, at) => {
    if (value === null || typeof value !== 'object') { assert.equal(value, there, at); return }
    for (const [name, inner] of Object.entries(value)) same(inner, there?.[name], at + '.' + name)
  }
  for (const [name, value] of Object.entries(copied)) same(value, original[name], name)
  const { assessCall } = await import(from('domain/assess.js'))
  for (const [toolName, value] of [['bash', { command: 'ls', description: 'x' }], ['bash', { command: 'rm -rf /tmp/x', description: 'x' }], ['bash', { command: 'npm test', description: 'x' }], ['bash', { command: 'deploy --token ghp_fbtestcanary0123456789abcdefghijkl', description: 'x' }], ['claude_Edit', { file_path: '/a' }]]) {
    for (const mode of ['workspace-write', 'danger-full-access']) {
      const call = { toolName, args: { status: 'complete', value }, mode, root: '/tmp' }
      assert.deepEqual(copy.assessCall(call), assessCall(call), toolName + JSON.stringify(value) + mode)
    }
  }
})
