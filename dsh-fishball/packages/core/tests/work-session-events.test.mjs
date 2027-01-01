/**
 * A work session's record as DSH session events (DESIGN §45.2, "One shape" and "Entries that change"): core's
 * `createRelayLog(append)`, whose `write(entries, {idle})` takes entries in the record's order. Written from the design and the
 * connector's record schema (mcp-schema `RecordEntry`); what counts as a log is DSH's own rule (./work-session/dsh-log.mjs).
 *
 * Techniques: EP (entry types, a call's kinds, who said a message, how a command ended), ST (an entry from its first version to its
 * last, a turn told by two entries or by one), DT (a turn's outcome × whether the session rests; what is still open × how its turn
 * ends; what overlaps in a turn), BVA (no entry, one, an entry before the first turn; every place a record can be cut between two writes).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { importBound } from 'fishball-test-helpers/bind'
import { caseTest } from 'fishball-test-helpers/cases'
import { DSH, ITEM, LogBook, assertDshReads, exitOf, leftOpen, stepsOf } from './work-session/dsh-log.mjs'
import { KIND, LEVEL, OUTCOME, ROLE, RecordBook, STATUS, TYPE } from './work-session/record.mjs'

const { createRelayLog } = await importBound(path.join(import.meta.dirname, '..', 'src', 'work-session', 'events.js'))

const TEXT = 'fbtest words'
const QUESTION = 'Which one?'
const FILE = 'src/a.js'
const URL_ = 'https://example.org/a'

/** A relay's log over a record: `write()` hands over what changed since the last time, as following a session does. */
function relay(book = new RecordBook()) {
  const log = new LogBook()
  const { write } = createRelayLog(log.append)
  let next = 0
  return {
    book, log,
    write({ idle = false } = {}) { write(book.all().filter(({ seq }) => seq > next), { idle }); next = book.seq },
    /** The same entries once more, all of them. */
    again({ idle = false } = {}) { write(book.all(), { idle }) },
    items: () => log.items(),
    calls: () => log.items().filter(({ is }) => is === ITEM.call),
  }
}
/** A turn with `fill(book)` in it, over, written in one go: nothing in it overlaps, so DSH reads it back from its own store. */
function turnOf(fill) {
  const r = relay()
  r.book.start()
  fill(r.book)
  r.book.end()
  r.write({ idle: true })
  assertDshReads(r.log.events)
  return r
}
const only = (list) => { assert.equal(list.length, 1, JSON.stringify(list)); return list[0] }

// ------------------------------------------------------------------------------------------- each entry type

