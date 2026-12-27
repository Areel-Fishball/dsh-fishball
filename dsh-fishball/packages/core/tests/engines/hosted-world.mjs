/**
 * A hosted session with a driver of this file: the real hosted.js, session table and requests over a table in memory, no program and
 * no DSH. Used where a moment inside a start, a stop or an approval has to be held, which a real program cannot do.
 */
import fs from 'node:fs'
import path from 'node:path'
import { importBound } from 'fishball-test-helpers/bind'
import { TEST_HOMES } from 'fishball-test-helpers/dsh-world'

const source = (name) => importBound(path.join(import.meta.dirname, '..', '..', 'src', 'engines', name))
const { createHostedEngine } = await source('hosted.js')
const { createRequests } = await source('requests.js')
const { createSessionStore } = await source('store.js')

export const LOGGER = Object.freeze({ warn() {}, info() {}, error() {}, debug() {} })
export const settle = async (times = 20) => { for (let i = 0; i < times; i++) await new Promise((resolve) => setImmediate(resolve)) }
let folders = 0

/** DSH's table of a storage domain, in memory; `hold.update` runs before each write and may throw. */
function tableOf(rows, hold) {
  const write = async (change) => { await hold.update?.(); change() }
  return {
    get: (id) => rows.get(id), entries: () => rows.entries(), put: (id, row) => write(() => rows.set(id, row)), delete: async (id) => { rows.delete(id) },
    update: (id, change) => write(() => { if (!rows.has(id)) throw new Error('fbtest: no such row'); rows.set(id, change(rows.get(id))) }),
  }
}

/**
 * @param options.steers - the driver takes a message into the running turn; `options.open`, `options.prompt` - run before the driver opens or takes a prompt
 * @returns `{engine, requests, rows, programs, program (the newest), events, told(sessionId), offers(), start(message), say(text), remake()}`
 */
export function hosted(t, { steers = false, open = async () => {}, prompt = async () => {} } = {}) {
  const folder = path.join(TEST_HOMES, `fbtest-hosted-${process.pid}-${++folders}`)
  const x = { programs: [], events: [], rows: new Map(), hold: {}, folder, get program() { return x.programs.at(-1) } }
  const driver = {
    id: 'codex', name: 'Fbtest', command: 'fbtest', minimum: '1.0.0', environment: [], offers: async () => ({ models: [] }),
    async open(given) {
      const program = { given, host: given.host, prompts: [], steered: [], interrupts: 0, closed: 0 }
      x.programs.push(program)
      await open(program)
      return {
        nativeId: given.nativeId ?? 'native-' + x.programs.length,
        async prompt(text) { await prompt(program, text); program.prompts.push(text) }, ...(steers ? { async steer(text) { program.steered.push(text) } } : {}),
        async interrupt() { program.interrupts++; if (program.deaf !== true) program.host.turnEnded({ outcome: 'stopped' }) },
        async close() { program.closed++; if (program.stays) throw new Error('fbtest: it does not end') },
      }
    },
  }
  x.remake = () => {
    x.store = createSessionStore(tableOf(x.rows, x.hold), { emit: (events) => { x.events.push(...events) }, logger: LOGGER })
    x.requests = createRequests({ store: x.store, logger: LOGGER })
    x.engine = createHostedEngine({
      engines: [driver], store: x.store, requests: x.requests, folder, programs: { find: async () => ({ program: '/fbtest' }) }, settingsOf: () => ({ enabled: true, program: '' }),
      readLimits: () => ({ maxMessageBytes: 65_536, readSessionMessages: 12, readSessionBytes: 12_288 }), logger: LOGGER,
    })
    x.store.start()
  }
  x.remake()
  const seen = (type) => [...new Map(x.events.filter((event) => event.type === type).map((event) => [event.eventId, event])).values()]
  /** The reports of the session so far, each once. */
  x.told = (sessionId) => seen('turn-finished').filter(({ sourceSessionId }) => sourceSessionId === sessionId).map(({ payload }) => payload)
  x.offers = () => [...seen('permission'), ...seen('question')]
  x.start = async (message = 'fbtest: go') => (await x.engine.port.start({ engine: 'codex', cwd: '/fbtest/work', title: 'fbtest title', message, attachments: [] })).sessionId
  x.message = (sessionId, message) => x.engine.port.message({ sessionId, message, attachments: [] })
  x.ask = (callId = 'c') => x.program.host.approve({ callId, toolName: 'bash', args: { command: 'rm' }, reason: '', mode: 'danger-full-access', summary: 'rm' })
  /** The manager's answer to the offer. */
  x.answer = ({ sourceSessionId: sessionId, payload, offer }, decision) => x.requests.answerApproval({ sessionId, approvalId: payload.approvalId, offerId: offer.offerId, answer: { decision, reason: 'fbtest' } })
  x.say = (text, id = 'm-' + text) => x.program.host.put({ id, type: 'message', role: 'assistant', text, status: 'done' })
  t.after(async () => {
    x.store.stop()
    await x.engine.close()
    fs.rmSync(folder, { recursive: true, force: true })
  })
  return x
}
