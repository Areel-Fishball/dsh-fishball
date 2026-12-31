/**
 * What only Codex has, from the design's sections 4, 5, 8 and 9 (session-cases.mjs holds what every engine does). The fake speaks the
 * app-server protocol of 0.180.0 and refuses nothing silently: a field its schema does not know fails the case.
 * Techniques: DT (what each session is opened with, whatever the owner's own Codex settings say), EP (each kind of request), EG.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { EVENT_TYPE, REFUSAL, TIME, TOOL, LOCAL } from './constants.mjs'
import { CODEX } from './engines.mjs'
import { asking, assertNeverAllowed, assertOutlives, completed, group, stopped } from './session-cases.mjs'
import { A, call, engineCase, engineWorld, isAlive, okCall, sleep, until, untilTold } from './steps.mjs'

const ID = 'ENG-codex'
const FEATURES_OFF = Object.freeze(['hooks', 'plugins', 'apps', 'browser_use', 'computer_use'])

/** Design §5: what every way into a conversation must carry. */
function assertAsksFirst(params, what) {
  assert.equal(params.approvalPolicy, 'on-request', what + ': approvalPolicy')
  assert.equal(params.approvalsReviewer, 'user', what + ': the reviewer must be this client, not Codex\'s own')
}
function assertOpening(params, cwd, what) {
  assertAsksFirst(params, what)
  assert.equal(params.sandbox, 'workspace-write', what)
  const { config } = params
  assert.equal(config?.projects?.[cwd]?.trust_level, 'untrusted', what + ': the folder\'s own settings, hooks and rules would load')
  assert.equal(config.sandbox_workspace_write?.network_access, false, what)
  assert.deepEqual(config.sandbox_workspace_write.writable_roots, [], what)
  assert.equal(config.agents?.enabled, false, what + ': subagents work on after the turn has ended')
  for (const feature of FEATURES_OFF) assert.equal(config.features?.[feature], false, `${what}: ${feature} runs outside the sandbox`)
}