/** [who said it, what it is in the conversation, whether it stands there as the person's own words] */
const SAID = [
  [ROLE.principal, ITEM.told], [ROLE.user, ITEM.told], [ROLE.agent, ITEM.told], [ROLE.context, ITEM.told], [ROLE.assistant, ITEM.said],
]
for (const [role, is] of SAID) {
  caseTest('WSE-EP-01', 'a message of ' + role, 'a message of ' + role + ' stands once, in full, as what was ' + is, () => {
    const item = only(turnOf((book) => book.put({ type: TYPE.message, role, text: TEXT })).items())
    assert.deepEqual([item.is, item.text], [is, TEXT])
    if (role === ROLE.principal || role === ROLE.user) assert.equal(item.by, DSH.owner)
    if (role === ROLE.context) assert.notEqual(item.by, DSH.owner, 'what the system added is not the owner\'s words')
  })
}
caseTest('WSE-EP-01', 'reasoning', 'a thought stands once, as a thought', () => {
  const { is, text } = only(turnOf((book) => book.put({ type: TYPE.reasoning, text: TEXT })).items())
  assert.deepEqual([is, text], [ITEM.thought, TEXT])
})
caseTest('WSE-EP-01', 'images', 'a message\'s images are told by their number, also when it has no text', () => {
  for (const text of [TEXT, '']) {
    const item = only(turnOf((book) => book.hear(text, { images: 2 })).items())
    assert.ok(item.text.includes('2') && item.text.startsWith(text), item.text)
  }
})
for (const level of Object.values(LEVEL)) {
  caseTest('WSE-EP-01', 'a note, ' + level, 'a note\'s text stands once, not as the owner\'s words', () => {
    const { text, by } = only(turnOf((book) => book.put({ type: TYPE.note, level, code: 'fbtest-code', text: TEXT })).items())
    assert.ok(text.includes(TEXT), text)
    assert.notEqual(by, DSH.owner)
  })
}
caseTest('WSE-EP-01', 'an approval', 'a decided approval says what was asked, why, and the decision', () => {
  const call = only(turnOf((book) => book.put({ type: TYPE.approval, requestId: 'r-1', summary: 'bash', reason: TEXT, status: STATUS.done, decision: 'allowed-once' })).calls())
  const args = JSON.stringify(call.args)
  assert.ok(args.includes('bash') && args.includes(TEXT), args)
  assert.ok(call.result.text.includes('allowed-once'), call.result.text)
})
caseTest('WSE-EP-01', 'a question', 'an answered question says every question and the answer', () => {
  const call = only(turnOf((book) => book.put({ type: TYPE.question, questions: [QUESTION, 'When?'], status: STATUS.done, answer: TEXT })).calls())
  assert.deepEqual(call.args.questions, [QUESTION, 'When?'])
  assert.deepEqual([call.result.text, call.result.failed], [TEXT, false])
})
caseTest('WSE-EP-01', 'a plan', 'a plan is a call of DSH\'s own plan tool, a step\'s words and state in its terms', () => {
  const steps = [{ text: 'a', status: 'completed' }, { text: 'b', status: 'in_progress' }, { text: 'c', status: 'pending' }]
  const call = only(turnOf((book) => book.put({ type: TYPE.plan, steps, status: STATUS.done })).calls())
  assert.deepEqual([call.name, call.args], ['todo_write', { todos: steps.map(({ text, status }) => ({ content: text, status })) }])
  assert.equal(call.result?.failed, false)
})

/**
 * A finished call: [row, the entry, the DSH tool whose card shows it, the argument of that tool that names what it is about].
 * The names and arguments are DSH's (dsh-tool-bash, -fs, -fs-search, -web, -subagent).
 */
const CALLS = [
  ['DSH\'s own command', { name: 'bash', kind: KIND.command, title: 'ls -la', input: '{"command":"ls -la","workdir":"/w"}' }, 'bash', { command: 'ls -la', workdir: '/w' }],
  ['DSH\'s own command, its input cut', { name: 'bash', kind: KIND.command, title: 'ls -la', input: '{"command":"ls -la","descr…', truncated: true }, 'bash', { command: 'ls -la' }],
  ['another agent\'s command', { name: 'shell_command', kind: KIND.command, title: 'npm test', cwd: '/w' }, 'bash', { command: 'npm test', workdir: '/w' }],
  ['another agent\'s command with input', { name: 'Bash', kind: KIND.command, title: 'npm test', input: '{"command":"npm test"}' }, 'bash', { command: 'npm test' }],
  ['DSH\'s own read', { name: 'read', kind: KIND.read, title: FILE, input: `{"file_path":"${FILE}"}` }, 'read', { file_path: FILE }],
  ['another agent\'s read', { name: 'Read', kind: KIND.read, title: FILE }, 'read', { file_path: FILE }],
  ['another agent\'s edit', { name: 'fileChange', kind: KIND.edit, title: FILE, diffs: [{ path: FILE, change: 'edit', old: 'o', new: 'n' }] }, 'edit', { file_path: FILE }],
  ['another agent\'s search', { name: 'Grep', kind: KIND.search, title: 'needle' }, 'grep', { pattern: 'needle' }],
  ['another agent\'s page', { name: 'WebFetch', kind: KIND.web, title: URL_ }, 'web_fetch', { url: URL_ }],
  ['another agent\'s web search', { name: 'WebSearch', kind: KIND.web, title: 'fbtest query' }, 'web_search', { query: 'fbtest query' }],
  ['DSH\'s own subagent', { name: 'subagent', kind: KIND.agent, title: 'look', input: '{"description":"look","prompt":"p"}' }, 'subagent', { description: 'look', prompt: 'p' }],
  ['another agent\'s subagent', { name: 'Task', kind: KIND.agent, title: 'look' }, 'subagent', { description: 'look' }],
  ['a tool nobody knows', { name: 'fbtest_tool', kind: KIND.other, title: '', input: '{"a":1}' }, 'fbtest_tool', { a: 1 }],
]
for (const [row, entry, name, args] of CALLS) {
  caseTest('WSE-EP-02', row, row + ' is one call on the DSH card for it, with what it was about, and its output as the result', () => {
    const call = only(turnOf((book) => book.call({ input: undefined, output: TEXT, status: STATUS.done, ...entry })).calls())
    assert.deepEqual([call.name, call.args], [name, args])
    assert.ok(call.result.text.includes(TEXT), call.result.text)
    assert.deepEqual([call.result.failed, call.result.stopped], [false, false])
  })
}
caseTest('WSE-EP-02', 'an input that is no object', 'a call of an unknown tool whose input is no JSON object, or was cut, still says it', () => {
  for (const input of [TEXT, '[1,2]', '{"a":']) {
    const call = only(turnOf((book) => book.call({ name: 'fbtest_tool', kind: KIND.other, title: '', input, status: STATUS.done })).calls())
    assert.equal(call.name, 'fbtest_tool')
    assert.ok(Object.values(call.args).includes(input), JSON.stringify(call.args))
  }
})
caseTest('WSE-EP-02', 'a call with nothing told', 'a call with no title, input or output is still a call with an empty result', () => {
  for (const kind of Object.values(KIND)) {
    const call = only(turnOf((book) => book.put({ type: TYPE.tool, name: 'fbtest_tool', kind, title: '', status: STATUS.done })).calls())
    assert.equal(call.result.text, '', kind)
  }
})

