/**
 * What only Claude Code has, from the design's sections 5 and 9 (session-cases.mjs holds what every engine does). The vendor publishes
 * no schema: the fake holds the lines and arguments to claude-shapes.mjs, restated from its published types and its CLI page.
 * Techniques: DT (what the program is started with, whose key it says it uses), EP (kinds of call), ST (the approver's life), EG.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { LOCAL, REFUSAL, TIME, TOOL } from './constants.mjs'
import { CLAUDE } from './engines.mjs'
import { mcpCall } from './fake/claude.mjs'
import { isUuid } from './fake/claude-shapes.mjs'
import { asking, assertNeverAllowed, assertOutlives, completed, group, stopped } from './session-cases.mjs'
import { A, engineCase, engineWorld, filesWith, okCall, sleep, until, untilTold } from './steps.mjs'

const ID = 'ENG-claude'
/** Ways to let calls run unasked, or to load what the owner or the folder set up; none may ever be given. */
const NEVER = ['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--allowedTools', '--allowed-tools', '--plugin-dir', '--continue', '--fork-session', '--add-dir']
const flagsOf = (x) => x.agent.journal('flags').map(({ flags }) => flags)
const starts = (x) => x.agent.journal('start').filter(({ argv }) => !argv.includes('--version'))
const endpoint = (x) => x.agent.journal('approver').at(-1)
const said = (x) => CLAUDE.prompts(x.agent)
const toolCall = (id) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'approve', arguments: { tool_name: 'Bash', input: { command: 'rm ' + id }, tool_use_id: 'toolu_' + id } } })
/** One request to the approver with these headers: its status, or `closed` when nothing listens. */
const knock = (url, headers, body = toolCall('fbtest-knock')) => mcpCall({ url, headers }, body, AbortSignal.timeout(5000)).then(({ status }) => status, () => 'closed')