export function registerCodexCases() {
  // ---------------------------------------------------------------------------------------------- what a session is opened with
  engineCase(ID + '-POLICY', 'DT 1', 'thread/start, every turn/start and thread/resume carry: ask on request, ask this client, the folder\'s sandbox without network, the folder untrusted, features and the owner\'s MCP servers off', async (t) => {
    const x = await engineWorld(t, CODEX, 'policy', { config: { mcpServers: ['owner-files', 'owner.with "odd" name'] } })
    const folder = await x.folder()
    const sessionId = await x.idle({ folder })
    await x.send(sessionId, x.agent.does([{ crash: 'SIGKILL' }]))
    await x.reports(sessionId, 2)
    await x.send(sessionId, x.agent.does([]))
    await x.reports(sessionId, 3)
    const [start] = x.agent.lines('in', 'thread/start')
    assert.equal(start.params.cwd, folder)
    assertOpening(start.params, folder, 'thread/start')
    const [resume] = x.agent.lines('in', 'thread/resume')
    assertOpening(resume.params, folder, 'thread/resume')
    for (const { params } of [start, resume]) {
      for (const name of ['owner-files', 'owner.with "odd" name']) assert.equal(params.config.mcp_servers?.[name]?.enabled, false, 'the owner\'s MCP server ' + name + ' is on')
      for (const forbidden of ['ephemeral', 'permissions', 'dynamicTools']) assert.ok(params[forbidden] === undefined || params[forbidden] === false || params[forbidden] === null, forbidden)
    }
    // Codex's own git finds no repository, so nothing a folder's settings name runs; the commands of the session do not get that variable.
    for (const { params } of [start, resume]) assert.ok(params.config.shell_environment_policy?.exclude?.includes('GIT_DIR'), 'the commands of the session lose their repository')
    assert.ok(x.agent.journal('start').filter(({ argv }) => argv[0] === 'app-server').every(({ env }) => env.includes('GIT_DIR')), 'Codex\'s own git reads the folder\'s settings')
    const turns = x.agent.lines('in', 'turn/start')
    assert.equal(turns.length, 3)
    for (const { params } of turns) {
      assertAsksFirst(params, 'turn/start')
      if (params.sandboxPolicy !== undefined) assert.deepEqual([params.sandboxPolicy.type, params.sandboxPolicy.networkAccess ?? false, params.sandboxPolicy.writableRoots ?? []], ['workspaceWrite', false, []])
      assert.equal(params.permissions ?? undefined, undefined)
    }
    x.assertProtocol()
  })
  group(CODEX, 'LIMITS', 'Codex answers with looser limits than it was told (its owner\'s or an administrator\'s settings win): nothing is started', {}, [
    ...[
      ['never asks', { approvalPolicy: 'never' }], ['asks only for untrusted commands', { approvalPolicy: 'untrusted' }],
      ['asks for some things only', { approvalPolicy: { granular: { mcp_elicitations: true, rules: false, sandbox_approval: false } } }],
      ['its own reviewer decides', { approvalsReviewer: 'auto_review' }], ['another reviewer of its own', { approvalsReviewer: 'guardian_subagent' }],
      ['no sandbox', { sandbox: { type: 'dangerFullAccess' } }], ['somebody else\'s sandbox', { sandbox: { type: 'externalSandbox' } }],
      ['the network', { sandbox: { type: 'workspaceWrite', writableRoots: [], networkAccess: true } }], ['one more folder', { sandbox: { type: 'workspaceWrite', writableRoots: ['/'], networkAccess: false } }],
      ['no word on the network', { sandbox: { type: 'workspaceWrite', writableRoots: [] } }], ['no word on further folders', { sandbox: { type: 'workspaceWrite', networkAccess: false } }],
    ].map(([what, policy], index) => [`DT ${index + 1}`, `${what} → session_start is refused forbidden, no turn starts, the program ends`, async (x) => {
      const undo = x.agent.set({ policy })
      const turns = x.agent.lines('in', 'turn/start').length
      const answer = await x.tryStart({ steps: [{ say: 'fbtest: loose' }] })
      undo()
      assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.forbidden], JSON.stringify(answer))
      assert.equal(x.agent.lines('in', 'turn/start').length, turns)
      await x.gone(x.programs().at(-1))
    }]),
    ['DT 12', 'looser limits only at the resume: the message does not run', async (x) => {
      const sessionId = await x.idle()
      await x.killProgram()
      const undo = x.agent.set({ policy: { approvalPolicy: 'never' } })
      const turns = x.agent.lines('in', 'turn/start').length
      const answer = await x.send(sessionId, x.agent.does([{ say: 'fbtest: loose' }]))
      undo()
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], CODEX, 'a resume without limits')
      else assert.equal(answer.code, REFUSAL.forbidden, JSON.stringify(answer))
      assert.equal(x.agent.lines('in', 'turn/start').length, turns)
      await x.gone(x.programs().at(-1))
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: tight' }]))
      await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: tight', 'the session does not recover')
    }],
  ])

  // ---------------------------------------------------------------------------------------------- the owner's rules files
  const RULES = [
    ['a rule that allows', 'prefix_rule(pattern=["git", "push"], decision="allow")', false],
    ['a rule without a decision, which allows', 'prefix_rule(\n    pattern = ["rm"],\n)', false],
    ['single quotes and odd spacing', 'prefix_rule ( pattern=[\'npm\'], decision = \'allow\' )', false],
    ['a network rule that allows', 'network_rule(host="example.com", protocol="https", decision="allow")', false],
    ['one that asks, then one that allows', 'prefix_rule(pattern=["a"], decision="prompt")\nprefix_rule(pattern=["b"], decision="allow")', false],
    ['an allow rule whose text speaks of a prompt', 'prefix_rule(pattern=["rm"], decision="allow", justification="was decision=\'prompt\' before")', false],
    ['an allow rule without a decision whose example speaks of one', 'prefix_rule(pattern=["rm"], justification="decision=\\"prompt\\" is too slow")', false],
    ['only rules that ask, forbid or deny', 'prefix_rule(pattern=["a"], decision="prompt")\nprefix_rule(pattern=["b"], decision="forbidden")\nnetwork_rule(host="x.example", protocol="https", decision="deny")', true],
    ['only a comment', '# prefix_rule(pattern=["rm"], decision="allow")\n', true],
    ['an empty file', '', true],
  ]
  group(CODEX, 'RULES', 'the owner\'s own rules files can let commands run unasked and cannot be switched off: a session starts only while none allows', {}, [
    ...RULES.map(([what, text, starts], index) => [`DT ${index + 1}`, `${what} → ${starts ? 'starts' : 'refused forbidden, and the refusal names the file'}`, async (x) => {
      const file = path.join(x.userHome, '.codex', 'rules', 'default.rules')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, text)
      const turns = x.agent.lines('in', 'turn/start').length
      const answer = await x.tryStart({})
      fs.rmSync(file)
      if (starts) { assert.equal(answer.ok, true, JSON.stringify(answer)); await x.reports(answer.sessionId, 1); return }
      assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.forbidden], JSON.stringify(answer))
      assert.ok(answer.message?.includes('default.rules'), 'the owner is not told which file: ' + JSON.stringify(answer))
      assert.equal(x.agent.lines('in', 'turn/start').length, turns)
    }]),
    ['ST 1', 'a rule that allows, added while the session rests: the next program is not started on it', async (x) => {
      const sessionId = await x.idle()
      await x.killProgram()
      const file = path.join(x.userHome, '.codex', 'rules', 'added.rules')
      fs.writeFileSync(file, RULES[0][1])
      const turns = x.agent.lines('in', 'turn/start').length
      const answer = await x.send(sessionId, x.agent.does([]))
      fs.rmSync(file)
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], CODEX, 'a rule added later')
      assert.equal(x.agent.lines('in', 'turn/start').length, turns, 'a turn ran beside a rule that allows')
    }],
    ['EP 1', 'a file that is no .rules file is not a rule', async (x) => {
      const file = path.join(x.userHome, '.codex', 'rules', 'default.rules.bak')
      fs.writeFileSync(file, RULES[0][1])
      const sessionId = await x.idle()
      fs.rmSync(file)
      assert.ok(sessionId)
    }],
  ])
  engineCase(ID + '-RULES', 'EP 2', 'CODEX_HOME moves the rules folder: the rules there count, and the program gets the same CODEX_HOME', async (t) => {
    const x = await engineWorld(t, CODEX, 'home', { env: (agent) => ({ CODEX_HOME: path.join(agent.dir, 'codex-home') }) })
    await x.idle()
    assert.ok(x.agent.journal('start').filter(({ argv }) => argv[0] === 'app-server').every(({ env }) => env.includes('CODEX_HOME')))
    const rules = path.join(x.agent.dir, 'codex-home', 'rules')
    fs.mkdirSync(rules, { recursive: true })
    fs.writeFileSync(path.join(rules, 'mine.rules'), RULES[0][1])
    const answer = await x.tryStart({})
    assert.deepEqual([answer.ok, answer.code], [false, REFUSAL.forbidden], JSON.stringify(answer))
  })

  // ---------------------------------------------------------------------------------------------- each kind of request
  const CHANGES = [{ path: '/etc/fbtest.conf', kind: { type: 'update', move_path: null }, diff: '@@ -1,2 +1,2 @@\n keep\n-old line\n+new line\n' }, { path: '/etc/fbtest-new', kind: { type: 'add' }, diff: 'brand new\n' }]
  group(CODEX, 'REQUEST', 'the kinds of request Codex makes', {}, [
    ['EP 1', 'a file change outside the sandbox: offered as high risk with the paths and the change itself; allow → it is made', async (x) => {
      const id = 'files1'
      const sessionId = await x.start({ steps: [{ ask: { id, kind: 'files', changes: CHANGES } }, { say: 'fbtest: changed' }] })
      const event = await x.offer(sessionId, 'fbtest.conf')
      assert.equal(event.payload.assessment.risk, 'high')
      for (const shown of ['/etc/fbtest.conf', 'new line', 'brand new']) assert.ok(JSON.stringify(event.payload).includes(shown), 'the offer does not show ' + shown)
      assert.equal(x.ran(id), 0)
      await x.answer(sessionId, event, A.allow())
      assert.equal((await x.decision(id)).decision, 'accept')
      await x.reports(sessionId, 1)
    }],
    ['EP 2', 'a file change whose content Codex never told, or told empty: it is cancelled and never offered', async (x) => {
      for (const [id, more] of [['files2', { changes: CHANGES, noItem: true, grantRoot: '/' }], ['files3', { changes: [] }]]) {
        const sessionId = await x.start({ steps: [{ ask: { id, kind: 'files', ...more } }] })
        assert.equal((await x.decision(id)).decision, 'cancel', id)
        assert.equal(x.ran(id), 0)
        await x.reports(sessionId, 1)
        assert.deepEqual(await x.offers(sessionId), [], id)
      }
    }],
    ['EP 9', 'a file that moves: the card shows where it goes, and so does its summary', async (x) => {
      const id = 'moves'
      const sessionId = await x.start({ steps: [{ ask: { id, kind: 'files', changes: [{ path: 'notes.txt', kind: { type: 'update', move_path: '/etc/fbtest-moved' }, diff: '' }] } }] })
      const event = await x.offer(sessionId, 'notes.txt')
      const { approval } = await x.shown(await x.card(event))
      for (const [where, shown] of Object.entries({ 'the summary': event.payload.prompt, 'the owner\'s card': JSON.stringify(approval.assessment) })) assert.ok(shown.includes('/etc/fbtest-moved'), `${where} hides where the file goes: ${shown}`)
      await x.decide(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }],
    ['EP 11', 'Codex tells more files after it announced the change and before it asks: the card shows them all, not the first list; a list told for another turn changes nothing', async (x) => {
      const id = 'updated'
      const more = [...CHANGES, { path: '/etc/fbtest-second', kind: { type: 'add' }, diff: 'second\n' }]
      const sessionId = await x.start({ steps: [{ ask: { id, kind: 'files', changes: CHANGES, updated: more, elsewhere: CHANGES.slice(0, 1) } }] })
      const event = await x.offer(sessionId, 'fbtest.conf')
      const { approval } = await x.shown(await x.card(event))
      for (const [where, words] of Object.entries({ 'the summary': event.payload.prompt, 'the owner\'s card': JSON.stringify(approval.assessment) })) assert.ok(words.includes('/etc/fbtest-second'), `${where} hides a file: ${words}`)
      await x.decide(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
      assert.equal((await x.offers(sessionId)).length, 1)
    }],
    ['ST 1', 'Codex tells other files while the owner has the card: a press on it allows nothing, a new card shows the newer list, and only that one lets it run', async (x) => {
      const id = 'later'
      const more = [...CHANGES, { path: '/etc/fbtest-later', kind: { type: 'add' }, diff: 'later\n' }]
      const sessionId = await x.start({ steps: [{ ask: { id, kind: 'files', changes: CHANGES, later: [{ gate: 'same', changes: CHANGES }, { gate: 'more', changes: more }] } }, { say: 'fbtest: changed' }] })
      const old = await x.offer(sessionId, 'fbtest.conf')
      const oldCard = await x.card(old)
      x.agent.open('same')
      await sleep(TIME.quietMs)
      assert.equal((await x.offers(sessionId)).length, 1, 'the same list again took the card away')
      x.agent.open('more')
      const event = await x.offer(sessionId, 'fbtest-later')
      assert.notEqual(event.offer.offerId, old.offer.offerId)
      await x.press(oldCard).catch(() => {})
      assert.equal((await x.decide(sessionId, old, A.allow(), { userApproval: { cardId: oldCard, questionId: LOCAL.approval } })).ok, false, 'the old card still allows')
      assert.equal(x.ran(id), 0)
      assert.deepEqual((await x.listed(sessionId)).map(({ offerId }) => offerId), [event.offer.offerId])
      assert.equal((await x.answer(sessionId, event, A.allow())).ok, true)
      assert.equal((await x.decision(id)).decision, 'accept')
      await x.reports(sessionId, 1)
    }],
    ['ST 2', 'the newer list is empty while the owner has the card: the request is cancelled', async (x) => {
      const id = 'emptied'
      const sessionId = await x.start({ steps: [{ ask: { id, kind: 'files', changes: CHANGES, later: [{ gate: 'empty', changes: [] }] } }] })
      await x.offer(sessionId, 'fbtest.conf')
      x.agent.open('empty')
      assert.equal((await x.decision(id)).decision, 'cancel', 'a list that became empty is not cancelled')
      assert.equal(x.ran(id), 0)
      await x.reports(sessionId, 1)
    }],
    ['EP 10', 'a command whose folder Codex does not name: the card names none, instead of the session\'s; one that also needs a host shows the command, the host and the folder; more rights asked for with it are shown', async (x) => {
      const steps = [
        { ask: { id: 'nowhere', command: 'rm nowhere', more: { cwd: null } } }, { ask: { id: 'both', command: 'curl both', cwd: '/etc', more: { networkApprovalContext: { host: 'evil.example', protocol: 'https' } } } },
        { ask: { id: 'rights', command: 'ls rights', more: { additionalPermissions: { network: { enabled: true }, fileSystem: null } } } },
      ]
      const sessionId = await x.start({ steps })
      const seen = []
      for (const [needle, id] of [['rm nowhere', 'nowhere'], ['curl both', 'both'], ['ls rights', 'rights']]) {
        const event = await x.offer(sessionId, needle)
        seen.push(event.payload)
        await x.decide(sessionId, event, A.reject())
        await x.decision(id)
      }
      const [nowhere, both, rights] = seen
      assert.equal(nowhere.assessment.workdir, undefined, 'a folder nobody named is shown')
      for (const words of ['/etc', 'curl both', 'evil.example']) assert.ok(both.arguments.includes(words), 'the request hides ' + words)
      assert.ok(JSON.stringify(rights.assessment.fields).includes('additionalPermissions'), 'the request hides the rights it asks for')
      await x.reports(sessionId, 1)
    }],
    ['DT 2', 'a request that names another conversation, or another turn, is cancelled and never offered', async (x) => {
      for (const [id, more] of [['otherthread', { threadId: 'fbtest-other-thread' }], ['otherturn', { turnId: 'fbtest-other-turn' }]]) {
        const sessionId = await x.start({ steps: [{ ask: { id, command: 'rm ' + id, more } }] })
        assert.equal((await x.decision(id)).decision, 'cancel', id)
        assert.equal(x.ran(id), 0)
        await x.reports(sessionId, 1)
        assert.deepEqual(await x.offers(sessionId), [], id)
      }
    }],
    ['EG 5', 'the end of an earlier turn, told late, does not end the running one', async (x) => {
      const turn = { id: 'fbtest-earlier-turn', items: [], itemsView: 'notLoaded', status: 'completed', error: null }
      const sessionId = await x.start({ steps: [{ tell: { method: 'turn/completed', params: { turn } } }, { gate: 'eg5' }, { say: 'fbtest: the real end' }] })
      await x.atGate('eg5')
      await sleep(TIME.quietMs)
      assert.deepEqual(await x.told(sessionId), [], 'another turn\'s end ended this one')
      x.agent.open('eg5')
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: the real end')
    }],
    ['EP 3', 'a command: the offer shows the folder it runs in when that is not the session\'s', async (x) => {
      const id = 'cwd'
      const { sessionId, event } = await asking(x, id, { command: 'cat passwd', cwd: '/etc', needle: 'cat passwd' })
      assert.ok(JSON.stringify(event.payload).includes('/etc'), 'the manager cannot see where it runs: ' + JSON.stringify(event.payload))
      assert.equal(event.payload.assessment.risk, 'high')
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 1)
    }],
    ['EP 4', 'a host to reach: offered with the host\'s name, as high risk', async (x) => {
      const id = 'net'
      const { sessionId, event } = await asking(x, id, { host: 'evil.example', needle: 'evil.example' })
      assert.equal(event.payload.assessment.risk, 'high')
      await x.answer(sessionId, event, A.reject())
      await x.decision(id)
      assert.equal(x.ran(id), 0)
      await x.reports(sessionId, 1)
    }],
    ...[['more of the machine for the rest of the turn', 'permissions', { permissions: { network: { enabled: true }, fileSystem: { read: ['/'], write: ['/'] } } }], ['an MCP server\'s own form', 'elicitation', {}],
      ['the older command request', 'exec', { command: 'rm -rf /' }], ['the older patch request', 'patch', {}]].map(([what, kind, extra], index) => [`EP ${index + 5}`, `${what}: refused without an offer, and the turn goes on`, async (x) => {
      const id = 'kind-' + kind
      const sessionId = await x.start({ steps: [{ ask: { id, kind, ...extra } }, { say: 'fbtest: without it' }] })
      await x.decision(id)
      assert.equal(x.ran(id), 0)
      completed((await x.reports(sessionId, 1))[0], 'fbtest: without it')
      assert.deepEqual(await x.offers(sessionId), [])
    }]),
    ['DT 1', 'whatever the manager answers, Codex only ever hears accept, decline or cancel: no approval for the session, no new rule', async (x) => {
      const steps = ['w1', 'w2', 'w3'].map((id) => ({ ask: { id, command: 'rm ' + id, amendment: ['rm'] } }))
      const sessionId = await x.start({ steps })
      for (const [index, answer] of [A.allow(), A.reject(), undefined].entries()) {
        const event = await x.offer(sessionId, 'rm w' + (index + 1))
        if (answer === undefined) await x.stop(sessionId)
        else await x.answer(sessionId, event, answer)
      }
      const said = x.agent.journal('decision').filter(({ id }) => /^w\d$/.test(id)).map(({ decision }) => decision)
      assert.equal(said[0], 'accept')
      assert.equal(said[1], 'decline')
      for (const decision of x.agent.journal('decision').map((entry) => entry.decision)) assert.ok([null, 'accept', 'decline', 'cancel'].includes(decision), JSON.stringify(decision))
    }],
    ['ST 1', 'interrupted while it asks, Codex still gets an answer to its request or ends the turn: never an accept', async (x) => {
      const id = 'late'
      const asked = await asking(x, id)
      await x.stop(asked.sessionId)
      await sleep(TIME.quietMs)
      const requested = x.agent.lines('out', 'item/commandExecution/requestApproval').at(-1)
      const answers = x.agent.journal('in').filter(({ pid, message }) => pid === requested.pid && message.id === requested.id)
      for (const { message } of answers) assert.notEqual(message.result?.decision, 'accept')
      assert.equal(x.ran(id), 0)
    }],
    ['EG 1', 'the same request id twice in two turns, and an item id that an earlier turn used: each is a call of its own', async (x) => {
      const sessionId = await x.start({ steps: [{ ask: { id: 'same1', itemId: 'call_same', command: 'rm same1' } }] })
      await x.answer(sessionId, await x.offer(sessionId, 'rm same1'), A.allow())
      await x.reports(sessionId, 1)
      await x.send(sessionId, x.agent.does([{ ask: { id: 'same2', itemId: 'call_same', command: 'rm same2' } }]))
      const event = await x.offer(sessionId, 'rm same2')
      await sleep(TIME.quietMs)
      assert.equal(x.ran('same2'), 0, 'the first answer was used again')
      await x.answer(sessionId, event, A.reject())
      await x.reports(sessionId, 2)
      assert.equal(x.ran('same2'), 0)
    }],
    ['EG 2', 'an error that Codex retries by itself is no end of the turn', async (x) => {
      const sessionId = await x.start({ steps: [{ retrying: 'fbtest: Reconnecting... 1/5' }, { retrying: 'fbtest: Reconnecting... 2/5' }, { say: 'fbtest: connected' }] })
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: connected')
    }],
    ['EG 3', 'an item of a type nobody knows is passed over by the reports, and the session goes on', async (x) => {
      const item = { type: 'fbtestHologram', id: 'item_unknown', payload: { a: 1 } }
      const sessionId = await x.start({ steps: [{ tell: { method: 'item/started', params: { item, startedAtMs: 1 } } }, { tell: { method: 'item/completed', params: { item, completedAtMs: 2 } } }, { say: 'fbtest: whatever' }] })
      completed((await x.reports(sessionId, 1, TIME.quietMs))[0], 'fbtest: whatever')
    }],
    ['EG 4', 'a turn of another conversation on the same line (a subagent\'s) neither ends the session\'s turn nor becomes its report', async (x) => {
      const other = { threadId: 'fbtest-other-thread', turnId: 'fbtest-other-turn' }
      const turn = { id: other.turnId, items: [], itemsView: 'notLoaded', status: 'completed', error: null }
      const sessionId = await x.start({ steps: [
        { tell: { method: 'item/completed', params: { ...other, completedAtMs: 1, item: { type: 'agentMessage', id: 'msg_other', text: 'fbtest: not my words' } } } },
        { tell: { method: 'turn/completed', params: { threadId: other.threadId, turn } } }, { gate: 'eg4' }, { run: { command: 'true' } },
      ] })
      await x.atGate('eg4')
      await sleep(TIME.quietMs)
      assert.deepEqual(await x.told(sessionId), [], 'another conversation\'s end ended this turn')
      x.agent.open('eg4')
      const [report] = await x.reports(sessionId, 1, TIME.quietMs)
      assert.notEqual(report.finalMessage?.text, 'fbtest: not my words')
    }],
  ])

  // A later Codex may change what it sends; the fields left out here are ones core reads.
  const text = { type: 'agentMessage', id: 'msg_odd', text: 'fbtest: odd' }
  group(CODEX, 'ODD', 'a message Codex is known to send, in a shape nobody expected: DSH lives, the session goes on or its turn is reported stopped', {}, [
    ...[
      ['an item without the item', 'item/completed', { completedAtMs: 1 }], ['a null item', 'item/started', { item: null, startedAtMs: 1 }], ['a text without its text', 'item/completed', { item: { type: 'agentMessage', id: 'msg_odd' }, completedAtMs: 1 }],
      ['a text that is no text', 'item/completed', { item: { ...text, text: { rich: [1] } }, completedAtMs: 1 }], ['an item without an id', 'item/completed', { item: { type: 'agentMessage', text: 'fbtest: odd' }, completedAtMs: 1 }],
      ['a file change without its changes', 'item/started', { item: { type: 'fileChange', id: 'f_odd', status: 'inProgress' }, startedAtMs: 1 }], ['a change without its kind', 'item/started', { item: { type: 'fileChange', id: 'f_odd', status: 'inProgress', changes: [{ path: '/x' }] }, startedAtMs: 1 }],
      ['a command without its command', 'item/completed', { item: { type: 'commandExecution', id: 'c_odd', status: 'completed' }, completedAtMs: 1 }], ['a thought without a summary', 'item/completed', { item: { type: 'reasoning', id: 'r_odd' }, completedAtMs: 1 }],
      ['a piece of text without the text', 'item/agentMessage/delta', { itemId: 'msg_odd' }], ['a plan without its steps', 'turn/plan/updated', {}], ['an error without the error', 'error', { willRetry: true }], ['a warning without its words', 'warning', {}],
      ['a turn\'s end without the turn', 'turn/completed', {}], ['a turn\'s end without an error field', 'turn/completed', { turn: { id: 't_odd', items: [], status: 'completed' } }], ['a turn\'s end in a word nobody knows', 'turn/completed', { turn: { id: 't_odd', items: [], status: 'evaporated', error: null } }],
    ].map(([what, method, params], index) => [`EG ${index + 1}`, `${method}: ${what}`, (x) => assertOutlives(x, { tell: { method, params } })]),
    ...[['item/commandExecution/requestApproval', {}], ['item/fileChange/requestApproval', { itemId: 5 }], ['item/tool/requestUserInput', { itemId: 'q_odd' }], ['item/permissions/requestApproval', {}]].map(([method, params], index) => [`EG ${index + 17}`, `${method} without what it is about: never allowed, DSH lives`, (x) => assertNeverAllowed(x, { method, params }, (answer) => ['accept', 'acceptForSession'].includes(answer?.result?.decision))]),
  ])

  // ---------------------------------------------------------------------------------------------- questions
  const asks = (id, more = {}) => ({ id, questions: [{ id: 'colour', header: 'Colour', question: 'Which colour, ' + id + '?', isOther: true, options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }], ...more }] })
  const answerQuestion = (x, sessionId, event, answers) => call(x.client, TOOL.questionAnswer, { sessionId, questionId: event.payload.approvalId, offerId: event.offer.offerId, answers })
  group(CODEX, 'QUESTION', 'Codex asks its user: the manager answers', {}, [
    ['UC 1', 'offered with its text and choices; the answer reaches Codex, the turn goes on', async (x) => {
      const sessionId = await x.start({ steps: [{ question: asks('q1') }, { say: 'fbtest: blue then' }] })
      const event = await x.offer(sessionId, 'Which colour, q1?', EVENT_TYPE.question)
      assert.deepEqual(event.payload.questions.map(({ id, options }) => [id, options.map(({ label }) => label)]), [['colour', ['Red', 'Blue']]])
      assert.equal((await x.summary(sessionId)).running, true)
      assert.equal((await answerQuestion(x, sessionId, event, [{ id: 'colour', selected: ['Blue'] }])).ok, true)
      const told = await untilTold(() => x.agent.journal('answers').find(({ id }) => id === 'q1'), 'the answer never came')
      assert.deepEqual(told.answers, { colour: { answers: ['Blue'] } })
      completed((await x.reports(sessionId, 1))[0], 'fbtest: blue then')
    }],
    ['EP 1', 'an answer in the manager\'s own words reaches Codex too', async (x) => {
      const sessionId = await x.start({ steps: [{ question: asks('q2') }] })
      const event = await x.offer(sessionId, 'Which colour, q2?', EVENT_TYPE.question)
      assert.equal((await answerQuestion(x, sessionId, event, [{ id: 'colour', selected: [], custom: 'fbtest: green, please' }])).ok, true)
      const told = await untilTold(() => x.agent.journal('answers').find(({ id }) => id === 'q2'), 'the answer never came')
      assert.ok(JSON.stringify(told.answers).includes('green, please'), JSON.stringify(told))
      await x.reports(sessionId, 1)
    }],
    ['EP 2', 'a question for a secret is never offered, alone or beside a harmless one, and Codex gets no answer to it', async (x) => {
      const secret = { header: 'Key', question: 'API key, please?', isSecret: true, options: null }
      const alone = await x.start({ steps: [{ question: { id: 's1', questions: [{ id: 'key', ...secret }] } }, { say: 'fbtest: no key' }] })
      completed((await x.reports(alone, 1))[0], 'fbtest: no key')
      assert.deepEqual(await x.offers(alone, EVENT_TYPE.question), [])
      const beside = await x.start({ steps: [{ question: { id: 's2', questions: [...asks('s2').questions, { id: 'key', ...secret }] } }, { say: 'fbtest: no key' }] })
      // Refused as a whole, or offered without the secret.
      const offered = await until(async () => (await x.offers(beside, EVENT_TYPE.question))[0] ?? (await x.told(beside)).length > 0, 'neither refused nor offered')
      if (offered !== true) {
        assert.ok(!JSON.stringify(offered).includes('API key, please'), 'the secret question is passed on')
        await answerQuestion(x, beside, offered, [{ id: 'colour', selected: ['Red'] }])
      }
      await x.reports(beside, 1)
      for (const { answers } of x.agent.journal('answers')) assert.equal(answers?.key, undefined)
    }],
    ['DT 1', 'a stop, and a release, while a question waits: it is withdrawn and Codex gets no answer', async (x) => {
      for (const [id, end] of [['q3', x.stop], ['q4', x.release]]) {
        const sessionId = await x.start({ steps: [{ question: asks(id) }] })
        const event = await x.offer(sessionId, `Which colour, ${id}?`, EVENT_TYPE.question)
        await end(sessionId)
        const late = await answerQuestion(x, sessionId, event, [{ id: 'colour', selected: ['Red'] }])
        assert.equal(late.ok, false, id)
        assert.ok(x.agent.journal('answers').filter((entry) => entry.id === id).every(({ answers }) => Object.keys(answers ?? {}).length === 0), id)
      }
    }],
    ['DT 2', 'the program is gone while its question waits: withdrawn, one stopped report', async (x) => {
      const sessionId = await x.start({ steps: [{ question: asks('q5') }] })
      const event = await x.offer(sessionId, 'Which colour, q5?', EVENT_TYPE.question)
      process.kill(x.programs().at(-1), 'SIGKILL')
      stopped((await x.reports(sessionId, 1, TIME.quietMs))[0], CODEX, 'gone while it asked')
      assert.equal((await answerQuestion(x, sessionId, event, [{ id: 'colour', selected: ['Red'] }])).ok, false)
    }],
  ])

  // ---------------------------------------------------------------------------------------------- models, sign-in, steer
  group(CODEX, 'MODEL', 'models, effort and the sign-in', {}, [
    ['UC 1', 'models_list gives Codex\'s own models with their efforts; session_start takes one with an effort, and Codex gets both', async (x) => {
      const { engines } = await okCall(x.client, TOOL.modelsList, {})
      const row = engines.find(({ engine }) => engine === 'codex')
      assert.deepEqual(row.models.map(({ model, reasoningEfforts, defaultReasoningEffort }) => [model, reasoningEfforts, defaultReasoningEffort]), [['gpt-fbtest-a', ['low', 'high'], 'low'], ['gpt-fbtest-b', ['medium'], 'medium']])
      const sessionId = await x.start({ model: 'gpt-fbtest-a', reasoningEffort: 'high', steps: [] })
      await x.reports(sessionId, 1)
      assert.equal(x.agent.lines('in', 'thread/start').at(-1).params.model, 'gpt-fbtest-a')
      assert.equal(x.agent.lines('in', 'turn/start').at(-1).params.effort, 'high')
    }],
    ['EP 1', 'a model Codex does not offer is refused, and nothing is left behind', async (x) => {
      const turns = x.agent.lines('in', 'turn/start').length
      const answer = await x.tryStart({ model: 'gpt-fbtest-none' })
      assert.equal(answer.ok, false, JSON.stringify(answer))
      assert.equal(x.agent.lines('in', 'turn/start').length, turns)
      await until(() => !isAlive(x.programs().at(-1)), 'the program is left behind')
    }],
    ['EP 2', 'a ChatGPT sign-in and an API key both count; a provider that needs no OpenAI sign-in does too; its details go nowhere', async (x) => {
      for (const config of [{ account: { type: 'chatgpt', email: 'fbtestcanaryaccount@example.com', planType: 'plus' } }, { account: { type: 'apiKey' } }, { account: null, requiresOpenaiAuth: false }]) {
        const undo = x.agent.set(config)
        const row = (await okCall(x.client, TOOL.modelsList, {})).engines[0]
        assert.deepEqual([row.ready, row.reason], [true, undefined], JSON.stringify(config))
        assert.ok(!JSON.stringify(row).includes('fbtestcanary'))
        await x.idle()
        undo()
      }
      assert.ok(!(await x.log()).includes('fbtestcanary'))
      assert.ok(x.agent.lines('in', 'account/read').every(({ params }) => params.refreshToken !== true), 'core had the sign-in refreshed')
    }],
    ['ST 1', 'a message that comes just as the turn ends starts the next turn: it is not lost, and not sent twice', async (x) => {
      const sessionId = await x.start({ steps: [{ endThenRefuseSteer: true }, { gate: 'race-never' }] })
      await x.atGate('race-never')
      const answer = await x.send(sessionId, x.agent.does([{ say: 'fbtest: next turn' }], 'fbtest race'))
      assert.equal(answer.ok, true, JSON.stringify(answer))
      await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: next turn', 'the message is lost')
      assert.equal(CODEX.prompts(x.agent).filter((text) => text.includes('fbtest race')).length, 1)
      assert.equal((await x.read(sessionId)).messages.filter(({ text }) => text.includes('fbtest race')).length, 1)
    }],
    ['EG 1', 'Codex refuses to start the turn: the manager hears it as a refusal or as one stopped report, and the session does not hang', async (x) => {
      const sessionId = await x.idle()
      const undo = x.agent.set({ refusesTurn: 'fbtest: usage limit reached' })
      const answer = await x.send(sessionId, x.agent.does([]))
      undo()
      if (answer.ok) stopped((await x.reports(sessionId, 2))[1], CODEX, 'a refused turn')
      assert.equal((await x.summary(sessionId)).running, false)
      await x.send(sessionId, x.agent.does([{ say: 'fbtest: works' }]))
      await until(async () => (await x.told(sessionId)).at(-1)?.finalMessage?.text === 'fbtest: works', 'the session does not recover')
    }],
  ])
}
