/**
 * The work session rows' target: the helpers' FakeConnector on IPv4 loopback alone, with the connector's session
 * record resource (mcp-schema RESOURCE.record, RECORD.query) scripted per case, and core's real link to it.
 *   `read(uri)` answers `{page}` (a RecordPage), `{text}` (raw text), `{rpc: [code, message]}` or `{status}` (HTTP);
 *   `refuseListen(uri)` true answers that extra listen with HTTP 500;
 *   `maxStreams` refuses every listen past that many open ones, as the connector does per Fishball; `refusedByCap` counts them;
 *   `holdListen(uri)` true leaves that listen unanswered until `acknowledge(uri)`; it takes a place meanwhile (`opening()`).
 */
import http from 'node:http'
import { FakeConnector, RPC, newToken, rpcError, sendJson, sseFrame } from 'fishball-test-helpers/fake-connector'
import { K1, STATE } from '../link/constants.mjs'
import { defer, mcpClient, openRawLink, untilState, untilTrue } from '../link/link-driver.mjs'

export { STATE, defer, untilState, untilTrue }
export const LOOPBACK = '127.0.0.1'
export const EVENTS = K1.RESOURCE.events.uri
/** The record's uri; with `search` the read's, without it the one its updates name. */
export const recordUri = (sessionId, search = '') => 'dsh-agent://session/' + sessionId + '/record' + search
const PRINCIPAL = Object.freeze({ clientId: 'fbtest-work-session', entryKey: 'fbtest-work-entry' })

class RecordConnector extends FakeConnector {
  reads = []
  refusedByCap = 0
  /** The held listens, `{uris, closed, answer}`; one its client ended before its answer stays, closed. */
  held = []
  constructor({ read = () => ({ page: { ok: true } }), refuseListen = () => false, maxStreams = Infinity, holdListen = () => false } = {}) {
    const secret = newToken()
    super({ entries: [{ entryKey: PRINCIPAL.entryKey, secret }] })
    Object.assign(this, { secret, read, refuseListen, maxStreams, holdListen })
    const { [RPC.resourcesRead]: plainRead, [RPC.listen]: plainListen } = this.methods
    this.methods = {
      ...this.methods,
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