/** [how the command ended, the entry's words for it, what DSH's shell card reads] */
const EXITS = [
  ['0', { exitCode: 0, status: STATUS.done }, { exitCode: 0 }],
  ['1', { exitCode: 1, status: STATUS.failed }, { exitCode: 1 }],
  ['255', { exitCode: 255, status: STATUS.failed }, { exitCode: 255 }],
  ['by a signal', { signal: 'SIGKILL', status: STATUS.failed }, { signal: 'SIGKILL' }],
]
for (const [row, ended, read] of EXITS) {
  caseTest('WSE-EP-03', 'ended ' + row, 'a command that ended ' + row + ' shows its output, and DSH\'s card reads how it ended', () => {
    const { result } = only(turnOf((book) => book.call({ output: TEXT, ...ended })).calls())
    assert.deepEqual(exitOf(result.text), { body: TEXT, ...read })
  })
}
caseTest('WSE-EP-03', 'a call that failed', 'a call that is no command and failed says so, with its text', () => {
  const { result } = only(turnOf((book) => book.call({ name: 'read', kind: KIND.read, title: FILE, input: `{"file_path":"${FILE}"}`, output: TEXT, status: STATUS.failed })).calls())
  assert.deepEqual([result.text, result.failed], [TEXT, true])
})
caseTest('WSE-EP-03', 'a read part', 'a read that began at a line gives DSH\'s card that line and every one after it', () => {
  const { result } = only(turnOf((book) => book.call({ name: 'read', kind: KIND.read, title: FILE, input: `{"file_path":"${FILE}"}`, output: 'x\ny', startLine: 7, status: STATUS.done })).calls())
  assert.deepEqual(result.meta.lines, [{ number: 7, text: 'x' }, { number: 8, text: 'y' }])
  assert.deepEqual([result.meta.path, result.meta.offset], [FILE, 7])
})
caseTest('WSE-EP-03', 'file changes', 'an edit\'s changes reach DSH\'s diff card one by one: a new file without an old text, an emptied one with an empty new text', () => {
  const diffs = [{ path: 'new', change: 'add', old: null, new: 'n' }, { path: FILE, change: 'edit', old: 'o', new: 'n' }, { path: 'gone', change: 'edit', old: 'o', new: '' }]
  const { result } = only(turnOf((book) => book.call({ name: 'fileChange', kind: KIND.edit, title: FILE, input: undefined, diffs, status: STATUS.done })).calls())
  assert.deepEqual(result.meta.diffs, diffs.map(({ path: name, old, new: next }) => ({ path: name, oldText: old, newText: next })))
})
caseTest('WSE-EP-04', 'when it was', 'what was said and called stands at the time the work session did it', () => {
  const r = relay()
  r.book.start()
  const [said, called] = [r.book.say(TEXT), r.book.call()]
  r.write()
  assert.deepEqual(r.items().map(({ at }) => at), [said.at, called.at])
})

