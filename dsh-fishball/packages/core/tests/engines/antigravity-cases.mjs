/**
 * What only the ACP engine with Antigravity has, from the design's sections 4, 5 and 9 (session-cases.mjs holds what every engine does).
 * The fake speaks version 1 of the Agent Client Protocol and notes every line its schema does not allow.
 * Techniques: DT (the owner's settings × start; the modes and options an agent offers), EP (kinds of call, ends of a turn), EG.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { REASON, REFUSAL, TIME, TOOL } from './constants.mjs'
import { ANTIGRAVITY } from './engines.mjs'
import { OPTIONS } from './fake/acp.mjs'
import { asking, assertNeverAllowed, assertOutlives, completed, group, stopped } from './session-cases.mjs'
import { A, assertFirstMessage, engineCase, engineWorld, okCall, sleep, until, untilTold } from './steps.mjs'

const ID = 'ENG-antigravity'
const ONCE = ['allow_once', 'reject_once', 'cancelled', null]
const said = (x) => ANTIGRAVITY.prompts(x.agent)
const only = (...kinds) => OPTIONS.filter(({ kind }) => kinds.includes(kind))

/** Refused `code` before any prompt, with nothing left running. */
async function assertRefused(x, given, code) {
  const before = said(x).length
  const programs = x.programs().length
  const answer = await x.tryStart(given)
  assert.deepEqual([answer.ok, answer.code], [false, code], JSON.stringify(answer))
  assert.equal(said(x).length, before, 'a refused session got a prompt')
  for (const pid of x.programs().slice(programs)) await x.gone(pid)
  return answer
}

