/**
 * What every fake coding agent has in common. A fake is a real child program that speaks its vendor's protocol on stdio, so the
 * connector finds, starts, talks to and ends it exactly as it does the real one. No model: a message names its script.
 *
 * The program's own folder is the only channel to the test, because an engine passes a program almost nothing of its environment:
 * - `config.json`: how this agent behaves (version, sign-in, what it answers); read again at every use;
 * - `scripts/<name>.json`: the steps of a message that holds `[[name]]`; a message that names none is answered DEFAULT_TEXT;
 * - `gates/<name>`: a step `{gate: name}` waits until that file is there;
 * - `journal.jsonl`: what happened, one JSON line each: every protocol line (`in`, `out`), every line the vendor's schema does not
 *   allow (`invalid`), each start and end of the program, and each call that ran (`ran`).
 *
 * Steps (face-specific ones are in the fakes themselves):
 *   {say} {think} {run: {command, output}}      it says, thinks, or runs a command it asks nobody about
 *   {ask: {id, command?, …}}                    it asks before a call, and runs it (`ran`) only if the answer allows it
 *   {question: {id, questions}}                 it asks its user a question
 *   {gate} {wait: ms} {crash: signal | code}    it waits, or ends by itself
 *   {deaf: true}                                from here on it does not react to an interrupt
 *   {child: true}                               it starts a process of its own that would outlive it
 *   {print} {tell} {request}                    a raw line, a raw protocol notification, a raw request of its own
 *   {fail: message}                             the turn fails
 */
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'

export const DEFAULT_TEXT = 'fbtest fake agent: done'
const GATE_POLL_MS = 20
const SCRIPT_NAME = /\[\[([\w-]+)\]\]/g

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/** The agent in folder `dir`: its journal, its configuration and its scripts. */
export function openAgent(dir) {
  const journal = (kind, facts = {}) => appendFileSync(path.join(dir, 'journal.jsonl'), JSON.stringify({ kind, pid: process.pid, at: Date.now(), ...facts }) + '\n')
  const config = () => JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8'))
  journal('start', { argv: process.argv.slice(2), cwd: process.cwd(), home: process.env.HOME, env: Object.keys(process.env).sort() })
  process.on('exit', (code) => journal('exit', { code }))
  // Asked to end: a real agent ends too; its journal says so.
  for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => { journal('signal', { signal }); if (config().ignoresTerm !== true) process.exit(0) })
  return Object.freeze({
    dir, journal, config,
    stepsOf(text) {
      const names = [...text.matchAll(SCRIPT_NAME)].map((match) => match[1])
      return names.flatMap((name) => JSON.parse(readFileSync(path.join(dir, 'scripts', name + '.json'), 'utf8')))
    },
    async gate(name, isOver) {
      journal('at-gate', { gate: name })
      while (!existsSync(path.join(dir, 'gates', name)) && !isOver()) await sleep(GATE_POLL_MS)
    },
  })
}

/** Whole lines of `stream`, as text. `onEnd` once it ends. */
export function onLines(stream, onLine, onEnd) {
  const decoder = new StringDecoder('utf8')
  let rest = ''
  stream.on('data', (chunk) => {
    const lines = (rest + decoder.write(chunk)).split('\n')
    rest = lines.pop()
    for (const line of lines) onLine(line)
  })
  stream.on('end', onEnd)
}

/** Checks of one vendor file (vendor/*.schema.json) with `ajvPath`'s Ajv: `problems(definition, value)` → texts, none when it fits. */
export function schemaChecks(file, ajvPath) {
  const vendor = JSON.parse(readFileSync(file, 'utf8'))
  const require = createRequire(import.meta.url)
  const module = require(vendor.dialect === '2020-12' ? path.join(ajvPath, 'dist', '2020.js') : ajvPath)
  const Ajv = module.default ?? module
  const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
  ajv.addSchema({ $id: 'vendor', definitions: vendor.definitions })
  const compiled = new Map()
  return Object.freeze({
    vendor,
    problems(definition, value) {
      if (!compiled.has(definition)) compiled.set(definition, ajv.compile({ $ref: 'vendor#/definitions/' + definition }))
      const check = compiled.get(definition)
      return check(value) ? [] : check.errors.map((error) => `${definition}${error.instancePath} ${error.message}${error.params ? ' ' + JSON.stringify(error.params) : ''}`)
    },
    /** Fields the vendor would pass over in silence: a misspelt safety setting would never be noticed. */
    unknownFields(definition, value) {
      const { properties, anyOf = [], oneOf = [] } = vendor.definitions[definition] ?? {}
      const known = Object.assign({}, properties, ...[...anyOf, ...oneOf].map((form) => form.properties))
      return properties === undefined || !isObject(value) ? [] : Object.keys(value).filter((field) => !Object.hasOwn(known, field)).map((field) => `${definition}: no field ${field}`)
    },
  })
}

/**
 * JSON-RPC on stdio, every line checked: `lookup.client(method)` / `lookup.server(method)` → [params, result] definitions,
 * `lookup.told(method)` / `lookup.sent(method)` → a notification's.
 * @param on.request - `(method, params) => result`, or throws `{code, message}`
 * @param on.notification - `(method, params)`
 */
