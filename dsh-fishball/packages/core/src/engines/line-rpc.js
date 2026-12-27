/**
 * JSON-RPC over lines, both ways, on a program's own streams, as Codex app-server and the Agent Client Protocol speak it.
 * Codex leaves the `jsonrpc` field out (`versioned: false`). A line that is no message is passed over: a program may print.
 */
import { StringDecoder } from 'node:string_decoder'
import { LOG, RPC } from './constants.js'
import { diagnosticOf } from './support.js'

/** A failed call: `code` is RPC.closed, RPC.timedOut or RPC.refused; `answer` is the program's own error object. */
class RpcError extends Error {
  constructor(code, answer) {
    super(code)
    this.code = code
    if (answer !== undefined) this.answer = answer
  }
}

/**
 * Calls `onLine(text)` for each whole line of `stream`. A line past the bound, or one its listener cannot take (a message that
 * lacks what the protocol says it has), calls `onBroken(error?)`: the failure must never reach the process.
 */
export function readLines(stream, onLine, onBroken) {
  const decoder = new StringDecoder(RPC.encoding)
  let parts = []
  let size = 0
  let over = false
  // The program's end is what ends a session; its output's own failure says nothing more.
  stream.on('error', () => {})
  stream.on('data', (chunk) => {
    if (over) return
    let from = 0
    for (let at = chunk.indexOf(RPC.newline); at >= 0; at = chunk.indexOf(RPC.newline, from)) {
      const line = parts.join('') + decoder.write(chunk.subarray(from, at))
      parts = []
      size = 0
      from = at + 1
      if (line.trim() === '') continue
      try { onLine(line) } catch (error) { onBroken(error) }
    }
    if (from === chunk.length) return
    size += chunk.length - from
    if (size > RPC.maxLineBytes) {
      over = true
      parts = []
      onBroken()
      return
    }
    parts.push(decoder.write(from === 0 ? chunk : chunk.subarray(from)))
  })
}

/**
 * @param io.input - the program's stdin; `io.output` its stdout
 * @param io.versioned - whether messages carry `jsonrpc: '2.0'`
 * @param on.request - `(method, params) => Promise<result>`; undefined as the whole answer means the method is not known
 * @param on.notification - `(method, params)`
 * @param on.broken - `(error?)`, called when the program sends a line that this client cannot take (`readLines`)
 * @returns `{request(method, params, {timeoutMs}), notify(method, params), close()}`
 */
export function createLineRpc({ input, output, versioned }, { request: onRequest, notification: onNotification, broken }, logger) {
  const waiting = new Map()
  let lastId = 0
  let closed = false
  const send = (message) => {
    if (closed || input.destroyed || input.writableEnded) return
    input.write(JSON.stringify(versioned ? { jsonrpc: RPC.version, ...message } : message) + '\n')
  }
  // A program that is gone makes the next write fail; its exit is what ends the session.
  input.on('error', () => {})

  async function answer({ id, method, params }) {
    try {
      const result = await onRequest(method, params)
      send(result === undefined ? { id, error: { code: RPC.error.unknownMethod, message: RPC.error.unknownText } } : { id, result })
    } catch (error) {
      logger.warn(LOG.format, LOG.answerFailed, diagnosticOf(error))
      send({ id, error: { code: RPC.error.failed, message: RPC.error.failedText } })
    }
  }

  readLines(output, (line) => {
    let message
    try { message = JSON.parse(line) } catch { return }
    if (message === null || typeof message !== 'object') return
    if (typeof message.method === 'string') {
      if (message.id === undefined) onNotification(message.method, message.params ?? {})
      else void answer({ id: message.id, method: message.method, params: message.params ?? {} })
      return
    }
    const call = waiting.get(message.id)
    if (call === undefined) return
    waiting.delete(message.id)
    if (message.error === undefined) call.resolve(message.result)
    else call.reject(new RpcError(RPC.refused, message.error))
  }, broken)

  return Object.freeze({
    request(method, params, { timeoutMs } = {}) {
      if (closed) return Promise.reject(new RpcError(RPC.closed))
      const id = ++lastId
      return new Promise((resolve, reject) => {
        const timer = timeoutMs === undefined ? undefined : setTimeout(() => { waiting.delete(id); reject(new RpcError(RPC.timedOut)) }, timeoutMs)
        const settled = (settle) => (value) => { clearTimeout(timer); settle(value) }
        waiting.set(id, { resolve: settled(resolve), reject: settled(reject) })
        send({ id, method, params })
      })
    },
    notify: (method, params) => send(params === undefined ? { method } : { method, params }),
    /** Every waiting call ends; nothing more is sent. */
    close() {
      closed = true
      for (const call of [...waiting.values()]) call.reject(new RpcError(RPC.closed))
      waiting.clear()
    },
  })
}
