/**
 * Fishball's tools for the agents, as an MCP server of this computer only. Who calls is the token and nothing else: each session has its
 * own, and sees the tools DSH offers that very session. A call is handed to the conversation, which has DSH run it like a model's.
 */
import http from 'node:http'
import { TEXT, TOOLS } from './constants.js'

const words = (value, isError = false) => ({ content: [{ type: 'text', text: value }], ...(isError ? { isError } : {}) })
const OWN = Object.freeze([
  { name: TOOLS.own.text, description: TEXT.instructions, inputSchema: { type: 'object', properties: {} } },
  { name: TOOLS.own.wait, description: TEXT.wait, inputSchema: { type: 'object', properties: { id: { type: 'string', description: TEXT.waitId } }, required: ['id'] } },
])

async function bodyOf(request) {
  const parts = []
  let size = 0
  for await (const part of request) {
    size += part.length
    if (size > TOOLS.maxBodyBytes) throw new RangeError('too large')
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}

/**
 * @param {(token: string) => object|undefined} conversationOf - `{tools(), instructions(), call(name, args), wait(id, gone), listeners}`
 * @returns {Promise<{url: string, close(): void}>}
 */
export async function openToolsServer(conversationOf, { holdMs = TOOLS.holdMs } = {}) {
  async function callTool(conversation, { name, arguments: args = {} }, gone) {
    if (name === TOOLS.own.text) return words(await conversation.instructions())
    if (name === TOOLS.own.wait) return conversation.wait(args.id, { holdMs, gone })
    if (!conversation.tools().some((tool) => tool.name === name)) return words(TEXT.noTool, true)
    const id = conversation.call(name, args)
    return id === undefined ? words(TEXT.noTurn, true) : conversation.wait(id, { holdMs, gone })
  }
  const METHODS = Object.freeze({
    initialize: (_conversation, params) => ({ protocolVersion: params?.protocolVersion ?? TOOLS.protocol, capabilities: { tools: { listChanged: true } }, serverInfo: { name: TOOLS.server, version: '1' }, instructions: TEXT.server }),
    ping: () => ({}),
    'tools/list': (conversation) => ({ tools: [...conversation.tools().map(({ name, description, parameters }) => ({ name, description, inputSchema: parameters })), ...OWN] }),
    'tools/call': callTool,
  })

  const server = http.createServer(async (request, response) => {
    const send = (status, value) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(value === undefined ? '' : JSON.stringify(value))
    }
    const conversation = conversationOf(/^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1])
    if (conversation === undefined) return send(401)
    if (request.method === 'GET') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      response.flushHeaders()
      const tell = () => response.write(`data: ${JSON.stringify({ jsonrpc: '2.0', method: TOOLS.listChanged })}\n\n`)
      conversation.listeners.add(tell)
      return response.on('close', () => conversation.listeners.delete(tell))
    }
    if (request.method !== 'POST') return send(request.method === 'DELETE' ? 200 : 405)
    let message
    try { message = await bodyOf(request) } catch { return send(400) }
    if (message?.id === undefined) return send(202)
    const method = Object.hasOwn(METHODS, message.method) ? METHODS[message.method] : undefined
    if (method === undefined) return send(200, { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found' } })
    const gone = new AbortController()
    response.on('close', () => gone.abort())
    try { send(200, { jsonrpc: '2.0', id: message.id, result: await method(conversation, message.params ?? {}, gone.signal) }) } catch (error) {
      send(200, { jsonrpc: '2.0', id: message.id, error: { code: -32603, message: String(error?.message ?? error) } })
    }
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, TOOLS.host, resolve) })
  return Object.freeze({
    url: `http://${TOOLS.host}:${server.address().port}${TOOLS.path}`,
    close() { server.close(); server.closeAllConnections() },
  })
}