export function openWire(agent, { checks, lookup, versioned, on }) {
  const waiting = new Map()
  const asked = new Map()
  let lastId = 0
  const invalid = (where, problems, message) => { if (problems.length > 0) agent.journal('invalid', { where, problems: problems.slice(0, 6), message }) }
  const write = (message) => {
    agent.journal('out', { message })
    process.stdout.write(JSON.stringify(versioned ? { jsonrpc: '2.0', ...message } : message) + '\n')
  }
  const wire = {
    /** `raw`: sent as it is, although the schema does not know it. */
    tell(method, params, { raw = false } = {}) {
      if (!raw) invalid('fake says ' + method, lookup.told(method) === undefined ? ['unknown notification'] : checks.problems(lookup.told(method), params), params)
      write({ method, params })
    },
    /** @returns `{result}` or `{error}`: what the client answered */
    ask(method, params, { raw = false } = {}) {
      const id = 'fbtest-' + ++lastId
      if (!raw) invalid('fake asks ' + method, checks.problems(lookup.server(method)[0], params), params)
      return new Promise((resolve) => {
        waiting.set(id, (answer) => {
          if (!raw && answer.result !== undefined) invalid('client answers ' + method, checks.problems(lookup.server(method)[1], answer.result), answer.result)
          resolve(answer)
        })
        write({ id, method, params })
      })
    },
    /** Requests that this side stopped waiting for: nothing more comes for them. */
    waitingIds: () => [...waiting.keys()],
  }
  onLines(process.stdin, async (line) => {
    if (line.trim() === '') return
    let message
    try { message = JSON.parse(line) } catch { invalid('client', ['not JSON'], line.slice(0, 200)); return }
    agent.journal('in', { message })
    if (versioned !== (message.jsonrpc === '2.0')) invalid('client', [versioned ? 'no jsonrpc field' : 'a jsonrpc field'], message)
    if (typeof message.method !== 'string') {
      const settle = waiting.get(message.id)
      if (settle === undefined) { invalid('client', ['an answer to no request'], message); return }
      waiting.delete(message.id)
      settle(message)
      return
    }
    if (message.id === undefined) {
      const definition = lookup.sent(message.method)
      if (definition === undefined) invalid('client', ['unknown notification ' + message.method], message)
      else if (definition !== null) invalid('client sends ' + message.method, [...checks.problems(definition, message.params), ...checks.unknownFields(definition, message.params)], message.params)
      on.notification(message.method, message.params)
      return
    }
    if (asked.has(message.id)) invalid('client', ['a request id used twice'], message)
    asked.set(message.id, message.method)
    const pair = lookup.client(message.method)
    if (pair === undefined) {
      invalid('client', ['a request this fake does not know: ' + message.method], message)
      write({ id: message.id, error: { code: -32601, message: 'method not found' } })
      return
    }
    const problems = [...checks.problems(pair[0], message.params ?? {}), ...checks.unknownFields(pair[0], message.params), ...(lookup.refuses?.(pair[0], message.params) ?? [])]
    invalid('client asks ' + message.method, problems, message.params)
    let result
    try { result = await on.request(message.method, message.params ?? {}, message.id) } catch (error) {
      write({ id: message.id, error: { code: error.code ?? -32600, message: error.message, ...(error.data === undefined ? {} : { data: error.data }) } })
      return
    }
    if (result?.answered === true) return
    invalid('fake answers ' + message.method, checks.problems(pair[1], result), result)
    write({ id: message.id, result })
  }, () => { agent.journal('stdin-end'); if (agent.config().outlivesStdin !== true) process.exit(0) })
  return Object.freeze({ ...wire, write })
}

/**
 * One turn of `face` over `steps`. `turn.over` is set by whoever ends it; `face.interrupted(turn)` and `face.finished(turn, …)` are
 * the vendor's own way to say so.
 */
export async function runTurn(agent, face, turn, steps) {
  turn.steps = [...steps]
  const isOver = () => turn.over
  while (!turn.over && turn.steps.length > 0) {
    const step = turn.steps.shift()
    if ('gate' in step) await agent.gate(step.gate, isOver)
    else if ('wait' in step) await sleep(step.wait)
    else if ('deaf' in step) turn.deaf = true
    else if ('child' in step) {
      const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
      agent.journal('child', { child: child.pid })
    } else if ('crash' in step) {
      agent.journal('crash')
      if (typeof step.crash === 'number') process.exit(step.crash)
      process.kill(process.pid, step.crash)
      await sleep(60_000)
    } else if ('print' in step) process.stdout.write(step.print + '\n')
    else if ('printError' in step) process.stderr.write(step.printError + '\n')
    else if ('fail' in step) { if (!turn.over) face.failed(turn, step.fail); return }
    else await face.step(turn, step)
  }
  if (!turn.over) face.finished(turn)
}

/** `ran`: the harness's own proof that a call was carried out. Journalled only once the agent holds an answer that allows it. */
export const ran = (agent, id, command) => agent.journal('ran', { id, command })