// ------------------------------------------------------------------------------------------- entries that change

/** An entry whose text grows: [row, its fields, what it is once it is whole] */
const GROWING = [
  ['an answer', { type: TYPE.message, role: ROLE.assistant }, ITEM.said],
  ['a thought', { type: TYPE.reasoning }, ITEM.thought],
]
for (const [row, fields, is] of GROWING) {
  caseTest('WSE-ST-01', row, row + ' is written once, when it is done: not while it grows, not again after', () => {
    const r = relay()
    r.book.start()
    const { id } = r.book.put({ ...fields, text: 'f', status: STATUS.running })
    r.write()
    r.book.put({ id, text: 'fbtest w' })
    r.write()
    assert.deepEqual(r.items(), [], 'while it grows')
    r.book.put({ id, text: TEXT, status: STATUS.done })
    for (let n = 1; n <= 2; n += 1) {
      r.write()
      r.again()
      const item = only(r.items())
      assert.deepEqual([item.is, item.text], [is, TEXT])
    }
  })
}
/** What waits or runs before it has a result: [row, its fields, what gives it one, the words of that result] */
const APPROVAL = Object.freeze({ type: TYPE.approval, requestId: 'r-1', summary: 'bash', status: STATUS.running })
const ASKED = Object.freeze({ type: TYPE.question, questions: [QUESTION], status: STATUS.running })
const WAITING = [
  ['an approval', APPROVAL, { decision: 'rejected' }, 'rejected'],
  ['a question', ASKED, { answer: TEXT }, TEXT],
]
for (const [row, fields, settled, words] of WAITING) {
  caseTest('WSE-ST-01', row, row + ' stands at once, so that the owner sees what the session waits for, and its result when it has one, both once', () => {
    const r = relay()
    r.book.start()
    const { id } = r.book.put(fields)
    for (let n = 1; n <= 2; n += 1) {
      r.write()
      r.again()
      const { args, result } = only(r.calls())
      assert.ok(JSON.stringify(args).includes(fields.summary ?? QUESTION), 'what it waits for: ' + JSON.stringify(args))
      assert.equal(result, undefined, 'while it waits')
    }
    r.book.put({ id, status: STATUS.done, ...settled })
    r.write()
    r.again()
    const { result } = only(r.calls())
    assert.ok(result.text.includes(words), result.text)
    assert.equal(result.stopped, false)
  })
}
caseTest('WSE-ST-01', 'a call', 'a call stands at once, its result when it has one, both once', () => {
  const r = relay()
  r.book.start()
  const { id } = r.book.call()
  r.write()
  assert.equal(only(r.calls()).result, undefined, 'made')
  r.book.put({ id, output: 'half' })
  r.write()
  assert.equal(only(r.calls()).result, undefined, 'still running')
  r.book.put({ id, output: TEXT, exitCode: 0, status: STATUS.done })
  r.write()
  r.again()
  assert.equal(only(r.calls()).result.text, TEXT)
})
caseTest('WSE-ST-01', 'a plan', 'a plan whose steps moved shows them as they are now last; one that did not move is not written again', () => {
  const r = relay()
  r.book.start()
  const { id } = r.book.put({ type: TYPE.plan, steps: [{ text: 'a', status: 'pending' }], status: STATUS.running })
  r.write()
  r.book.put({ id })
  r.write()
  const before = r.calls().length
  assert.ok(before <= 1, 'the same steps twice')
  r.book.put({ id, steps: [{ text: 'a', status: 'completed' }], status: STATUS.done })
  r.write()
  r.again()
  assert.equal(r.calls().length, before + 1)
  assert.deepEqual(r.calls().at(-1).args.todos, [{ content: 'a', status: 'completed' }])
})
/** What can still be open when its turn ends: [row, how it comes into the record, what the record may tell of it later] */
const OPEN = [
  ['a call', (book) => book.call(), { output: TEXT }],
  ['a question', (book) => book.put(ASKED), { answer: TEXT }],
  ['an approval', (book) => book.put(APPROVAL), { decision: 'allowed-once' }],
]
/** How the turn comes to its end: [row, what the record then says, whether the session rests] */
const CUT = [
  ['the record says stopped', (book, id) => { book.put({ id, status: STATUS.stopped }); book.end(OUTCOME.stopped) }, true],
  ['the record leaves it running', (book) => { book.end(OUTCOME.stopped) }, true],
  ['the turn ended in place', (book) => { book.endInPlace(OUTCOME.stopped) }, true],
  ['nobody ended the turn and the session rests', () => {}, true],
  ['another turn began', (book) => { book.end(OUTCOME.stopped); book.start() }, false],
]
for (const [what, begin, later] of OPEN) {
  for (const [row, cut, idle] of CUT) {
    caseTest('WSE-ST-02', what + ', ' + row, what + ' still open when its turn ends (' + row + ') is written as stopped, once, inside that turn; a result told later adds nothing', () => {
      const r = relay()
      r.book.start()
      const { id } = begin(r.book)
      r.write()
      cut(r.book, id)
      r.write({ idle })
      const { result } = only(r.calls())
      assert.deepEqual([result?.stopped, result?.failed], [true, true], 'its result: ' + JSON.stringify(result))
      r.book.put({ id, status: STATUS.done, ...later })
      r.write({ idle })
      assert.deepEqual(only(r.calls()).result, result)
      assert.doesNotThrow(() => assertDshReads(r.log.events))
    })
  }
}
caseTest('WSE-ST-02', 'all three at once', 'a call, a question and an approval that are open together when their turn ends are each written as stopped, once', () => {
  const r = relay()
  r.book.start()
  for (const [, begin] of OPEN) begin(r.book)
  r.write()
  r.book.end(OUTCOME.stopped)
  for (let n = 1; n <= 2; n += 1) {
    r.write({ idle: true })
    r.again({ idle: true })
    assert.deepEqual(r.calls().map(({ result }) => result?.stopped), OPEN.map(() => true))
  }
  assert.deepEqual(leftOpen(r.log.events), [])
})