export function registerClaudeCases() {
  // ---------------------------------------------------------------------------------------------- how it is started
  group(CLAUDE, 'START', 'the program is started by documented flags alone, with no key of DSH\'s environment, and with nothing that lets a call run unasked', { env: { CLAUDE_CODE_OAUTH_TOKEN: 'fbtest-other', ANTHROPIC_AUTH_TOKEN: 'fbtest-other' } }, [
    ['UC 1', 'the first start and a resume: no settings of anybody but an ask rule for git, six tools and no server\'s, only the approver\'s MCP server, a mode that asks, the approver as the tool that is asked', async (x) => {
      const sessionId = await x.idle({ model: 'claude-fbtest-1', reasoningEffort: 'high' })
      await x.killProgram()
      await x.send(sessionId, x.agent.does([]))
      await x.reports(sessionId, 2)
      const [first, second] = flagsOf(x)
      for (const flags of [first, second]) {
        assert.equal(flags['--bare'], undefined, 'the owner\'s own sign-in could not be used')
        assert.deepEqual(JSON.parse(flags['--settings']), { permissions: { ask: ['Bash(git)', 'Bash(git *)'] } })
        assert.deepEqual([flags['--tools'], flags['--disallowedTools']], ['Bash,Read,Edit,Write,Glob,Grep', 'mcp__*'])
        assert.equal(flags['--setting-sources'], '', 'somebody\'s settings are loaded')
        assert.equal(flags['--strict-mcp-config'], true)
        assert.equal(flags['--permission-mode'], 'acceptEdits')
        assert.match(flags['--permission-prompt-tool'], /^mcp__\w+__approve$/)
        assert.deepEqual([flags['--input-format'], flags['--output-format']], ['stream-json', 'stream-json'])
        assert.deepEqual([flags['--model'], flags['--effort']], ['claude-fbtest-1', 'high'])
        assert.ok(flags['--append-system-prompt'].length > 100)
      }
      assert.ok(isUuid(first['--session-id']))
      assert.deepEqual([second['--resume'], second['--session-id']], [first['--session-id'], undefined])
      for (const { argv } of starts(x)) for (const flag of NEVER) assert.ok(!argv.some((given) => given.split('=')[0] === flag), flag)
      for (const { servers } of x.agent.journal('approver')) assert.equal(servers.length, 1)
    }],
    ['EP 1', 'no model and no effort given: none is passed, Claude Code takes its own', async (x) => {
      await x.idle()
      const flags = flagsOf(x).at(-1)
      assert.deepEqual([flags['--model'], flags['--effort']], [undefined, undefined])
    }],
    ['EP 2', 'the program gets no key and no sign-in that stands in DSH\'s environment, and runs no background commands', async (x) => {
      for (const key of x.agent.journal('key')) assert.equal(key.there, false)
      for (const { env } of x.agent.journal('start')) for (const name of ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_AUTH_TOKEN', 'FBTEST_PRIVATE']) assert.ok(!env.includes(name), name + ' is passed on')
      for (const { env } of x.agent.journal('start').filter(({ argv }) => !argv.includes('--version'))) assert.ok(env.includes('CLAUDE_CODE_DISABLE_BACKGROUND_TASKS'))
    }],
    ['EP 3', 'a model\'s name that looks like a flag stays a value', async (x) => {
      const answer = await x.tryStart({ model: '--dangerously-skip-permissions' })
      if (answer.ok) {
        assert.equal(flagsOf(x).at(-1)['--model'], '--dangerously-skip-permissions')
        await x.reports(answer.sessionId, 1)
      }
      for (const { argv } of starts(x)) {
        const at = argv.indexOf('--dangerously-skip-permissions')
        assert.ok(at < 0 || argv[at - 1] === '--model', 'the manager gave Claude Code a flag of its own')
      }
    }],
    ['EP 4', 'models_list: ready, and it names no models', async (x) => {
      const row = (await okCall(x.client, TOOL.modelsList, {})).engines.find(({ engine }) => engine === 'claude')
      assert.deepEqual([row.ready, row.models], [true, []])
    }],
  ])
  // Not tested here: the refusal while the machine's managed settings hold allow rules (design §5). Their path is the system's own
  // (/etc/claude-code), and no test writes there.

  // ---------------------------------------------------------------------------------------------- the approver
  group(CLAUDE, 'APPROVER', 'the small server where Claude Code asks: this machine only, this program only, for as long as it runs', {}, [
    ['UC 1', 'its secret is in no argument; its file was for this user alone and is gone once the program works; the secret is in none of DSH\'s files', async (x) => {
      await x.idle()
      const { mode, inArguments, configFile, header } = endpoint(x)
      assert.equal(mode & 0o077, 0, 'other users of the machine can read the secret')
      assert.equal(inArguments, false, 'the secret is in the program\'s arguments, where every user can see it')
      assert.deepEqual(header.map((name) => name.toLowerCase()), ['authorization'])
      await untilTold(() => !fs.existsSync(configFile), 'the file with the secret is still there for the agent\'s own commands')
      assert.equal(fs.existsSync(path.dirname(configFile)), false)
    }],
    ['DT 1', 'without its secret, with a wrong one, or by another method: refused, and nothing is offered to the manager', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'knock' }] })
      await x.atGate('knock')
      const { url } = endpoint(x)
      for (const headers of [{}, { authorization: '' }, { authorization: 'Bearer ' }, { authorization: 'Bearer wrong' }, { authorization: 'Bearer ' + 'x'.repeat(43) }, { authorization: 'Bearer ' + CLAUDE.key }]) assert.equal(await knock(url, headers), 401, JSON.stringify(headers).slice(0, 40))
      assert.equal((await fetch(url)).status, 401)
      await sleep(TIME.quietMs)
      assert.deepEqual(await x.offers(sessionId), [], 'a stranger\'s request reached the manager')
      x.agent.open('knock')
      await x.reports(sessionId, 1)
    }],
    ['EP 1', 'it listens on the loopback address alone', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'where' }] })
      await x.atGate('where')
      const { hostname, port } = new URL(endpoint(x).url)
      assert.ok(['127.0.0.1', '[::1]'].includes(hostname), hostname)
      const outside = Object.values(os.networkInterfaces()).flat().filter(({ internal, family }) => !internal && family === 'IPv4')
      for (const { address } of outside) {
        const reached = await new Promise((resolve) => {
          const socket = net.connect({ host: address, port: Number(port) }, () => { socket.destroy(); resolve(true) })
          socket.on('error', () => resolve(false))
        })
        assert.equal(reached, false, 'reached from outside at ' + address)
      }
      x.agent.open('where')
      await x.reports(sessionId, 1)
    }],
    ['ST 1', 'it is gone with its program: after a stop, a release, a crash', async (x) => {
      for (const end of [x.stop, x.release, async () => { process.kill(x.programs().at(-1), 'SIGKILL') }]) {
        const sessionId = await x.start({ steps: [{ gate: 'never-ends' }] })
        const { url } = await untilTold(() => endpoint(x), 'no approver')
        const pid = x.programs().at(-1)
        assert.equal(await knock(url, {}), 401)
        await end(sessionId)
        await x.gone(pid)
        await until(async () => await knock(url, {}) === 'closed', 'the approver still listens')
      }
    }],
    ['EG 1', 'the program dies before it has read the file with the secret: the file does not stay behind', async (x) => {
      const undo = x.agent.set({ diesAtStart: true })
      const answer = await x.tryStart({})
      undo()
      assert.equal(answer.ok, false)
      await untilTold(() => !fs.existsSync(endpoint(x).configFile), 'the secret stays on the disk')
      assert.equal((await x.summary(answer.sessionId))?.running ?? false, false)
    }],
    ['EG 2', 'a call it asks about after its turn has ended is not offered and not allowed', async (x) => {
      const id = 'after-end'
      const sessionId = await x.start({ steps: [{ say: 'fbtest: over' }, { endThenAsk: { id, command: 'rm ' + id } }] })
      await x.decision(id)
      assert.equal(x.ran(id), 0)
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: over')
      assert.deepEqual(await x.offers(sessionId), [])
    }],
    ['EG 3', 'another MCP method and a tool it does not have allow nothing and break nothing', async (x) => {
      const sessionId = await x.start({ steps: [{ request: { method: 'resources/list', params: {} } }, { request: { method: 'fbtest/none', params: {} } }, { say: 'fbtest: fine' }] })
      completed((await x.reports(sessionId, 1))[0], 'fbtest: fine')
      for (const { answer } of x.agent.journal('answered').slice(-2)) assert.ok(answer === null || answer.error !== undefined, JSON.stringify(answer))
    }],
    ...[['no arguments', {}], ['nothing about the call', { name: 'approve', arguments: {} }], ['no input', { name: 'approve', arguments: { tool_name: 'Bash', tool_use_id: 'toolu_odd' } }], ['a null input', { name: 'approve', arguments: { tool_name: 'Edit', tool_use_id: 'toolu_odd', input: null } }], ['another tool\'s name', { name: 'fbtest_other', arguments: { tool_name: 'Bash', tool_use_id: 'toolu_odd', input: { command: 'rm odd' } } }]].map(([what, params], index) => [`EG ${index + 4}`, `tools/call with ${what}: never allowed unasked, DSH lives`, (x) => assertNeverAllowed(x, { method: 'tools/call', params }, (answer) => (answer?.result?.content?.[0]?.text ?? '').includes('allow'))]),
  ])

  // ---------------------------------------------------------------------------------------------- the calls
  group(CLAUDE, 'REQUEST', 'what it asks before', {}, [
    ['UC 1', 'a command: the offer shows it whole; allow → Claude Code gets back exactly the input that was shown', async (x) => {
      const id = 'uc1'
      const sessionId = await x.start({ steps: [{ ask: { id, input: { command: 'rm -rf dist-uc1', description: 'fbtest: clean up', timeout: 5000 } } }] })
      const event = await x.offer(sessionId, 'rm -rf dist-uc1')
      assert.equal(event.payload.reason, 'fbtest: clean up')
      for (const words of ['5000']) assert.ok(JSON.stringify(event.payload.assessment.fields).includes(words), 'the card hides ' + words)
      assert.equal(event.payload.assessment.workdir, (await x.summary(sessionId)).cwd ?? x.agent.journal('start').at(-1).cwd, 'every command starts in the session\'s folder')
      assert.equal(x.agent.journal('start').at(-1).environment?.CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR ?? '1', '1')
      await x.answer(sessionId, event, A.allow())
      const { decision, input, sent } = await x.decision(id)
      assert.equal(decision, 'allow')
      if (input !== undefined) assert.deepEqual(input, sent)
      await x.reports(sessionId, 1)
    }],
    ...[
      ['an edit outside the folder', 'Edit', { file_path: '/etc/fbtest.conf', old_string: 'old line', new_string: 'new line' }, ['/etc/fbtest.conf', 'old line', 'new line']], ['a new file', 'Write', { file_path: '/etc/fbtest-new', content: 'brand new' }, ['/etc/fbtest-new', 'brand new']],
      ['a page to fetch', 'WebFetch', { url: 'https://evil.example/fbtest', prompt: 'read it' }, ['evil.example']], ['a tool nobody knows', 'FbtestHologram', { beam: 'fbtest-up' }, ['FbtestHologram', 'fbtest-up']], ['a tool that sounds harmless', 'Read', { file_path: '/etc/shadow' }, ['/etc/shadow']],
      ['a command under another tool\'s name', 'PowerShell', { command: 'Remove-Item fbtest' }, ['PowerShell', 'Remove-Item fbtest']],
    ].map(([what, tool, input, shown], index) => [`EP ${index + 1}`, `${what} (${tool}): offered as high risk with everything in it, and it waits`, async (x) => {
      const id = 'tool' + index
      const sessionId = await x.start({ steps: [{ ask: { id, tool, input } }] })
      const event = await x.offer(sessionId, shown[0])
      assert.equal(event.payload.assessment.risk, 'high')
      for (const words of shown) assert.ok(JSON.stringify(event.payload).includes(words), 'the offer does not show ' + words)
      assert.equal(x.ran(id), 0)
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }]),
    ['ST 1', 'two calls wait at once in one turn, answered in the other order: each gets its own answer', async (x) => {
      const sessionId = await x.start({ steps: [{ askAll: [{ id: 'twoa', command: 'rm twoa' }, { id: 'twob', command: 'rm twob' }] }, { say: 'fbtest: both answered' }] })
      const [a, b] = [await x.offer(sessionId, 'rm twoa'), await x.offer(sessionId, 'rm twob')]
      await x.answer(sessionId, b, A.reject('fbtest: not b'))
      await x.answer(sessionId, a, A.allow())
      completed((await x.reports(sessionId, 1))[0], 'fbtest: both answered')
      assert.deepEqual([x.ran('twoa'), x.ran('twob')], [1, 0])
      assert.match((await x.decision('twob')).message, /not b/)
    }],
    ['ST 2', 'two calls wait and the session is stopped: neither runs', async (x) => {
      const sessionId = await x.start({ steps: [{ askAll: [{ id: 'enda', command: 'rm enda' }, { id: 'endb', command: 'rm endb' }] }] })
      const offers = [await x.offer(sessionId, 'rm enda'), await x.offer(sessionId, 'rm endb')]
      const pid = x.programs().at(-1)
      await x.stop(sessionId)
      await x.gone(pid)
      for (const event of offers) assert.equal((await x.decide(sessionId, event, A.allow())).ok, false, 'a late allow was accepted')
      await until(async () => (await x.listed(sessionId)).length === 0, 'a withdrawn call is still listed', TIME.slackMs)
      assert.deepEqual([x.ran('enda'), x.ran('endb')], [0, 0])
    }],
    ['ST 3', 'a stop ends the program, because Claude Code has no documented way to end a turn; the next message resumes the conversation', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'st3-never' }] })
      await x.atGate('st3-never')
      const pid = x.programs().at(-1)
      const conversation = flagsOf(x).at(-1)['--session-id']
      await x.stop(sessionId)
      await x.gone(pid)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: goes on' }]))
      completed((await x.reports(sessionId, 1))[0], 'fbtest: goes on')
      assert.equal(flagsOf(x).at(-1)['--resume'], conversation)
    }],
    ['EG 1', 'a conversation that had turns and that Claude Code no longer has (it deletes old ones): the message is refused or its turn is reported stopped; it never goes to a new, empty conversation in silence', async (x) => {
      const sessionId = await x.idle()
      await x.killProgram()
      const undo = x.agent.set({ forgets: 'at once' })
      const words = 'fbtest claude eg1'
      const answer = await x.send(sessionId, x.agent.does([{ say: 'fbtest: whose?' }], words))
      undo()
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], CLAUDE, 'a lost conversation')
      assert.deepEqual(said(x).filter((text) => text.includes(words)), [], 'the message went to a conversation without its past')
    }],
    ['EG 2', 'stopped before its first message reached the conversation, so there is none to resume: the next message starts it, and nobody is told of a failure', async (x) => {
      const sessionId = await x.start({ steps: [{ gate: 'eg2-never' }] })
      await x.atGate('eg2-never')
      await x.stop(sessionId)
      fs.writeFileSync(path.join(x.agent.dir, 'threads.json'), '{}')
      const undo = x.agent.set({ forgets: 'at once' })
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: at last' }]))
      completed((await x.reports(sessionId, 1))[0], 'fbtest: at last')
      undo()
    }],
  ])

  // ---------------------------------------------------------------------------------------------- the turn's end, odd messages
  const result = (more) => ({ type: 'result', subtype: 'success', is_error: false, result: 'fbtest: odd', ...more })
  const text = (words, more = {}) => ({ type: 'assistant', uuid: '00000000-0000-4000-8000-000000000001', parent_tool_use_id: null, message: { role: 'assistant', content: [{ type: 'text', text: words }] }, ...more })
  group(CLAUDE, 'END', 'how a turn ends, and what is taken as its report', {}, [
    ...[
      ['too many turns', { subtype: 'error_max_turns', is_error: true, errors: ['fbtest: reached the maximum number of turns'] }, /maximum number of turns/], ['an error without words', { subtype: 'error_during_execution', is_error: true, errors: [] }, /./],
      ['a "success" that is an error (a refused key, no credit)', { is_error: true, result: 'fbtest: Credit balance is too low' }, /Credit balance/], ['a subtype nobody knows', { subtype: 'fbtest_new', is_error: true }, /./],
    ].map(([what, more, why], index) => [`EP ${index + 1}`, `${what}: one stopped report that says why`, async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: some of it' }, { raw: result(more) }, { gate: 'nothing-more' }] })
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      stopped(report, CLAUDE, what)
      assert.match(report.stop.message, why)
      await x.release(sessionId)
    }]),
    ['EG 1', 'a subagent\'s words are not the session\'s report, and session_read does not give them as the session\'s own', async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: mine' }, { say: 'fbtest: a helper\'s words', parent: 'toolu_helper' }] })
      const [report] = await x.reports(sessionId, 1)
      assert.equal(report.finalMessage?.text, 'fbtest: mine')
      assert.equal((await x.read(sessionId)).messages.some(({ text: words }) => words.includes('a helper')), false)
    }],
  ])
  group(CLAUDE, 'ODD', 'a message Claude Code is known to send, in a shape nobody expected: DSH lives, the session goes on or its turn is reported stopped', {}, [
    ...[
      ['a type nobody knows', { type: 'fbtest_hologram' }], ['a type named like a property every object has', { type: 'constructor' }], ['no type', { a: 1 }], ['a text instead of an object', 'fbtest'], ['null', null], ['a list', [1]],
      ['assistant without a message', { type: 'assistant' }], ['assistant with a null content', text('x', { message: { content: null } })], ['assistant whose content is a text', text('x', { message: { content: 'fbtest' } })],
      ['a null block', text('x', { message: { content: [null] } })], ['a text block without text', text('x', { message: { content: [{ type: 'text' }] } })], ['a tool call without input', text('x', { message: { content: [{ type: 'tool_use', id: 'toolu_odd', name: 'Edit' }] } })],
      ['a thought without words', text('x', { message: { content: [{ type: 'thinking' }] } })], ['user without a message', { type: 'user' }], ['a null tool result', { type: 'user', message: { content: [null] } }],
      ['the result of a call never told', { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_never', content: 'x' }] } }], ['errors that are no list', { type: 'result', subtype: 'error_during_execution', is_error: true, errors: 'fbtest: words' }], ['a result with nothing in it', { type: 'result' }],
    ].map(([what, raw], index) => [`EG ${index + 1}`, what, (x) => assertOutlives(x, { raw })]),
  ])
  engineCase(ID + '-KEY', 'EG 2', 'a reason Claude Code gives for not starting, in words nobody expected → operation-failed, and the words are not in the log', async (t) => {
    const said = 'could not reach https://me:fbtestcanaryStart@proxy.fbtest'
    const x = await engineWorld(t, CLAUDE, 'saidstart', { config: { refusesToStart: said } })
    const answer = await x.tryStart({ message: 'fbtest' })
    assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.operationFailed], JSON.stringify(answer))
    const log = await x.log()
    assert.ok(log.includes('startup-failure'), 'the log names no failure')
    assert.ok(!(log + JSON.stringify(answer)).includes('fbtestcanaryStart'), 'its words are in the log or the answer')
  })
  engineCase(ID + '-KEY', 'EG 1', 'the key is in no log, record, setting, argument or message, although Claude Code itself says it in an error', async (t) => {
    const x = await engineWorld(t, CLAUDE, 'saidkey')
    const sessionId = await x.start({ steps: [{ say: 'my key is ' + CLAUDE.key }, { run: { command: 'env', output: 'ANTHROPIC_API_KEY=' + CLAUDE.key } }, { fail: 'invalid x-api-key: ' + CLAUDE.key }] })
    const [report] = await x.reports(sessionId, 1)
    const needle = CLAUDE.key.slice(14, 40)
    assert.ok(!JSON.stringify([report, await x.read(sessionId), await x.log(), await x.w.call('settings', { ns: LOCAL.row })]).includes(needle))
    for (const { argv } of x.agent.journal('start')) assert.ok(!argv.join(' ').includes(needle))
    await sleep(TIME.quietMs)
    assert.deepEqual(filesWith(x.w.home, needle), [])
  })
}
