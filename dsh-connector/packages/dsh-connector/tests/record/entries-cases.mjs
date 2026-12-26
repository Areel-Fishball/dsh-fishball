/**
 * RECORD-ENTRIES: a DSH log as record entries (requirements 1 to 5; mcp-schema README "Session
 * record"). Techniques: equivalence partitions (writers, kinds, unknown events), decision tables
 * (result × exit marker, path × folder) and state transitions (running → done | failed | stopped).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'dsh-connector-test-helpers/cases'
import { RECORD } from '../../mcp-schema/index.js'
import { FOLDER, Log, SOURCE, recordModules, text, thought } from './fixtures.mjs'

const ID = 'RECORD-ENTRIES'
const WRITER = new Map([[SOURCE.principal, 'fishball'], [SOURCE.agent, 'agent'], [SOURCE.user, 'user'], [SOURCE.context, 'context']])
const writerOf = (source) => WRITER.get(source) ?? 'context'

export function registerEntriesCases(sdk) {
  const entry = (row, title, fn) => caseTest(sdk, ID, row, title, async () => {
    const { entriesOf } = await recordModules(sdk)
    await fn((log, folder = FOLDER) => entriesOf(log.events, writerOf, folder))
  })

  for (const [writer, role] of [['principal', 'principal'], ['user', 'user'], ['agent', 'agent'], ['context', 'context']]) {
    entry(`EP writer ${writer}`, `a user message is ${role}`, (of) => {
      const log = new Log()
      const event = log.user('hello', SOURCE[writer])
      const [only, ...rest] = of(log)
      assert.deepEqual(rest, [])
      assert.deepEqual([only.type, only.role, only.text, only.seq, only.at], ['message', role, 'hello', event.seq, event.time])
    })
  }
  entry('EP reminder', 'the system-reminder markup around context is dropped, the text kept', (of) => {
    const log = new Log()
    log.user('<system-reminder>\nFolder is clean.\n</system-reminder>', SOURCE.context)
    assert.equal(of(log)[0].text.trim(), 'Folder is clean.')
  })
  entry('EP reminder ×2', 'two wrapped blocks of one context message both lose their markup', (of) => {
    const log = new Log()
    log.user([text('<system-reminder>\nFirst.\n</system-reminder>'), text('<system-reminder>\nSecond.\n</system-reminder>')], SOURCE.context)
    const shown = of(log)[0].text
    assert.ok(shown.includes('First.') && shown.includes('Second.'))
    assert.ok(!shown.includes('system-reminder'), shown)
  })
  entry('EP images', 'images are counted and never sent', (of) => {
    const log = new Log()
    const image = { type: 'image', data: 'IMAGEBYTES', mimeType: 'image/png' }
    log.user([text('see'), image, image])
    log.user([image])
    const entries = of(log)
    assert.deepEqual(entries.map((e) => e.images), [2, 1])
    assert.ok(!JSON.stringify(entries).includes('IMAGEBYTES'))
  })
  entry('EP assistant', 'one entry per thought and text, in order; blank ones and tool blocks give none', (of) => {
    const log = new Log()
    log.says(thought('t1'), text('a1'), thought('  \n'), text(''), { type: 'tool-call', id: 'x', name: 'bash', arguments: '{}' }, thought('t2'), text('a2'))
    const entries = of(log)
    assert.deepEqual(entries.map((e) => [e.type, e.role, e.text]), [['reasoning', undefined, 't1'], ['message', 'assistant', 'a1'], ['reasoning', undefined, 't2'], ['message', 'assistant', 'a2']])
    assert.equal(new Set(entries.map((e) => e.id)).size, 4)
    assert.ok(entries.every((e, i) => i === 0 || e.pos > entries[i - 1].pos))
  })

  entry('ST call', 'running, then done as the same entry in the same place with the result\'s seq', (of) => {
    const log = new Log()
    log.turn()
    const call = log.call('bash', { command: 'npm test' })
    const [, before] = of(log)
    assert.deepEqual([before.id, before.type, before.kind, before.name, before.title, before.status, before.seq], [String(call.seq), 'tool', 'command', 'bash', 'npm test', 'running', call.seq])
    const result = log.result(call, 'ok\n')
    const entries = of(log)
    assert.equal(entries.length, 2)
    assert.deepEqual([entries[1].id, entries[1].pos, entries[1].seq, entries[1].status, entries[1].turn], [before.id, before.pos, result.seq, 'done', 1])
    assert.equal(entries[1].output.trim(), 'ok')
  })
  for (const reason of [{ kind: 'aborted', reason: { kind: 'user' } }, { kind: 'completed' }]) {
    entry(`ST call → turn ${reason.kind}`, 'a call whose turn ends without its result is stopped', (of) => {
      const log = new Log()
      log.turn()
      const call = log.call('bash', { command: 'sleep 99' })
      const end = log.end(reason)
      const stopped = of(log).find((e) => e.id === String(call.seq))
      assert.equal(stopped.status, 'stopped')
      assert.equal(stopped.seq, end.seq, 'the change must reach an `after` read')
    })
  }
  // Decision table: tool × result error × exit marker.
  for (const [tool, isError, output, want] of [
    ['bash', false, 'all good', { status: 'done', output: 'all good', exitCode: 0, signal: undefined }],
    ['bash', false, 'bad\n[exit code: 1]', { status: 'failed', output: 'bad', exitCode: 1, signal: undefined }],
    ['pwsh', false, 'bad\n[exit code: 127]', { status: 'failed', output: 'bad', exitCode: 127, signal: undefined }],
    ['bash', false, 'half\n[killed by signal: SIGTERM]', { status: 'failed', output: 'half', signal: 'SIGTERM' }],
    ['bash', false, 'says [exit code: 3] in the middle\nend', { status: 'done', output: 'says [exit code: 3] in the middle\nend', exitCode: 0 }],
    ['bash', true, 'Error: denied', { status: 'failed', output: 'Error: denied' }],
    ['read', true, 'Error: no such file', { status: 'failed', output: 'Error: no such file', exitCode: undefined }],
    ['grep', false, 'x\n[exit code: 1]', { status: 'done', output: 'x\n[exit code: 1]', exitCode: undefined }],
  ]) {
    entry(`DT ${tool} error=${isError} ${JSON.stringify(output.slice(-24))}`, `→ ${want.status}`, (of) => {
      const log = new Log()
      log.ran(tool, { command: 'c', file_path: 'f', pattern: 'p' }, output, { isError })
      const [got] = of(log)
      assert.deepEqual(Object.fromEntries(Object.keys(want).map((key) => [key, got[key]])), want)
    })
  }

  // Decision table: how DSH's terminal tool says its program stands (dsh-tool-terminal presentationMeta).
  for (const [what, meta, want] of [
    ['exited 3', { sessionStatus: { kind: 'exited', exitCode: 3, signal: null } }, { status: 'failed', exitCode: 3, signal: undefined }],
    ['exited 0', { sessionStatus: { kind: 'exited', exitCode: 0, signal: null } }, { status: 'done', exitCode: 0, signal: undefined }],
    ['killed', { sessionStatus: { kind: 'exited', exitCode: null, signal: 'SIGKILL' } }, { status: 'failed', exitCode: undefined, signal: 'SIGKILL' }],
    ['still runs', { sessionStatus: { kind: 'running' } }, { status: 'done', exitCode: undefined, signal: undefined }],
    ['in the background', undefined, { status: 'done', exitCode: undefined, signal: undefined }],
  ]) {
    entry(`DT terminal ${what}`, `→ ${want.status}, titled by what was typed`, (of) => {
      const log = new Log()
      log.ran('terminal_send', { sessionId: 't-1', text: 'npm test' }, 'shown', { meta })
      const [got] = of(log)
      assert.deepEqual([got.kind, got.title, got.output], ['command', 'npm test', 'shown'])
      assert.deepEqual({ status: got.status, exitCode: got.exitCode, signal: got.signal }, want)
    })
  }

  for (const [kind, names] of Object.entries({
    command: ['bash', 'pwsh'], read: ['read'], edit: ['edit', 'write', 'apply_patch'], search: ['grep', 'glob'], web: ['web_search', 'web_fetch'],
    agent: ['subagent', 'subagent_fork'], other: ['run_code', 'mcp__x__y', 'constructor', '__proto__'],
  })) for (const name of names) {
    entry(`EP kind ${name}`, `is ${kind}`, (of) => {
      const log = new Log()
      log.call(name, { any: 1 })
      assert.deepEqual([of(log)[0].type, of(log)[0].kind, of(log)[0].name], ['tool', kind, name])
    })
  }
  entry('EP malformed arguments', 'a call with arguments that are not JSON is still one entry', (of) => {
    const log = new Log()
    log.call('bash', '{"command": "ls')
    assert.deepEqual([of(log).length, of(log)[0].kind], [1, 'command'])
  })

  for (const [where, given, want] of [
    ['inside', `${FOLDER}/src/a.js`, 'src/a.js'], ['outside', '/etc/hosts', '/etc/hosts'], ['sibling with the same start', `${FOLDER}2/a.js`, `${FOLDER}2/a.js`],
    ['up and out', `${FOLDER}/../other/a.js`, `${FOLDER}/../other/a.js`],
  ]) for (const name of ['read', 'edit', 'write']) {
    entry(`DT path ${where} ${name}`, `title ${want}`, (of) => {
      const log = new Log()
      log.ran(name, { file_path: given }, 'done', { meta: { path: given, diffs: name === 'read' ? undefined : [{ path: given, oldText: 'a', newText: 'b' }] } })
      const [got] = of(log)
      assert.equal(got.title, want)
      if (name !== 'read') assert.deepEqual(got.diffs, [{ path: want, change: 'edit', old: 'a', new: 'b' }])
    })
  }
  entry('EP diffs', 'one per file; a new file is an add with no old text, an emptied one is an edit', (of) => {
    const log = new Log()
    log.ran('apply_patch', { input: '*** Begin Patch' }, 'ok', { meta: { diffs: [{ path: `${FOLDER}/new.js`, oldText: null, newText: 'n' }, { path: `${FOLDER}/old.js`, oldText: '', newText: '' }] } })
    assert.deepEqual(of(log)[0].diffs, [{ path: 'new.js', change: 'add', old: null, new: 'n' }, { path: 'old.js', change: 'edit', old: '', new: '' }])
  })
  entry('EP read lines', 'a read shows the file\'s lines from its first line number', (of) => {
    const log = new Log()
    log.ran('read', { file_path: `${FOLDER}/a.js` }, '<path>..</path>', { meta: { path: `${FOLDER}/a.js`, offset: 7, lines: [{ number: 7, text: 'x' }, { number: 8, text: 'y' }] } })
    assert.deepEqual([of(log)[0].output, of(log)[0].startLine], ['x\ny', 7])
  })

  entry('EP plan', 'todo_write is a plan', (of) => {
    const log = new Log()
    log.ran('todo_write', { todos: [{ content: 'look', status: 'completed' }, { content: 'fix', status: 'in_progress' }] }, 'ok')
    const [got] = of(log)
    assert.deepEqual([got.type, got.status, got.steps], ['plan', 'done', [{ text: 'look', status: 'completed' }, { text: 'fix', status: 'in_progress' }]])
  })
  entry('ST question', 'ask_user_question is a question, running until its answer', (of) => {
    const log = new Log()
    const call = log.call('ask_user_question', { questions: [{ question: 'Which?', options: [{ label: 'A' }] }, { question: 'When?' }] })
    assert.deepEqual([of(log)[0].type, of(log)[0].status, of(log)[0].questions, of(log)[0].answer], ['question', 'running', ['Which?', 'When?'], undefined])
    log.result(call, 'A, today')
    assert.deepEqual([of(log).length, of(log)[0].status, of(log)[0].answer], [1, 'done', 'A, today'])
  })
  for (const outcome of ['allowed-once', 'rejected', 'cancelled']) {
    entry(`ST approval ${outcome}`, 'asked and decided are one entry with the decision and its call as parent', (of) => {
      const log = new Log()
      const call = log.call('bash', { command: 'rm x' })
      const asked = log.asked('ap-1', 'bash', { callId: call.data.callId, reason: 'deletes a file' })
      const open = of(log)[1]
      assert.deepEqual([open.type, open.status, open.requestId, open.reason, open.parent, open.decision, open.seq], ['approval', 'running', 'ap-1', 'deletes a file', String(call.seq), undefined, asked.seq])
      const decided = log.decided('ap-1', outcome)
      const [, done, ...rest] = of(log)
      assert.deepEqual(rest, [])
      assert.deepEqual([done.id, done.pos, done.seq, done.decision], [open.id, open.pos, decided.seq, outcome])
    })
  }
  entry('EP approval without a call', 'has no parent', (of) => {
    const log = new Log()
    log.asked('ap-2', 'web_fetch')
    assert.ok(!('parent' in of(log)[0]) || of(log)[0].parent === undefined)
  })
  entry('EP compaction', 'the summary is a note with code compacted, the raw output left out', (of) => {
    const log = new Log()
    log.compacted('So far: fixed.')
    const [got, ...rest] = of(log)
    assert.deepEqual([rest.length, got.type, got.code, got.text], [0, 'note', 'compacted', 'So far: fixed.'])
    assert.ok(RECORD.level[got.level])
    assert.ok(!JSON.stringify(got).includes('RAW-OUTPUT'))
  })
  entry('ST nested', 'a program\'s calls carry its id as parent and finish like any other', (of) => {
    const log = new Log()
    const program = log.call('run_code', { code: 'x' })
    const a = log.nested(program, 'bash', { command: 'ls' }, 'n1')
    const b = log.nested(program, 'edit', { file_path: `${FOLDER}/a.js` }, 'n2')
    assert.deepEqual(of(log).map((e) => [e.id, e.parent, e.status]), [[String(program.seq), undefined, 'running'], [String(a.seq), String(program.seq), 'running'], [String(b.seq), String(program.seq), 'running']])
    log.nestedResult(b, 'ok', { meta: { diffs: [{ path: `${FOLDER}/a.js`, oldText: null, newText: 'n' }] } })
    log.nestedResult(a, 'no\n[exit code: 2]')
    log.result(program, 'ok')
    const [parent, one, two] = of(log)
    assert.deepEqual([parent.status, one.status, one.exitCode, one.title, two.status, two.title, two.diffs[0].path], ['done', 'failed', 2, 'ls', 'done', 'a.js', 'a.js'])
  })

  entry('EG one call id in two turns', 'a model server that counts its ids from the start each turn: both calls stay, each with its own result, nested call and approval', (of) => {
    const log = new Log()
    const programs = ['one', 'two'].map((word) => {
      log.turn()
      const program = log.call('run_code', { code: word }, 'call_0')
      const inner = log.nested(program, 'bash', { command: word }, 'call_0/1')
      log.asked(`ap-${word}`, 'bash', { callId: 'call_0' })
      log.nestedResult(inner, `inner ${word}`)
      log.result(program, `outer ${word}`)
      log.end()
      return String(program.seq)
    })
    const entries = of(log)
    assert.equal(new Set(entries.map((e) => e.id)).size, entries.length, 'every id is its own')
    const calls = entries.filter((e) => e.type === 'tool')
    assert.deepEqual(calls.map((e) => [e.turn, e.output, e.parent]), [[1, 'outer one', undefined], [1, 'inner one', programs[0]], [2, 'outer two', undefined], [2, 'inner two', programs[1]]])
    assert.deepEqual(entries.filter((e) => e.type === 'approval').map((e) => e.parent), programs)
  })

  // Decision table: why the turn ended (dsh-session TurnEndReasonMap).
  for (const [reason, outcome] of [
    [{ kind: 'completed' }, 'completed'], [{ kind: 'aborted', reason: { kind: 'user' } }, 'stopped'], [{ kind: 'interrupted' }, 'stopped'],
    [{ kind: 'error', error: { message: 'model is down', code: 'UNAVAILABLE' } }, 'failed'],
  ]) {
    entry(`DT turn ${reason.kind}`, `ends ${outcome}`, (of) => {
      const log = new Log()
      log.turn()
      log.end(reason)
      const [start, end, ...rest] = of(log)
      assert.equal(rest.length, 0)
      assert.deepEqual([start.type, start.state, start.turn, end.type, end.state, end.turn, end.outcome], ['turn', 'started', 1, 'turn', 'ended', 1, outcome])
      assert.notEqual(start.id, end.id)
      if (outcome === 'completed') assert.equal(end.reason, undefined)
      else assert.ok(end.reason.length > 0)
      if (outcome === 'failed') assert.ok(end.reason.includes('model is down'))
    })
  }

  entry('EP the rest', 'what is not conversation gives no entry and shows no text', (of) => {
    const log = new Log()
    const hidden = 'NOTCONVERSATION'
    for (const [type, data] of [
      ['system/message', { message: { role: 'system', content: [text(hidden)] } }], ['request/header', { header: { tools: [{ name: hidden, description: hidden }] } }],
      ['request/context', { model: hidden }], ['step/start', { note: hidden }], ['step/end', { note: hidden }], ['job/registered', { label: hidden }], ['job/settled', { detail: hidden }],
      ['session/title', { title: hidden }], ['agent/inbox/spliced', { inserted: [{ content: [text(hidden)] }] }], ['developer/message', { message: { content: [text(hidden)] } }],
      ['plugin/anything', { text: hidden }], ['constructor', { text: hidden }], ['toString', { text: hidden }], ['todo/write', { todos: [{ content: hidden }] }],
    ]) log.add(type, data)
    assert.deepEqual(of(log), [])
    log.says(text('hi'))
    log.events.at(-1).data.stream = [{ chunk: hidden }]
    log.events.at(-1).data.message.source.replayState = { hidden }
    assert.ok(!JSON.stringify(of(log)).includes(hidden))
  })
}