// ------------------------------------------------------------------------------------------- turns

/** [outcome, the entry's other words, DSH's reason, what its words must hold] */
const ENDS = [
  [OUTCOME.completed, {}, DSH.end.completed], [OUTCOME.stopped, { reason: 'user' }, DSH.end.aborted],
  [OUTCOME.failed, { reason: TEXT }, DSH.end.error, TEXT], [OUTCOME.failed, {}, DSH.end.error],
]
const TOLD_BY = [['two entries', 'end'], ['one entry that changes', 'endInPlace']]
for (const [how, end] of TOLD_BY) {
  for (const [outcome, more, kind, words] of ENDS) {
    caseTest('WSE-DT-01', `${outcome}${more.reason ? ' with a reason' : ''}, ${how}`, `a turn told by ${how} that ended ${outcome} ends ${kind} here, everything of it inside, however it is read`, () => {
      const [live, whole] = [relay(), relay()]
      for (const r of [live, whole]) {
        r.book.start()
        r.book.hear(TEXT)
        if (r === live) r.write()
        r.book.say('done')
        r.book[end](outcome, more)
        r.write({ idle: true })
        const turn = only(r.log.story())
        assert.deepEqual([turn.end?.kind, turn.items.map(({ text }) => text)], [kind, [TEXT, 'done']])
        if (words !== undefined) assert.ok(JSON.stringify(turn.end).includes(words), JSON.stringify(turn.end))
        assert.deepEqual(leftOpen(r.log.events), [])
      }
    })
  }
}
caseTest('WSE-DT-01', 'nobody ended it', 'a turn nobody ended stays open while the session runs, and is over, not completed, once the session rests', () => {
  const r = relay()
  r.book.start()
  r.book.hear(TEXT)
  r.write()
  assert.equal(only(r.log.story()).end, undefined)
  r.write({ idle: true })
  const { end } = only(r.log.story())
  assert.ok(end !== undefined && end.kind !== DSH.end.completed, JSON.stringify(end))
  assert.deepEqual(leftOpen(r.log.events), [])
})
caseTest('WSE-ST-03', 'turn after turn', 'three turns stand one after another, each with its own words; a new one starts after a rest', () => {
  const r = relay()
  for (const words of ['a', 'b', 'c']) {
    r.book.start()
    r.book.hear(words)
    r.write()
    r.book.end()
    r.write({ idle: true })
  }
  assert.deepEqual(r.log.story().map(({ end, items }) => [end.kind, items.map(({ text }) => text)]), ['a', 'b', 'c'].map((words) => [DSH.end.completed, [words]]))
})
caseTest('WSE-ST-03', 'a turn cut and gone on', 'what a turn says after it was taken for cut is not lost', () => {
  const r = relay()
  r.book.start()
  r.book.hear('before')
  r.write({ idle: true })
  r.book.say('after')
  r.write()
  r.book.end()
  r.write({ idle: true })
  assert.deepEqual(r.items().map(({ text }) => text), ['before', 'after'])
  assert.deepEqual(leftOpen(r.log.events), [])
})
caseTest('WSE-ST-03', 'something late', 'an entry of a turn that is over, told while the next one runs, still stands once', () => {
  const r = relay()
  r.book.start()
  r.book.end()
  r.book.start()
  r.book.hear('next')
  r.write()
  r.book.put({ type: TYPE.note, level: LEVEL.info, code: 'fbtest-code', text: 'late', turn: 1 })
  r.write()
  assert.deepEqual(r.items().map(({ text }) => text), ['next', 'late'])
})

