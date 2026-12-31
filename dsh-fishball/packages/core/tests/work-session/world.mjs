/**
 * The work session rows' target: the helpers' FakeConnector on IPv4 loopback alone, with the connector's session
 * record resource (mcp-schema RESOURCE.record, RECORD.query) and its tools scripted per case, core's real link to it
 * (`recordWorld`), and core's relayed work sessions over that link (`relayWorld`).
 *   `read(uri)` answers `{page}` (a RecordPage), `{text}` (raw text), `{rpc: [code, message]}` or `{status}` (HTTP);
 *   `refuseListen(uri)` true answers that extra listen with HTTP 500;
 *   `maxStreams` refuses every listen past that many open ones, as the connector does per Fishball; `refusedByCap` counts them;
 *   `holdListen(uri)` true leaves that listen unanswered until `acknowledge(uri)`; it takes a place meanwhile (`opening()`);
 *   `tool(name, args)` answers a tool call: `{refuse: code}`, `{drop: true}` (the connection ends, no answer), else it is taken.
 */
import assert from 'node:assert/strict'
import http from 'node:http'
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'
import { FakeConnector, RPC, newToken, rpcError, rpcResult, sendJson, sseFrame } from 'fishball-test-helpers/fake-connector'
import { K1, STATE } from '../link/constants.mjs'
import { defer, mcpClient, openRawLink, untilState, untilTrue } from '../link/link-driver.mjs'
import { RecordBook } from './record.mjs'
import { ACTION, REFUSAL, relayOver } from './relay.mjs'

export { ACTION, K1, REFUSAL, STATE, defer, untilState, untilTrue }
export { MAIN } from './relay.mjs'
export const LOOPBACK = '127.0.0.1'
export const EVENTS = K1.RESOURCE.events.uri
/** The record's uri; with `search` the read's, without it the one its updates name. */
export const recordUri = (sessionId, search = '') => 'dsh-agent://session/' + sessionId + '/record' + search
const RECORD_URI = /^dsh-agent:\/\/session\/([^/]+)\/record(?:\?(.*))?$/
const PRINCIPAL = Object.freeze({ clientId: 'fbtest-work-session', entryKey: 'fbtest-work-entry' })
const LINK_TOOLS = Object.freeze([K1.TOOL.pair, K1.TOOL.setName, K1.TOOL.inboxPoll, K1.TOOL.inboxAck])
/** What a tool this file scripts answers when it took the call (mcp-schema `TOOLS`' output schemas, which the link's client checks). */
const TAKEN = Object.freeze({ [K1.TOOL.sessionMessage]: Object.freeze({ status: K1.DELIVERY.delivered, running: true }), [K1.TOOL.sessionStop]: Object.freeze({ stopped: true }) })

export class RecordConnector extends FakeConnector {
  reads = []
  refusedByCap = 0
  /** The held listens, `{uris, closed, answer}`; one its client ended before its answer stays, closed. */
  held = []
  constructor({ read = () => ({ page: { ok: true } }), refuseListen = () => false, maxStreams = Infinity, holdListen = () => false, tool = () => undefined } = {}) {
    const secret = newToken()
    super({ entries: [{ entryKey: PRINCIPAL.entryKey, secret }] })
    Object.assign(this, { secret, read, refuseListen, maxStreams, holdListen, tool })
    /** The calls of the tools this file scripts, `{name, args}`; the link's own (pairing, inbox) are not here. */
    this.told = []
    const { [RPC.resourcesRead]: plainRead, [RPC.listen]: plainListen, [RPC.toolsCall]: plainCall } = this.methods
    this.methods = {
      ...this.methods,
      async [RPC.toolsCall](call) {
        const { message, res } = call
        const { name, arguments: args } = message.params
        if (LINK_TOOLS.includes(name)) return plainCall.call(this, call)
        this.told.push({ name, args })
        const { refuse, drop } = await this.tool(name, args) ?? {}
        if (drop) return void res.destroy()
        return void sendJson(res, 200, rpcResult(message.id, refuse === undefined ? K1.okResult(TAKEN[name]) : K1.refusalResult(refuse)))
      },
      async [RPC.resourcesRead](call) {
        const { message, res } = call
        const { uri } = message.params
        if (!uri.startsWith('dsh-agent://session/')) return plainRead.call(this, call)
        this.reads.push(uri)
        const answer = await this.read(uri)
        if (answer.status) return void sendJson(res, answer.status, {})
        if (answer.rpc) return void sendJson(res, 200, rpcError(message.id, ...answer.rpc))
        return { ...RPC.cacheable, contents: [{ uri, mimeType: 'application/json', text: answer.text ?? JSON.stringify(answer.page) }] }
      },
      [RPC.listen](call) {
        const uris = call.message.params?.notifications?.resourceSubscriptions ?? []
        if (uris.some((uri) => this.refuseListen(uri))) return void sendJson(call.res, 500, {})
        if (this.listens.filter((l) => !l.closed).length + this.opening().length >= this.maxStreams) { this.refusedByCap += 1; return void sendJson(call.res, 500, {}) }
        if (!uris.some((uri) => this.holdListen(uri))) return plainListen.call(this, call)
        const held = { uris, closed: false, answer: () => plainListen.call(this, call) }
        call.res.on('close', () => { held.closed = true })
        this.held.push(held)
      },
    }
  }
  /** One IPv4 listener that can drop and come back on its port, as the base's pair of loopbacks does. */
  listener() {
    const server = http.createServer((req, res) => { this.web(req, res).catch(() => res.destroy()) })
    let port = 0
    return {
      get port() { return port },
      listen: (at = 0) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(at, LOOPBACK, () => { server.off('error', reject); port = server.address().port; resolve(port) }) }),
      close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections() }),
    }
  }
  scopeOf() { return K1.SCOPE.full }
  /** An update naming `uri` on the streams that follow `on` (a server may say more than was asked). */
  updateOn(on, uri) { for (const l of this.openStreams(on)) l.res.write(sseFrame({ jsonrpc: '2.0', method: RPC.resourceUpdated, params: { uri } })) }
  /** The uris of the session streams open now, one per stream. */
  sessionStreams() { return this.listens.filter((l) => !l.closed).flatMap((l) => (l.filter.resourceSubscriptions ?? []).filter((uri) => uri.startsWith('dsh-agent://session/'))) }
  /** The uris of the held listens whose client still waits, one per listen. */
  opening() { return this.held.filter((h) => !h.closed && h.answer !== undefined).flatMap((h) => h.uris) }
  /** Answers the held listens of `uri` that still wait. */
  acknowledge(uri) {
    for (const h of this.held) {
      if (h.closed || h.answer === undefined || !h.uris.includes(uri)) continue
      const { answer } = h
      h.answer = undefined
      answer()
    }
  }
  streamsEver(uri) { return this.listens.filter((l) => (l.filter.resourceSubscriptions ?? []).includes(uri)) }
}

