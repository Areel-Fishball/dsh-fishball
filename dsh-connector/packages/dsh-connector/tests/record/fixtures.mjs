/**
 * What the session record cases are built from: a DSH session log written event by event (the shapes
 * of dsh-session, dsh-tool-registry-ptc and dsh-user-approval), and made-up secrets.
 */
import path from 'node:path'
import { importBound } from 'dsh-connector-test-helpers/sdk'

const SRC = path.join(import.meta.dirname, '../../src/record')
export const FOLDER = '/home/dev/shop'
export const SENDER = 'dsh-connector'
export const T0 = Date.UTC(2026, 11, 25)
export const KIB = 1024

/** The record's three modules, bound to `sdk`. */
export const recordModules = async (sdk) => ({
  ...(await importBound(sdk, path.join(SRC, 'entries.js'))),
  ...(await importBound(sdk, path.join(SRC, 'mask.js'))),
  ...(await importBound(sdk, path.join(SRC, 'index.js'))),
})

/** DSH's message sources, by who wrote the message. */
export const SOURCE = Object.freeze({
  principal: { kind: 'agent-message', form: 'relay', senderSessionId: SENDER, via: 'message' },
  agent: { kind: 'agent-message', form: 'relay', senderSessionId: 'session-other', via: 'message' },
  user: { kind: 'user' },
  context: { kind: 'runtime-context', form: 'snapshot', sections: [] },
})
export const text = (value) => ({ type: 'text', text: value })
export const thought = (value) => ({ type: 'reasoning', text: value })

/** A session log; every method appends one event and answers it. */
export class Log {
  events = []
  #turn = 0
  #calls = 0
  add(type, data) {
    const event = { type, seq: this.events.length, time: T0 + this.events.length, data }
    this.events.push(event)
    return event
  }
  turn() { return this.add('turn/start', { turn: ++this.#turn }) }
  end(reason = { kind: 'completed' }) { return this.add('turn/end', { turn: this.#turn, reason }) }
  user(content, source = SOURCE.principal) {
    return this.add('user/message', { role: 'user', id: `m-${this.events.length}`, source, content: typeof content === 'string' ? [text(content)] : content })
  }
  says(...content) { return this.add('assistant/message', { turn: this.#turn, step: 1, message: { role: 'assistant', content, source: { kind: 'model' } }, stream: [] }) }
  call(name, args, callId = `call-${++this.#calls}`) {
    return this.add('tool/call', { turn: this.#turn, step: 1, callId, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) })
  }
  result(call, output, { isError = false, meta, error } = {}) {
    const { callId } = call.data
    return this.add('tool/result', {
      turn: this.#turn, step: 1,
      message: { role: 'tool', source: { kind: 'tool', callId }, toolCallId: callId, content: typeof output === 'string' ? [text(output)] : output, isError },
      ...(meta === undefined ? {} : { meta }), ...(error === undefined ? {} : { error }),
    })
  }
  /** One finished call. */
  ran(name, args, output, options) { const call = this.call(name, args); this.result(call, output, options); return call }
  nested(parent, name, args, subCallId) {
    return this.add('tool/ptc-dispatch-start', { rootCallId: parent.data.callId, parentCallId: parent.data.callId, subCallId, name, arguments: args })
  }
  nestedResult(start, output, { isError = false, meta } = {}) {
    return this.add('tool/ptc-dispatch', { ...start.data, isError, content: [text(output)], ...(meta === undefined ? {} : { meta }) })
  }
  asked(id, toolName, { callId, reason } = {}) { return this.add('approval/asked', { id, toolName, ...(callId ? { callId } : {}), ...(reason ? { reason } : {}) }) }
  decided(id, outcome) { return this.add('approval/decided', { id, outcome }) }
  compacted(summary) {
    return this.add('compaction/summary', { compactionId: 'c-1', summary: [text(summary)], shadowedRange: { start: 0, end: 1 }, shadowedSeqs: [0], shadowedTokenCount: 9, provider: 'p', model: 'm', rawOutput: [text('RAW-OUTPUT-NOT-SHOWN')] })
  }
}

// Every value below is made up. The prefixes are joined at run time, so no scanner takes this file for a leak.
const join = (...parts) => parts.join('')
const BODY = Array.from({ length: 6 }, (_, i) => `FakeKeyBody${i}NotReal${'aB3x'.repeat(10)}Zz`).join('\n')
const pem = (word) => `-----${word} RSA PRIVATE KEY-----`
/** Each secret shape: `full` as it stands in a text, `parts` the pieces that must never show. */
export const SECRETS = Object.freeze({
  'NAME=value': { full: 'SHOP_API_KEY=fakevalue-qwz81', parts: ['fakevalue-qwz81'] },
  'quoted NAME=value': { full: "export DB_PASSWORD='fake pass qwz82'", parts: ['fake pass qwz82'] },
  'JSON apiKey': { full: '{"apiKey":"fakejson-qwz83","port":80}', parts: ['fakejson-qwz83'] },
  Bearer: { full: 'Bearer fakebearer.qwz84', parts: ['fakebearer.qwz84'] },
  'opaque run': { full: 'f4k3'.repeat(16), parts: ['f4k3'.repeat(16)] },
  'AWS access key id': { full: join('AK', 'IA', 'FAKEFAKEQWZ85FAK'), parts: [join('AK', 'IA', 'FAKEFAKEQWZ85FAK')] },
  'sk- key': { full: join('sk', '-fake-qwz86-notreal'), parts: [join('sk', '-fake-qwz86-notreal')] },
  'ghp_ key': { full: join('gh', 'p_fakeQwz87NotReal'), parts: [join('gh', 'p_fakeQwz87NotReal')] },
  'xoxb- key': { full: join('xo', 'xb-fake-qwz88-notreal'), parts: [join('xo', 'xb-fake-qwz88-notreal')] },
  'URL password': { full: 'postgres://shop:fakeurl-qwz89@db.example:5432/shop', parts: ['fakeurl-qwz89'] },
  'URL password with an apostrophe': { full: "postgres://shop:fake'url-qwz90@db.example:5432/shop", parts: ["fake'url-qwz90"] },
  'one-word name, quoted value': { full: 'PGPASSWORD="fake phrase qwz91"', parts: ['fake phrase qwz91'] },
  'one-word name in single quotes': { full: "export PGPASSWORD='fake phrase \"qwz92\"'", parts: ['fake phrase', 'qwz92'] },
  'one-word JSON name': { full: '{"dbpassword": "fake phrase \\"qwz93\\" end","port":80}', parts: ['fake phrase', 'qwz93'] },
  'private key block': { full: `${pem('BEGIN')}\n${BODY}\n${pem('END')}`, parts: BODY.split('\n') },
  'private key without its end': { full: `${pem('BEGIN')}\n${BODY}`, parts: BODY.split('\n') },
})
/** The windows of `part` that must not show: any six characters in a row. */
export const pieces = (part, size = 6) => Array.from({ length: part.length - size + 1 }, (_, i) => part.slice(i, i + size))
/** The first piece of `secret` that `shown` holds, or undefined. */
export const leaked = (shown, secret) => secret.parts.flatMap((part) => pieces(part)).find((piece) => shown.includes(piece))
/** Plain words of exactly `bytes` bytes, ending with a space, in short lines. */
export const words = (bytes) => 'plain words here\n'.repeat(Math.ceil(bytes / 17)).slice(0, bytes - 1) + ' '