/** What happens in one turn, one thing after another, written as it happens: [row, `(book, write)`] */
const HAPPENS = [
  ['words', (book) => { book.hear(TEXT); book.put({ type: TYPE.reasoning, text: TEXT }); book.say(TEXT) }],
  ['a call and its result', (book, write) => { const { id } = book.call(); write(); book.put({ id, output: TEXT, status: STATUS.done }) }],
  ['a call, its result and words', (book, write) => { const { id } = book.call(); write(); book.put({ id, output: TEXT, status: STATUS.failed }); write(); book.say(TEXT) }],
  ['a question and its answer', (book, write) => { const { id } = book.put(ASKED); write(); book.put({ id, answer: TEXT, status: STATUS.done }) }],
  ['an approval and its decision', (book, write) => { const { id } = book.put(APPROVAL); write(); book.put({ id, decision: 'allowed-once', status: STATUS.done }) }],
  ['a plan that moves', (book, write) => { const { id } = book.put({ type: TYPE.plan, steps: [{ text: 'a', status: 'pending' }], status: STATUS.running }); write(); book.put({ id, steps: [{ text: 'a', status: 'completed' }], status: STATUS.done }) }],
]
for (const [row, happen] of HAPPENS) {
  caseTest('WSE-DT-02', row, 'a turn with ' + row + ' is a session DSH reads back from its own store, not one it calls corrupt', () => {
    const r = relay()
    r.book.start()
    happen(r.book, () => r.write())
    r.book.end()
    r.write({ idle: true })
    assert.doesNotThrow(() => assertDshReads(r.log.events))
  })
}
/**
 * What the page needs while a call runs and more is written: every item is there, in the record's order, each in a step of its own
 * (DSH's page draws one answer a step), each result with its call. DSH's reader of stored logs refuses such an order, on purpose.
 * [row, what comes while the first call runs, how the items then stand: what each is, and a call's result]
 */