/** A started fake target and core's real link to it (not started), on real timers. */
export async function recordWorld(t, options) {
  const fake = await new RecordConnector(options).open()
  defer(t, () => fake.stop())
  const counts = { refused: 0, polls: 0 }
  const { link } = await openRawLink(t, {
    target: () => fake.url(LOOPBACK), sdk: await mcpClient(),
    credentials: async () => ({ clientId: PRINCIPAL.clientId, secret: fake.secret, ref: 'fbtest-ref', refused: () => { counts.refused += 1 }, accepted() {} }),
    setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h),
  })
  link.onPoll(() => { counts.polls += 1 })
  return { fake, link, counts, async connect() { link.start(); await untilState(link, STATE.connected) } }
}

// ------------------------------------------------------------------------------------------- the relay over it

/** The target's current epoch, as the page names it. */
export const TARGET = Object.freeze({ targetId: 't-1', endpointEpoch: 'e-1' })
export const TARGET_NAME = 'Office-DSH (2)'
/** Another target; in these worlds the same connector answers for it, so its sessions have the same ids. */
export const TWIN = Object.freeze({ targetId: 't-2', endpointEpoch: 'e-2' })
/** The work session most cases open, and the page that opens it. */
export const SESSION = 's-1'
const READER = 'r-1'

/**
 * Core's relayed work sessions over the real link to the fake target; the record of session `SESSION` is `book`, of any other its
 * own (`bookOf(sessionId)`), unless `read` answers.
 * @param options.port - the task board's port (undefined: none)
 * @param options.agents - `() => sessions_list`'s answer: the target is this computer's agents, whose link stays in this process
 */
export async function relayWorld(t, { connected = true, port, agents, books = {}, ...options } = {}) {
  const known = new Map(Object.entries(books))
  const bookOf = (sessionId) => {
    if (!known.has(sessionId)) known.set(sessionId, new RecordBook())
    return known.get(sessionId)
  }
  const read = (uri) => {
    const [, sessionId, search] = RECORD_URI.exec(uri)
    return { page: bookOf(decodeURIComponent(sessionId)).page(new URLSearchParams(search)) }
  }
  const w = await recordWorld(t, { read, ...options })
  const local = agents !== undefined
  const link = local ? { ...Object.fromEntries(['readResource', 'watchResource', 'onStatus', 'status'].map((name) => [name, (...args) => w.link[name](...args)])), callTool: async () => agents() } : w.link
  const kind = local ? SEAM_TARGETS.kind.local : SEAM_TARGETS.kind.remote
  const isTarget = (source) => [TARGET, TWIN].some(({ targetId, endpointEpoch }) => source.targetId === targetId && source.endpointEpoch === endpointEpoch)
  const relay = relayOver(t, {
    port,
    targets: {
      linkOf: (source) => (isTarget(source) ? link : undefined),
      callTool: (source, name, args) => (isTarget(source) ? link.callTool(name, args) : Promise.resolve({ ok: false, code: REFUSAL.unknownTarget })),
      service: { list: () => ({ version: 1, targets: [{ targetId: 't-0', endpointEpoch: 'e-0', name: 'another', kind }, { ...TWIN, name: 'twin', kind }, { ...TARGET, name: TARGET_NAME, kind }] }) },
    },
  })
  if (connected) await w.connect()
  const open = (more = {}) => relay.ask(ACTION.open, { reader: READER, ...TARGET, sessionId: SESSION, title: 'fbtest asked title', ...more })
  return {
    ...w, ...relay, read, bookOf, book: bookOf(SESSION),
    /** Opens a session of the target for one page. */
    open,
    /** The same, and it did open: its relay id. */
    async opened(more) {
      const answer = await open(more)
      assert.equal(answer.ok, true, 'precondition: opened: ' + JSON.stringify(answer))
      return answer.relayId
    },
    leave: (reader = READER) => relay.ask(ACTION.leave, { reader }),
    keep: (reader = READER) => relay.ask(ACTION.keep, { reader }),
    /** Tells the link that the record of `sessionId` changed, as the connector does. */
    push: (sessionId = SESSION) => w.fake.pushUpdated(recordUri(sessionId)),
    /** Its session stream is open, so a push is heard. */
    async live(sessionId = SESSION) { assert.ok(await untilTrue(() => w.fake.openStreams(recordUri(sessionId)).length === 1), 'no stream of ' + sessionId) },
  }
}
