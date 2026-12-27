/**
 * Where Claude Code asks before it does something: `--permission-prompt-tool` takes a tool of an MCP server, so each session
 * has a small one of its own, on this machine's loopback address, for as long as its program runs. It serves the three calls a
 * client needs and one tool. Each request must carry the session's own secret, which only a file for this user holds, and that
 * file is gone once the program has read it: a command the agent runs cannot find it and answer for the manager.
 *
 * An answer may take hours, so a call is answered as an event stream that is kept alive until then.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APPROVER, RECORD, RPC } from './constants.js'

const sameSecret = (given, secret) => {
  const [a, b] = [Buffer.from(String(given ?? '')), Buffer.from(secret)]
  return a.length === b.length && timingSafeEqual(a, b)
}

async function bodyOf(req) {
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > APPROVER.maxBodyBytes) return undefined
    parts.push(part)
  }
  try { return JSON.parse(Buffer.concat(parts).toString(RPC.encoding)) } catch { return undefined }
}

/**
 * @param decide - `({tool_name, input, tool_use_id}) => Promise<answer>`, the answer as Claude Code takes it
 * @returns `{tool, config, asked, close()}`: the tool's full name, the file for `--mcp-config`, and a promise that resolves once
 *   the program has listed the tool
 */
export async function openApprover(decide) {
  const secret = `Bearer ${randomBytes(APPROVER.secretBytes).toString('base64url')}`
  const listed = Promise.withResolvers()
  const folder = await mkdtemp(join(tmpdir(), APPROVER.folder))
  const forget = () => rm(folder, { recursive: true, force: true })

  const answers = {
    initialize: ({ protocolVersion }) => ({ protocolVersion, capabilities: { tools: {} }, serverInfo: APPROVER.server }),
    ping: () => ({}),
    'tools/list': () => {
      listed.resolve()
      return { tools: [APPROVER.tool] }
    },
    'tools/call': async ({ arguments: asked }) => ({ content: [{ type: 'text', text: JSON.stringify(await decide(asked)) }] }),
  }

  async function serve(req, res) {
    if (!sameSecret(req.headers.authorization, secret)) return void res.writeHead(APPROVER.status.unauthorized).end()
    if (req.method !== 'POST') return void res.writeHead(APPROVER.status.wrongMethod).end()
    const message = await bodyOf(req)
    if (message === undefined || typeof message.method !== 'string') return void res.writeHead(APPROVER.status.badRequest).end()
    if (message.id === undefined) return void res.writeHead(APPROVER.status.accepted).end()
    res.writeHead(APPROVER.status.ok, APPROVER.stream)
    res.flushHeaders()
    const alive = setInterval(() => res.write(APPROVER.keepAlive), APPROVER.keepAliveMs)
    const known = Object.hasOwn(answers, message.method)
    try {
      const told = known
        ? { result: await answers[message.method](message.params ?? {}) }
        : { error: { code: RPC.error.unknownMethod, message: RPC.error.unknownText } }
      res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: RPC.version, id: message.id, ...told })}\n\n`)
    } finally { clearInterval(alive) }
  }

  const server = createServer((req, res) => { serve(req, res).catch(() => { res.destroy() }) })
  const close = async () => {
    server.close()
    server.closeAllConnections()
    await forget()
  }
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, APPROVER.host, resolve)
    })
    const config = join(folder, APPROVER.file)
    await writeFile(config, JSON.stringify({
      mcpServers: { [APPROVER.server.name]: { type: 'http', url: `http://${APPROVER.host}:${server.address().port}/`, headers: { Authorization: secret }, timeout: APPROVER.waitMs } },
    }), { mode: RECORD.fileMode })
    void listed.promise.then(forget).catch(() => {})
    return Object.freeze({ tool: `mcp__${APPROVER.server.name}__${APPROVER.tool.name}`, config, asked: listed.promise, close })
  } catch (error) {
    await close()
    throw error
  }
}