const [FIRST, SECOND] = [{ title: 'a', input: '{"command":"a"}' }, { title: 'b', input: '{"command":"b"}' }]
const OVERLAPS = [
  ['two calls at once', (book) => [book.call(SECOND)], [[ITEM.call, 'of 1'], [ITEM.call, 'of 2']]],
  ['words while a call runs', (book) => { book.say(TEXT); return [] }, [[ITEM.call, 'of 1'], [ITEM.said, TEXT]]],
  ['a thought and a question while a call runs', (book) => { book.put({ type: TYPE.reasoning, text: TEXT }); return [book.put(ASKED)] }, [[ITEM.call, 'of 1'], [ITEM.thought, TEXT], [ITEM.call, 'of 2']]],
]
for (const [row, meanwhile, stands] of OVERLAPS) {
  caseTest('WSE-DT-03', row, 'a turn with ' + row + ' shows every item, in order, each in a step of its own, each result with its call, whichever result comes first', () => {
    for (const latestFirst of [false, true]) {
      const r = relay()
      r.book.start()
      const first = r.book.call(FIRST)
      r.write()
      const running = [first, ...meanwhile(r.book)]
      r.write()
      const shown = r.items()
      assert.deepEqual(shown.map(({ is }) => is), stands.map(([is]) => is), 'at once, before any result')
      assert.ok(shown.every(({ result }) => result === undefined), 'no result yet')
      assert.equal(shown[0].args.command, FIRST.title, 'the call made first')
      const settle = running.map(({ id }, at) => ({ id, output: 'of ' + (at + 1), answer: 'of ' + (at + 1), status: STATUS.done }))
      for (const entry of latestFirst ? settle.toReversed() : settle) { r.book.put(entry); r.write() }
      r.book.end()
      r.write({ idle: true })
      assert.deepEqual(r.items().map((item) => [item.is, item.text ?? item.result?.text]), stands)
      const steps = stepsOf(r.log.events)
      assert.deepEqual([steps.length, new Set(steps).size], [stands.length, stands.length], 'one step each: ' + steps)
      assert.deepEqual(leftOpen(r.log.events), [])
    }
  })
}

caseTest('WSE-BVA-01', 'no entry, one, one before the first turn', 'an empty record writes a log DSH takes; one entry alone stands; one from before the first turn does too', () => {
  const empty = relay()
  empty.write({ idle: true })
  assert.deepEqual([empty.log.story(), leftOpen(empty.log.events)], [[], []])
  const lone = relay()
  lone.book.hear(TEXT)
  lone.write({ idle: true })
  assert.deepEqual(lone.items().map(({ text }) => text), [TEXT])
  assert.deepEqual(leftOpen(lone.log.events), [])
  lone.book.start()
  lone.book.hear('next')
  lone.write()
  assert.deepEqual(lone.items().map(({ text }) => text), [TEXT, 'next'])
})

/** Two turns with every entry type, a call that ends after what stands under it, a nested call and a turn left running. */
function longBook() {
  const book = new RecordBook()
  book.start()
  book.hear('do it')
  book.put({ type: TYPE.message, role: ROLE.context, text: 'added' })
  book.put({ type: TYPE.reasoning, text: 'hm', status: STATUS.done })
  const call = book.call()
  book.put({ type: TYPE.tool, name: 'read', kind: KIND.read, title: FILE, input: `{"file_path":"${FILE}"}`, output: 'x', status: STATUS.done, parent: call.id })
  book.put({ id: call.id, output: 'files', exitCode: 0, status: STATUS.done })
  book.put({ type: TYPE.plan, steps: [{ text: 'a', status: 'pending' }], status: STATUS.done })
  book.put({ type: TYPE.approval, requestId: 'r-1', summary: 'bash', status: STATUS.done, decision: 'allowed-once' })
  book.put({ type: TYPE.question, questions: [QUESTION], status: STATUS.done, answer: 'this' })
  book.say('done')
  book.end()
  book.start()
  book.hear('more')
  book.put({ type: TYPE.note, level: LEVEL.info, code: 'compacted', text: 'shorter' })
  book.call({ title: 'wait', input: '{"command":"wait"}' })
  return book
}
caseTest('WSE-BVA-02', 'cut at every place', 'a record read in two parts, cut after any of its changes, or change by change, is the conversation it is when read whole; entries read again add nothing', () => {
  const book = longBook()
  const states = book.history
  const last = states.at(-1)
  const log = (stops) => {
    const out = new LogBook()
    const { write } = createRelayLog(out.append)
    let next = 0
    for (const stop of stops) {
      write(states[stop].filter(({ seq }) => seq > next))
      write(states[stop])
      next = stop + 1
    }
    return out
  }
  const whole = new LogBook()
  createRelayLog(whole.append).write(last)
  const story = whole.story()
  assert.equal(story.length, 2, 'precondition: two turns')
  const ends = states.length - 1
  for (let stop = 0; stop < ends; stop += 1) assert.deepEqual(log([stop, ends]).story(), story, 'cut after change ' + (stop + 1))
  assert.deepEqual(log(states.keys()).story(), story, 'change by change')
})
