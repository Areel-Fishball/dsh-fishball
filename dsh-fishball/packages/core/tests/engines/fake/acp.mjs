/**
 * A fake agent of the Agent Client Protocol, version 1, as `agy acp` (agent.mjs says what a fake is). Every line is checked against
 * the protocol's own schema (vendor/acp.schema.json).
 *
 * `config.json`: {version, signedIn, capabilities, modes, options, history, protocolVersion, stubborn}
 * - `modes`: {current, available: [id]} as the session's modes; `options`: session config options as {id, category, current, values};
 * - `capabilities`: the agentCapabilities it tells; `history`: `session/load` tells the conversation again, as the protocol asks;
 * - `stubborn`: it answers that an option is chosen as it was before.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DEFAULT_TEXT, openAgent, openWire, ran, runTurn, schemaChecks } from './agent.mjs'

const CODE = Object.freeze({ noMethod: -32601, invalidParams: -32602, internal: -32603, authRequired: -32000, notFound: -32002 })
const refuse = (code, message) => { throw Object.assign(new Error(message), { code }) }
export const OPTIONS = Object.freeze([
  { optionId: 'yes-always', name: 'Always allow', kind: 'allow_always' }, { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
  { optionId: 'no', name: 'Reject', kind: 'reject_once' }, { optionId: 'no-always', name: 'Never', kind: 'reject_always' },
])

export async function main(dir) {
  // `agy login --status`: not a start of the program for work, so not journalled as one.
  if (process.argv[2] === 'login') {
    const signedIn = JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')).signedIn !== false
    if (signedIn) process.stdout.write('Signed in as fbtest.\n')
    else process.stderr.write('Error: not signed in. Signed in accounts: none\n')
    process.exit(signedIn ? 0 : 1)
  }
  const agent = openAgent(dir)
  const argv = process.argv.slice(2)
  if (argv[0] === '--version') { process.stdout.write(`${agent.config().versionLine ?? agent.config().version}\n`); return }
  if (!['acp', 'acp --dangerously-skip-permissions'].includes(argv.join(' '))) agent.journal('invalid', { where: 'argv', problems: ['not a known call'], message: argv })

  const checks = schemaChecks(agent.config().schema, agent.config().ajv)
  const { methods } = checks.vendor
  const file = path.join(dir, 'threads.json')
  const known = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {})
  const keep = (id, change) => writeFileSync(file, JSON.stringify({ ...known(), [id]: { said: [], ...known()[id], ...change } }))
  let initialized = false
  let sessionId
  let turn
  let chosen = {}
  const update = (fields) => wire.tell('session/update', { sessionId, update: fields })
  const optionsNow = () => (agent.config().options ?? []).map(({ id, category, current, values }) => ({ type: 'select', id, name: id, category, currentValue: chosen[id] ?? current, options: values.map((value) => ({ value, name: value })) }))
  const stateNow = () => {
    const { modes } = agent.config()
    return {
      ...(modes === undefined ? {} : { modes: { currentModeId: chosen.mode ?? modes.current, availableModes: modes.available.map((id) => ({ id, name: id })) } }),
      ...(agent.config().options === undefined ? {} : { configOptions: optionsNow() }),
    }
  }
  function end(of, answer) {
    if (of.over) return
    of.over = true
    if (turn === of) turn = undefined
    of.answer(answer)
  }
  async function asks(of, method, params, options) {
    const answer = wire.ask(method, params, options)
    let settled = false
    void answer.then(() => { settled = true })
    // The client must answer every waiting request when it cancels a turn, so that is waited for a moment longer.
    while (!settled && !of.over) await Promise.race([answer, new Promise((resolve) => { setTimeout(resolve, 20) })])
    return settled ? answer : undefined
  }

  const face = {
    async step(of, step) {
      if ('say' in step) {
        const messageId = step.nameless === true ? undefined : randomUUID()
        for (const text of step.say.match(/[\s\S]{1,2000}/g) ?? []) update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text }, ...(messageId === undefined ? {} : { messageId }) })
        const { said } = known()[sessionId]
        keep(sessionId, { said: [...said, ['agent_message_chunk', step.say]] })
      } else if ('think' in step) update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: step.think } })
      else if ('run' in step) {
        const toolCallId = step.run.toolCallId ?? randomUUID()
        update({ sessionUpdate: 'tool_call', toolCallId, title: step.run.command, kind: 'execute', status: 'in_progress', rawInput: { CommandLine: step.run.command } })
        update({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: step.run.output ?? '' } }] })
      } else if ('ask' in step) {
        const { ask } = step
        const toolCallId = ask.itemId ?? 'tool-' + ask.id
        const call = ask.call ?? { title: ask.title ?? ask.command, kind: 'execute', rawInput: { CommandLine: ask.command, ...(ask.cwd === undefined ? {} : { Cwd: ask.cwd }) } }
        if (ask.noItem !== true) wire.tell('session/update', { sessionId, update: { sessionUpdate: 'tool_call', toolCallId, status: 'pending', title: '', ...call } }, { raw: ask.raw === true })
        const options = ask.options ?? OPTIONS
        const answer = await asks(of, 'session/request_permission', { sessionId: ask.session ?? sessionId, toolCall: { toolCallId, ...(ask.short === true ? {} : call), ...(ask.more ?? {}) }, options }, { raw: ask.raw === true })
        const outcome = answer?.result?.outcome
        const kind = outcome?.outcome === 'selected' ? options.find(({ optionId }) => optionId === outcome.optionId)?.kind ?? 'unknown option' : outcome?.outcome ?? null
        agent.journal('decision', { id: ask.id, decision: kind })
        const allowed = ['allow_once', 'allow_always'].includes(kind)
        if (allowed) ran(agent, ask.id, ask.command)
        if (!of.over) update({ sessionUpdate: 'tool_call_update', toolCallId, status: allowed ? 'completed' : 'failed' })
      } else if ('plan' in step) update({ sessionUpdate: 'plan', entries: step.plan })
      else if ('tell' in step) wire.tell(step.tell.method, { sessionId, ...step.tell.params }, { raw: true })
      else if ('request' in step) {
        const answer = await asks(of, step.request.method, { sessionId, ...step.request.params }, { raw: true })
        agent.journal('answered', { method: step.request.method, answer: answer ?? null })
      } else if ('endTwice' in step) {
        end(of, { result: { stopReason: 'end_turn' } })
        of.answer({ error: { code: CODE.internal, message: 'fbtest second end' } })
      } else if ('stopReason' in step) end(of, { result: { stopReason: step.stopReason } })
      else throw new Error('fake acp: unknown step ' + JSON.stringify(step))
    },
    finished: (of) => end(of, { result: { stopReason: 'end_turn' } }),
    failed: (of, message) => end(of, { error: { code: CODE.internal, message } }),
  }

  const textOf = (prompt) => prompt.filter(({ type }) => type === 'text').map(({ text }) => text).join('\n')
  const mustBeOpen = (id) => { if (id !== sessionId || sessionId === undefined) refuse(CODE.notFound, 'session not found') }
  function reopen({ sessionId: id }) {
    if (known()[id] === undefined || agent.config().forgets === true) refuse(CODE.notFound, 'session not found: ' + id)
    sessionId = id
    chosen = {}
  }
  const can = () => agent.config().capabilities ?? {}
  const REQUESTS = {
    initialize({ protocolVersion }) {
      initialized = true
      if (protocolVersion !== 1) agent.journal('invalid', { where: 'client asks initialize', problems: ['not version 1'] })
      return { protocolVersion: agent.config().protocolVersion ?? 1, agentCapabilities: can(), authMethods: [{ id: 'google', name: 'Google' }], agentInfo: { name: 'antigravity', version: agent.config().version } }
    },
    'session/new'({ systemPrompt }) {
      if (agent.config().signedIn === false) refuse(CODE.authRequired, 'Authentication required')
      if (systemPrompt !== undefined && can().sessionCapabilities?.systemPrompt === undefined) agent.journal('invalid', { where: 'client asks session/new', problems: ['systemPrompt without the capability'] })
      sessionId = 'sess-' + randomUUID()
      keep(sessionId, {})
      return { sessionId, ...stateNow() }
    },
    'session/resume'(params) {
      if (can().sessionCapabilities?.resume === undefined) refuse(CODE.noMethod, 'method not found')
      reopen(params)
      return stateNow()
    },
    'session/load'(params) {
      if (can().loadSession !== true) refuse(CODE.noMethod, 'method not found')
      reopen(params)
      for (const [sessionUpdate, text] of known()[sessionId].said) update({ sessionUpdate, content: { type: 'text', text }, messageId: randomUUID() })
      return stateNow()
    },
    'session/set_mode'({ sessionId: id, modeId }) {
      mustBeOpen(id)
      if (!agent.config().modes?.available.includes(modeId)) refuse(CODE.invalidParams, 'unknown mode ' + modeId)
      chosen.mode = modeId
      agent.journal('chosen', { what: 'mode', value: modeId })
      return {}
    },
    'session/set_config_option'({ sessionId: id, configId, value }) {
      mustBeOpen(id)
      if (!(agent.config().options ?? []).find((option) => option.id === configId)?.values.includes(value)) refuse(CODE.invalidParams, 'unknown value')
      if (agent.config().stubborn !== true) chosen[configId] = value
      agent.journal('chosen', { what: configId, value })
      return { configOptions: optionsNow() }
    },
    'session/prompt'({ sessionId: id, prompt }, requestId) {
      mustBeOpen(id)
      if (turn !== undefined) agent.journal('invalid', { where: 'client asks session/prompt', problems: ['a second prompt while one runs'] })
      const text = textOf(prompt)
      agent.journal('turn', { turn: requestId, text, chosen, state: stateNow() })
      keep(sessionId, { said: [...known()[sessionId].said, ['user_message_chunk', text]] })
      const of = { over: false, answer: (answer) => wire.write({ id: requestId, ...answer }) }
      turn = of
      const steps = agent.stepsOf(text)
      void runTurn(agent, face, of, steps.length > 0 ? steps : [{ say: DEFAULT_TEXT }])
      return { answered: true }
    },
  }
  const lookup = {
    client: (method) => methods.client[method], server: (method) => methods.server[method], told: (method) => methods.told[method], sent: (method) => methods.sent[method],
    refuses: (definition) => (initialized || definition === 'InitializeRequest' ? [] : ['asked before initialize']),
  }
  const wire = openWire(agent, {
    checks, lookup, versioned: true,
    on: {
      request: (method, params, id) => (REQUESTS[method] === undefined ? refuse(CODE.noMethod, 'method not found') : REQUESTS[method](params, id)),
      notification(method) {
        if (method !== 'session/cancel') return
        agent.journal('interrupt')
        const of = turn
        if (of !== undefined && of.deaf !== true) setTimeout(() => end(of, { result: { stopReason: 'cancelled' } }), 40)
      },
    },
  })
}