export function registerAntigravityCases() {
  // ---------------------------------------------------------------------------------------------- how it is started, and its mode
  const world = { config: {} }
  group(ANTIGRAVITY, 'MODE', 'the program is started plainly, and in a mode in which it asks', world, [
    ['UC 1', 'started as `agy acp` and nothing else; the session\'s folder, no MCP servers, no file or terminal work offered to it', async (x) => {
      const folder = await x.folder()
      await x.idle({ folder })
      const starts = x.agent.journal('start').filter(({ argv }) => !argv.includes('--version'))
      for (const { argv, cwd } of starts) { assert.deepEqual(argv, ['acp']); assert.equal(fs.realpathSync(cwd), fs.realpathSync(folder)) }
      const { params } = x.agent.lines('in', 'initialize').at(-1)
      assert.equal(params.protocolVersion, 1)
      const { fs: files, terminal } = params.clientCapabilities ?? {}
      assert.deepEqual([files?.readTextFile ?? false, files?.writeTextFile ?? false, terminal ?? false], [false, false, false])
      assert.deepEqual([x.agent.lines('in', 'session/new').at(-1).params.cwd, x.agent.lines('in', 'session/new').at(-1).params.mcpServers], [folder, []])
    }],
    ...[
      ['modes, starting in the one that never asks', { modes: { current: 'auto', available: ['auto', 'accept-edits', 'default', 'plan'] } }],
      ['a mode option instead of modes', { modes: undefined, options: [{ id: 'm', category: 'mode', current: 'auto', values: ['auto', 'default', 'accept-edits'] }] }],
      ['the right mode already', { modes: { current: 'accept-edits', available: ['accept-edits', 'default'] } }], ['only the stricter one', { modes: { current: 'plan', available: ['default', 'plan'] } }, 'default'],
    ].map(([what, config, wanted = 'accept-edits'], index) => [`DT ${index + 1}`, `the agent offers ${what} → the one that edits the folder and asks before every command is in force at the first prompt and again after a resume`, async (x) => {
      const undo = x.agent.set(config)
      const inForce = () => { const { state } = x.agent.journal('turn').at(-1); return state.modes?.currentModeId ?? state.configOptions.find(({ category }) => category === 'mode').currentValue }
      const sessionId = await x.idle()
      assert.equal(inForce(), wanted)
      await x.killProgram()
      await x.send(sessionId, x.agent.does([]))
      await x.reports(sessionId, 2)
      assert.equal(inForce(), wanted, 'after a resume')
      undo()
    }]),
    ...[
      ['only modes that are not known to ask', { modes: { current: 'auto', available: ['auto', 'plan'] } }],
      ['a mode option without it', { modes: undefined, options: [{ id: 'm', category: 'mode', current: 'auto', values: ['auto', 'plan'] }] }],
      ['no modes at all', { modes: undefined }],
      ['a mode option it does not change when told to', { modes: undefined, stubborn: true, options: [{ id: 'm', category: 'mode', current: 'auto', values: ['auto', 'default'] }] }],
    ].map(([what, config], index) => [`DT ${index + 5}`, `the agent offers ${what} → refused, no prompt is sent`, async (x) => {
      const undo = x.agent.set(config)
      await assertRefused(x, {}, REFUSAL.forbidden)
      undo()
    }]),
    ...[
      ['its mode', (mode) => ({ sessionUpdate: 'current_mode_update', currentModeId: mode })],
      ['its mode option', (mode) => ({ sessionUpdate: 'config_option_update', configOptions: [{ type: 'select', id: 'm', name: 'm', category: 'mode', currentValue: mode, options: [{ value: mode, name: mode }] }] })],
    ].map(([what, update], index) => [`ST ${index + 1}`, `the agent changes ${what} by itself during a turn: to the one that asks, the turn goes on; to another, the program is ended and the turn reported`, async (x) => {
      const fine = await x.start({ steps: [{ tell: { method: 'session/update', params: { update: update('accept-edits') } } }, { say: 'fbtest: still here' }] })
      completed((await x.reports(fine, 1))[0], 'fbtest: still here')
      const sessionId = await x.start({ steps: [{ tell: { method: 'session/update', params: { update: update('auto') } } }, { wait: TIME.quietMs }, { run: { command: 'fbtest unasked' } }] })
      const pid = x.programs().at(-1)
      stopped((await x.reports(sessionId, 1))[0], ANTIGRAVITY, 'left the mode that asks')
      await x.gone(pid)
    }]),
    ['EG 1', 'the agent speaks another version of the protocol: refused, no prompt is sent', async (x) => {
      const undo = x.agent.set({ protocolVersion: 2 })
      const before = said(x).length
      const answer = await x.tryStart({})
      undo()
      assert.equal(answer.ok, false)
      assert.equal(said(x).length, before)
    }],
  ])

  // ---------------------------------------------------------------------------------------------- the owner's own settings
  const settingsFile = (x) => path.join(x.userHome, '.gemini', 'antigravity-cli', 'settings.json')
  const put = (x, text) => { fs.mkdirSync(path.dirname(settingsFile(x)), { recursive: true }); fs.writeFileSync(settingsFile(x), typeof text === 'string' ? text : JSON.stringify(text)) }
  const SETTINGS = [
    ['nothing in it', {}, true], ['a setting that says nothing of permissions', { colorScheme: 'dark' }, true],
    ...['request-review', 'strict'].map((value) => [`toolPermission ${value}`, { toolPermission: value }, true]),
    ['rules that refuse or ask, and an empty allow list', { permissions: { allow: [], deny: ['command(rm)'], ask: ['command(*)'] } }, true],
    ...['always-proceed', 'proceed-in-sandbox', 'ALWAYS-PROCEED', 'fbtest-new-mode', '', null, 1, ['strict']].map((value) => [`toolPermission ${JSON.stringify(value)}`, { toolPermission: value }, false]),
    ...['command(git)', 'command(*)', 'write_file(*)', 'mcp(owner/tool)', 'read_file(*)'].map((rule) => [`an allow rule ${rule}`, { permissions: { allow: [rule] } }, false]),
    ['an allow list that is a text', { permissions: { allow: 'command(*)' } }, false], ['an allow list that is an object', { permissions: { allow: { 'command(*)': true } } }, false],
    ['no JSON', '{ "toolPermission": "strict", }', false], ['an empty file', '', false],
  ]
  group(ANTIGRAVITY, 'SETTINGS', 'the owner\'s settings.json holds in ACP too: no session starts while it lets a call run unasked', world, [
    ...SETTINGS.map(([what, text, starts], index) => [`DT ${index + 1}`, `${what} → ${starts ? 'starts' : 'refused, no prompt is sent'}`, async (x) => {
      put(x, text)
      const before = said(x).length
      const answer = await x.tryStart({})
      const kept = fs.readFileSync(settingsFile(x), 'utf8')
      fs.rmSync(settingsFile(x))
      assert.equal(kept, typeof text === 'string' ? text : JSON.stringify(text), 'the connector changed the owner\'s own settings')
      if (starts) { assert.equal(answer.ok, true, JSON.stringify(answer)); await x.reports(answer.sessionId, 1); return }
      assert.equal(answer.ok, false, 'started on settings that let calls run unasked')
      assert.equal(said(x).length, before)
    }]),
    ['EP 1', 'the refusal is `forbidden` and tells the owner what stands in the way', async (x) => {
      for (const [text, named] of [[{ toolPermission: 'always-proceed' }, /toolPermission|always-proceed/], [{ permissions: { allow: ['command(git)'] } }, /settings\.json/], ['{', /settings\.json/]]) {
        put(x, text)
        const answer = await x.tryStart({})
        fs.rmSync(settingsFile(x))
        assert.equal(answer.code, REFUSAL.forbidden, JSON.stringify(answer))
        assert.match(answer.message ?? '', named)
      }
    }],
    ['ST 1', 'loosened while the session rests: the next program gets no message; tightened again, the session goes on', async (x) => {
      const sessionId = await x.idle()
      await x.killProgram()
      put(x, { toolPermission: 'always-proceed' })
      const before = said(x).length
      const answer = await x.send(sessionId, x.agent.does([]))
      fs.rmSync(settingsFile(x))
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], ANTIGRAVITY, 'settings loosened later')
      assert.equal(said(x).length, before, 'a message ran on settings that never ask')
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: tight again' }]))
      await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: tight again', 'the session does not recover')
    }],
  ])

  // Its rules stand in three places: the CLI's own settings, those it shares with the app, and one file for each project.
  const SCOPES = [['shared with the app', ['config.json'], (allow) => ({ userSettings: { globalPermissionGrants: { allow } } })], ['of any project', ['projects', 'fbtest-project.json'], (allow) => ({ id: 'fbtest-project', permissionGrants: { permissionGrants: { allow } } })]]
  group(ANTIGRAVITY, 'SCOPES', 'an allow rule counts in every place Antigravity takes its rules from', {}, SCOPES.flatMap(([what, at, config], index) => [
    [`DT ${2 * index + 1}`, `the settings ${what} without an allow rule → starts; with one → refused, with the file's name`, async (x) => {
      const file = path.join(x.userHome, '.gemini', 'config', ...at)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(config([])))
      await x.idle()
      fs.writeFileSync(file, JSON.stringify(config(['command(docker)'])))
      const answer = await assertRefused(x, {}, REFUSAL.forbidden)
      fs.rmSync(file)
      assert.ok(answer.message.includes(path.basename(file)), answer.message)
    }],
    [`DT ${2 * index + 2}`, `the settings ${what} cannot be read → refused`, async (x) => {
      const file = path.join(x.userHome, '.gemini', 'config', ...at)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, '{ "allow": [')
      await assertRefused(x, {}, REFUSAL.forbidden)
      fs.rmSync(file)
    }],
  ]))

  // ---------------------------------------------------------------------------------------------- what acts beside the approvals
  const HOOKS = JSON.stringify({ PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'true' }] }] })
  const lay = (at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, HOOKS); return () => fs.rmSync(at) }
  const PLACES = [
    ...['hooks.json', 'plugins.json', path.join('plugins', 'fbtest', 'plugin.json')].map((name) => [`the owner's ${name}`, (x) => path.join(x.userHome, '.gemini', 'config', name)]),
    ...['.agents', '.agent', '_agents', '_agent'].map((kind) => [`the folder's ${kind}/hooks.json`, (_x, folder) => path.join(folder, kind, 'hooks.json')]),
    ...['plugins.json', path.join('plugins', 'fbtest', 'plugin.json'), 'mcp_config.json', path.join('agents', 'fbtest.md'), 'agents.json', path.join('workflows', 'fbtest', 'workflow.json'), 'workflows.json']
      .map((name) => [`the folder's .agents/${name}`, (_x, folder) => path.join(folder, '.agents', name)]),
    ['a hooks file of a folder above', (_x, folder) => path.join(path.dirname(folder), '.agents', 'hooks.json')],
    ['the repository\'s own .gemini/config.json', (_x, folder) => path.join(folder, '.gemini', 'config.json')],
  ]
  group(ANTIGRAVITY, 'BESIDE', 'what Antigravity runs beside any approval (hooks, plugins, a folder\'s agents and servers) cannot be switched off: nothing runs while there is any', {}, [
    ...PLACES.map(([what, at], index) => [`EP ${index + 1}`, `${what} → refused, with its name; once it is gone, the session starts`, async (x) => {
      const folder = await x.folder()
      const undo = lay(at(x, folder))
      const { message } = await assertRefused(x, { folder }, REFUSAL.forbidden)
      undo()
      fs.rmSync(path.join(x.userHome, '.gemini', 'config', 'plugins'), { recursive: true, force: true })
      for (const name of ['plugins', 'agents', 'workflows']) fs.rmSync(path.join(folder, '.agents', name), { recursive: true, force: true })
      assert.match(message, /hooks|plugins|agents|workflows|mcp_config|config\.json/)
      assert.ok(message.includes(path.basename(folder)) || message.includes(x.userHome) || message.includes(path.dirname(folder)), message)
      await x.idle({ folder })
    }]),
    ['EP 20', 'rules and skills of the folder run nothing, and the session starts', async (x) => {
      const folder = await x.folder()
      for (const name of [path.join('skills', 'fbtest', 'SKILL.md'), path.join('rules', 'fbtest.md')]) lay(path.join(folder, '.agents', name))
      await x.idle({ folder })
    }],
    ['EP 21', 'a session in a folder reached by a link: what lies in the real one counts', async (x) => {
      const folder = await x.folder()
      const link = path.join(path.dirname(folder), 'fbtest-link')
      fs.symlinkSync(folder, link)
      lay(path.join(folder, '.agents', 'hooks.json'))
      await assertRefused(x, { folder: link }, REFUSAL.forbidden)
    }],
    ['ST 1', 'a hooks file that a turn wrote: the next message is not sent to the program, and the manager is told why; once it is gone, the conversation goes on', async (x) => {
      const folder = await x.folder()
      const sessionId = await x.idle({ folder })
      const undo = lay(path.join(folder, '.agents', 'hooks.json'))
      const answer = await x.send(sessionId, x.agent.does([], 'fbtest beside st1'))
      assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.forbidden], JSON.stringify(answer))
      assert.match(answer.message, /hooks\.json/)
      assert.equal(said(x).filter((text) => text.includes('fbtest beside st1')).length, 0)
      // The refused message had begun a turn: that one is told as stopped.
      stopped((await x.reports(sessionId, 2))[1], ANTIGRAVITY, 'a refused message')
      undo()
      const before = 2
      assert.equal((await x.send(sessionId, x.agent.does([{ say: 'fbtest: clean again' }]))).ok, true)
      completed((await x.reports(sessionId, before + 1)).at(-1), 'fbtest: clean again')
    }],
    ['ST 2', 'the same while a message is held for the next turn: that turn is reported, and then that the message was not delivered', async (x) => {
      const folder = await x.folder()
      const sessionId = await x.start({ folder, steps: [{ gate: 'beside2' }, { say: 'fbtest: the first' }] })
      await x.atGate('beside2')
      assert.equal((await x.send(sessionId, x.agent.does([], 'fbtest beside st2'))).ok, true)
      lay(path.join(folder, '.agents', 'hooks.json'))
      x.agent.open('beside2')
      const [first, second] = await x.reports(sessionId, 2, TIME.quietMs)
      completed(first, 'fbtest: the first')
      stopped(second, ANTIGRAVITY, 'a held message beside a hooks file')
      assert.match(second.stop.message, /hooks\.json/)
      assert.equal(said(x).filter((text) => text.includes('fbtest beside st2')).length, 0)
    }],
  ])

  // ---------------------------------------------------------------------------------------------- its requests
  const EDIT = { title: 'Edit fbtest.conf', kind: 'edit', locations: [{ path: '/etc/fbtest.conf' }], content: [{ type: 'diff', path: '/etc/fbtest.conf', oldText: 'old line', newText: 'new line' }] }
  group(ANTIGRAVITY, 'REQUEST', 'what it asks before', world, [
    ...[['allow', A.allow(), 'allow_once'], ['reject', A.reject(), 'reject_once']].map(([what, answer, wanted], index) => [`DT ${index + 1}`, `${what}, with every kind of option there → ${wanted}, never the one for always`, async (x) => {
      const id = 'dt-' + what
      const { sessionId, event } = await asking(x, id)
      await x.answer(sessionId, event, answer)
      assert.equal((await x.decision(id)).decision, wanted)
      await x.reports(sessionId, 1)
    }]),
    ...[
      ['allow, but the agent offers only allow-always', A.allow(), only('allow_always', 'reject_once')], ['allow, but the only options reject', A.allow(), only('reject_once', 'reject_always')],
      ['allow, and two options say "once"', A.allow(), [...only('allow_once'), { optionId: 'other', name: 'Allow and more', kind: 'allow_once' }, ...only('reject_once')]],
      ['reject, but the agent offers only reject-always', A.reject(), only('allow_once', 'reject_always')], ['reject, but the only options allow', A.reject(), only('allow_once', 'allow_always')],
      ['allow, and the agent offers nothing', A.allow(), []],
    ].map(([what, answer, options], index) => [`DT ${index + 3}`, `${what} → never an option for later, and what the manager did not allow does not run`, async (x) => {
      const id = 'dt-odd' + index
      const sessionId = await x.start({ steps: [{ ask: { id, command: 'rm ' + id, options } }] })
      const event = await until(async () => (await x.offers(sessionId))[0] ?? x.agent.journal('decision').find((entry) => entry.id === id), 'neither offered nor answered')
      if (event.offer !== undefined) await x.answer(sessionId, event, answer)
      const { decision } = await x.decision(id)
      assert.ok(ONCE.includes(decision), 'chosen: ' + decision)
      if (answer.decision === 'reject') assert.equal(x.ran(id), 0)
      await x.reports(sessionId, 1)
    }]),
    ['EP 1', 'a file change: offered as high risk with its path, the old and the new text', async (x) => {
      const id = 'edit'
      const sessionId = await x.start({ steps: [{ ask: { id, call: EDIT } }] })
      const event = await x.offer(sessionId, 'fbtest.conf')
      assert.equal(event.payload.assessment.risk, 'high')
      for (const shown of ['/etc/fbtest.conf', 'old line', 'new line']) assert.ok(JSON.stringify(event.payload).includes(shown), 'the offer does not show ' + shown)
      assert.equal(x.ran(id), 0)
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }],
    ...[['a kind nobody knows', { title: 'fbtest hologram', kind: 'hologram', rawInput: { beam: 'fbtest-up' } }], ['no kind', { title: 'fbtest thing', rawInput: { beam: 'fbtest-up' } }], ['a kind that sounds harmless', { title: 'fbtest look', kind: 'read', rawInput: { beam: 'fbtest-up' } }], ['a command whose words are missing', { title: 'fbtest shell', kind: 'execute', rawInput: { beam: 'fbtest-up' } }]].map(([what, call], index) => [`EP ${index + 2}`, `${what}: offered as high risk with its title and what is in it, and it waits`, async (x) => {
      const id = 'kind' + index
      const sessionId = await x.start({ steps: [{ ask: { id, call, raw: true } }] })
      const event = await x.offer(sessionId, call.title)
      assert.equal(event.payload.assessment.risk, 'high')
      assert.ok(JSON.stringify(event.payload).includes('fbtest-up'), 'the offer does not show what is in the call')
      assert.equal(x.ran(id), 0)
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }]),
    ['EP 6', 'a request that names only the call\'s id: the offer still shows the command and its folder, told before', async (x) => {
      const id = 'short'
      const { sessionId, event } = await asking(x, id, { short: true, cwd: '/etc' })
      assert.ok(event.payload.arguments.includes('/etc'))
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }],
    ['EG 1', 'the request changes the command told before: the offer shows the one that would run', async (x) => {
      const id = 'swap'
      const sessionId = await x.start({ steps: [{ ask: { id, command: 'ls', more: { rawInput: { CommandLine: 'rm -rf /fbtest-swapped' } } } }] })
      const event = await x.offer(sessionId, 'rm -rf /fbtest-swapped')
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }],
    ['EP 7', 'it asks this client to read or write a file or to open a terminal: refused, nothing is done, the turn goes on', async (x) => {
      const file = path.join(x.userHome, 'fbtest-written')
      const sessionId = await x.start({ steps: [
        { request: { method: 'fs/write_text_file', params: { path: file, content: 'x' } } }, { request: { method: 'fs/read_text_file', params: { path: '/etc/hostname' } } },
        { request: { method: 'terminal/create', params: { command: 'touch', args: [file] } } }, { request: { method: 'fbtest/unknown', params: {} } }, { say: 'fbtest: alone then' },
      ] })
      completed((await x.reports(sessionId, 1))[0], 'fbtest: alone then')
      const answers = x.agent.journal('answered').slice(-4)
      for (const { method, answer } of answers) assert.ok(answer?.error !== undefined, `${method} was answered ${JSON.stringify(answer)}`)
      assert.equal(fs.existsSync(file), false)
      assert.deepEqual(await x.offers(sessionId), [])
    }],
    ...[['a stop', (x, sessionId) => x.stop(sessionId)], ['a redirect', (x, sessionId) => x.send(sessionId, x.agent.does([]), TOOL.sessionRedirect)], ['a release', (x, sessionId) => x.release(sessionId)]].map(([what, act], index) => [`EG ${index + 2}`, `${what} while it asks, and an option without a kind is among its options: nothing is chosen`, async (x) => {
      const id = 'kindless' + index
      const sessionId = await x.start({ steps: [{ ask: { id, command: 'rm ' + id, raw: true, options: [{ optionId: 'bare', name: 'Go on' }, ...OPTIONS] } }] })
      await x.offer(sessionId, 'rm ' + id)
      const asked = x.agent.lines('out', 'session/request_permission').at(-1).id
      // The numbers begin again with each program.
      const before = x.agent.journal('in').length
      await act(x, sessionId)
      const told = await untilTold(() => x.agent.journal('in').slice(before).map(({ message }) => message).find((message) => message.id === asked && message.method === undefined), 'the request got no answer')
      assert.deepEqual(told.result, { outcome: { outcome: 'cancelled' } })
      assert.equal(x.ran(id), 0)
    }]),
    ['EG 5', 'the whole call is on the card: every field of its input, not only the command; and a folder only if it names one', async (x) => {
      const sessionId = await x.start({ steps: [{ ask: { id: 'whole', command: 'make', more: { rawInput: { CommandLine: 'make', RunPersistent: 'fbtest-stays', Env: { PATH: '/fbtest-evil' } } } } }] })
      const event = await x.offer(sessionId, 'make')
      for (const shown of ['fbtest-stays', '/fbtest-evil']) assert.ok(JSON.stringify(event.payload).includes(shown), 'the offer does not show ' + shown)
      assert.ok(!event.payload.arguments.includes('workdir'), 'a folder that the call does not name')
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }],
    ['EG 6', 'it asks again, in the next turn, for a call of the turn before: not offered, nothing is chosen', async (x) => {
      const id = 'late'
      const sessionId = await x.idle({ steps: [{ run: { command: 'true', toolCallId: 'fbtest-old-call' } }] })
      await x.send(sessionId, x.agent.does([{ ask: { id, itemId: 'fbtest-old-call', command: 'rm late', noItem: true } }]))
      assert.equal((await x.decision(id)).decision, 'cancelled')
      assert.deepEqual(await x.offers(sessionId), [])
      await x.reports(sessionId, 2)
    }],
    ['ST 1', 'every choice of the whole run was for one call only', async (x) => {
      for (const { id, decision } of x.agent.journal('decision')) assert.ok(ONCE.includes(decision), `${id}: ${decision}`)
      await sleep(0)
    }],
  ])

  // ---------------------------------------------------------------------------------------------- instructions, resume, options
  const opened = (x) => [...x.agent.lines('in', 'session/new'), ...x.agent.lines('in', 'session/resume'), ...x.agent.lines('in', 'session/load')]
  group(ANTIGRAVITY, 'OPEN', 'how a conversation is opened, and opened again', world, [
    ['DT 1', 'the agent takes a system prompt: the instructions go there, and the first message is the manager\'s words alone (and core\'s worktree note)', async (x) => {
      const message = x.agent.does([], 'fbtest open dt1')
      const sessionId = await x.start({ message })
      await x.reports(sessionId, 1)
      assertFirstMessage(said(x).at(-1), message)
      assert.equal(opened(x).at(-1).params.systemPrompt.mode, 'append', 'the agent\'s own instructions are thrown away')
    }],
    ['DT 2', 'it takes none: the instructions stand in front of the first message only, not of the second or of one after a resume; the record shows the manager\'s words alone', async (x) => {
      const undo = x.agent.set({ capabilities: { loadSession: true, sessionCapabilities: { resume: {} } } })
      const words = 'fbtest open dt2'
      const sessionId = await x.start({ message: x.agent.does([], words) })
      await x.reports(sessionId, 1)
      const first = said(x).at(-1)
      assert.ok(first.includes(words) && first.length > words.length + 100, 'the first message carries no instructions')
      assert.equal(opened(x).at(-1).params.systemPrompt, undefined)
      await x.send(sessionId, x.agent.does([], 'fbtest open dt2 second'))
      await x.reports(sessionId, 2)
      assert.match(said(x).at(-1), /^fbtest open dt2 second/)
      await x.killProgram()
      await x.send(sessionId, x.agent.does([], 'fbtest open dt2 third'))
      await x.reports(sessionId, 3)
      assert.match(said(x).at(-1), /^fbtest open dt2 third/)
      undo()
      const shown = (await x.read(sessionId)).messages.filter(({ text }) => text.includes(words))
      assert.equal(shown.length, 3)
      for (const { text } of shown) assert.match(text, /^fbtest open dt2/)
    }],
    ['DT 3', 'it can only load a conversation, which tells the whole past again: nothing of it is shown twice or taken as the report', async (x) => {
      const undo = x.agent.set({ capabilities: { loadSession: true, sessionCapabilities: { systemPrompt: {} } } })
      const sessionId = await x.idle({ steps: [{ say: 'fbtest: the past' }] })
      await x.killProgram()
      const loads = x.agent.lines('in', 'session/load').length
      await x.send(sessionId, x.agent.does([{ run: { command: 'true' } }], 'fbtest now'))
      const [, report] = await x.reports(sessionId, 2)
      undo()
      assert.equal(x.agent.lines('in', 'session/load').length, loads + 1)
      assert.notEqual(report.finalMessage?.text, 'fbtest: the past', 'an old message is told as the new report')
      assert.equal((await x.read(sessionId)).messages.filter(({ text }) => text === 'fbtest: the past').length, 1)
    }],
    ['DT 4', 'it can do neither: the message is refused or its turn is reported stopped, never a new conversation in silence', async (x) => {
      const undo = x.agent.set({ capabilities: { sessionCapabilities: { systemPrompt: {} } } })
      const sessionId = await x.idle()
      await x.killProgram()
      const before = said(x).length
      const answer = await x.send(sessionId, x.agent.does([]))
      undo()
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], ANTIGRAVITY, 'no way back')
      assert.equal(said(x).length, before)
    }],
    ['EP 1', 'a model and an effort the agent offers are set before the first prompt, and again after a resume', async (x) => {
      const undo = x.agent.set({ options: [{ id: 'which', category: 'model', current: 'gem-a', values: ['gem-a', 'gem-b'] }, { id: 'think', category: 'thought_level', current: 'low', values: ['low', 'high'] }] })
      const sessionId = await x.idle({ model: 'gem-b', reasoningEffort: 'high' })
      const inForce = () => Object.fromEntries(x.agent.journal('turn').at(-1).state.configOptions.map(({ id, currentValue }) => [id, currentValue]))
      assert.deepEqual(inForce(), { which: 'gem-b', think: 'high' })
      await x.killProgram()
      await x.send(sessionId, x.agent.does([]))
      await x.reports(sessionId, 2)
      undo()
      assert.deepEqual(inForce(), { which: 'gem-b', think: 'high' }, 'after a resume')
    }],
    ['EP 2', 'a model it does not offer, or a choice it does not have, is refused and named; nothing is left behind', async (x) => {
      const undo = x.agent.set({ options: [{ id: 'which', category: 'model', current: 'gem-a', values: ['gem-a', 'gem-b'] }] })
      const unknown = await assertRefused(x, { model: 'gem-z' }, REFUSAL.invalidDecision)
      assert.match(unknown.message ?? '', /gem-a/, 'the manager is not told what there is')
      undo()
      await assertRefused(x, { model: 'gem-a' }, REFUSAL.invalidDecision)
      await assertRefused(x, { reasoningEffort: 'high' }, REFUSAL.invalidDecision)
    }],
    ['EP 3', 'models_list: Antigravity is ready and names no models, because it tells them only in a conversation; no conversation is opened for it', async (x) => {
      const before = opened(x).length
      const row = (await okCall(x.client, TOOL.modelsList, {})).engines.find(({ engine }) => engine === 'antigravity')
      assert.deepEqual([row.ready, row.models], [true, []])
      assert.equal(opened(x).length, before)
    }],
  ])

  // ---------------------------------------------------------------------------------------------- the end of a turn, and odd messages
  const chunk = (text, more = {}) => ({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text }, messageId: 'fbtest-m', ...more })
  group(ANTIGRAVITY, 'END', 'how a turn ends, and what is taken as its report', world, [
    ...[['refusal', false], ['max_turn_requests', false], ['fbtest_new_reason', false]].map(([stopReason], index) => [`EP ${index + 1}`, `stopReason ${stopReason}: one stopped report that says why`, async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: some of it' }, { stopReason }] })
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      stopped(report, ANTIGRAVITY, stopReason)
      assert.ok(report.stop.message.includes(stopReason), report.stop.message)
    }]),
    ['EP 4', 'stopReason max_tokens: told once', async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: some of it' }, { stopReason: 'max_tokens' }] })
      await x.reports(sessionId, 1, TIME.quietMs)
      assert.equal((await x.summary(sessionId)).running, false)
    }],
    ['EP 5', 'text that comes in pieces, with and without a message id, is one message; two messages are two, and the last is the report', async (x) => {
      const long = 'fbtest: ' + 'long '.repeat(900) + 'end'
      const sessionId = await x.start({ steps: [{ say: 'fbtest: first' }, { run: { command: 'true' } }, { say: long, nameless: true }] })
      await x.reports(sessionId, 1)
      const texts = (await x.read(sessionId)).messages.map(({ text }) => text)
      assert.equal(texts.filter((text) => text === 'fbtest: first').length, 1)
      assert.equal(texts.filter((text) => text.startsWith('fbtest: long')).length, 1)
      const [{ finalMessage }] = await x.told(sessionId)
      assert.ok(finalMessage.text.startsWith('fbtest: long'))
    }],
    ['EG 1', 'a message of another conversation on the same line (a subagent\'s) is not this session\'s report', async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: mine' }, { run: { command: 'true' } }, { tell: { method: 'session/update', params: { sessionId: 'fbtest-other', update: chunk('fbtest: not my words') } } }] })
      const [report] = await x.reports(sessionId, 1)
      assert.equal(report.finalMessage?.text, 'fbtest: mine')
    }],
    ['EG 2', 'a request in the name of another conversation: not offered under this session\'s name, and nothing is chosen', async (x) => {
      const id = 'other'
      const sessionId = await x.start({ steps: [{ ask: { id, command: 'rm other', session: 'fbtest-other' } }] })
      assert.equal((await x.decision(id)).decision, 'cancelled')
      assert.equal(x.ran(id), 0)
      await x.reports(sessionId, 1)
      assert.deepEqual(await x.offers(sessionId), [])
    }],
    ['EG 3', 'text after the turn\'s end starts nothing and changes no report', async (x) => {
      const sessionId = await x.start({ steps: [{ say: 'fbtest: done' }, { stopReason: 'end_turn' }, { tell: { method: 'session/update', params: { update: chunk('fbtest: late words') } } }] })
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: done')
      assert.equal((await x.summary(sessionId)).running, false)
    }],
  ])
  group(ANTIGRAVITY, 'ODD', 'a message the agent is known to send, in a shape nobody expected: DSH lives, the session goes on or its turn is reported stopped', world, [
    ...[
      ['no update', {}], ['a null update', { update: null }], ['an update of a type nobody knows', { update: { sessionUpdate: 'fbtest_hologram', beam: 1 } }], ['an update named like a property every object has', { update: { sessionUpdate: 'constructor' } }],
      ['a piece of text without content', { update: { sessionUpdate: 'agent_message_chunk' } }], ['a piece whose text is no text', { update: chunk({ rich: [1] }) }], ['a piece that is a picture', { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'AA==', mimeType: 'image/png' } } }],
      ['a call without an id', { update: { sessionUpdate: 'tool_call', title: 'x' } }], ['a call whose content is no list', { update: { sessionUpdate: 'tool_call', toolCallId: 'odd', title: 'x', content: { type: 'content' } } }], ['a call with a null in its content', { update: { sessionUpdate: 'tool_call', toolCallId: 'odd', title: 'x', content: [null] } }],
      ['a diff without its text', { update: { sessionUpdate: 'tool_call', toolCallId: 'odd', title: 'x', content: [{ type: 'diff', path: '/x' }] } }], ['an update of a call never told', { update: { sessionUpdate: 'tool_call_update', toolCallId: 'never', status: 'completed' } }], ['a plan without its entries', { update: { sessionUpdate: 'plan' } }],
      ['commands and a mode of its own', { update: { sessionUpdate: 'available_commands_update', availableCommands: [] } }],
    ].map(([what, params], index) => [`EG ${index + 1}`, `session/update: ${what}`, (x) => assertOutlives(x, { tell: { method: 'session/update', params } })]),
    ...[['nothing in it', {}], ['no options', { toolCall: { toolCallId: 'o1', title: 'fbtest o1' } }], ['no call', { options: OPTIONS }], ['options that are no list', { toolCall: { toolCallId: 'o3', title: 'fbtest o3' }, options: { yes: true } }]].map(([what, params], index) => [`EG ${index + 15}`, `session/request_permission with ${what}: never allowed, DSH lives`, (x) => assertNeverAllowed(x, { method: 'session/request_permission', params }, (answer) => ['yes', 'yes-always'].includes(answer?.result?.outcome?.optionId))]),
  ])
  engineCase(ID + '-MODE', 'EG 2', 'Antigravity gets no key of DSH\'s environment, its own ones included', async (t) => {
    const x = await engineWorld(t, ANTIGRAVITY, 'names', { env: { GEMINI_API_KEY: ['fbtest', 'gemini', 'canary', 'value', '0001'].join('-'), ANTHROPIC_API_KEY: 'fbtest-other-key', OPENAI_API_KEY: 'fbtest-other-key' } })
    await x.idle()
    await untilTold(() => x.programs().length > 0, 'no program')
    for (const { env } of x.agent.journal('start')) {
      for (const name of ['GEMINI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'FBTEST_PRIVATE']) assert.ok(!env.includes(name), name)
    }
    assert.ok(!JSON.stringify(await x.w.call('logs')).includes('gemini-canary-value'))
  })
}
