/**
 * A fake `claude -p` with stream-json on both sides (agent.mjs says what a fake is; claude-shapes.mjs its messages). It asks where the
 * real one asks: through the MCP tool named by `--permission-prompt-tool`, on the server of `--mcp-config`, over streamable HTTP.
 *
 * `config.json`: {version, signedIn, diesAtStart, forgets}. The key itself is never journalled: only whether there is one, and
 * whether it is the fixture's.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DEFAULT_TEXT, onLines, openAgent, ran, runTurn } from './agent.mjs'
import { isUuid, permissionProblems, readFlags, says, userMessageProblems } from './claude-shapes.mjs'

/** One MCP call over streamable HTTP; answers `{status, message}`. */
export async function mcpCall({ url, headers }, body, signal) {
  const response = await fetch(url, { method: 'POST', headers: { ...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body), signal })
  const text = await response.text()
  if (!response.ok || text === '') return { status: response.status }
  const json = /event-stream/.test(response.headers.get('content-type') ?? '') ? text.split('\n').filter((line) => line.startsWith('data: ')).map((line) => JSON.parse(line.slice(6))).find((message) => message.id === body.id) : JSON.parse(text)
  return { status: response.status, message: json }
}

export async function main(dir) {
  // `claude auth status`: not a start of the program for work, so not journalled as one.
  if (process.argv.includes('auth')) {
    const config = JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8'))
    process.stdout.write(JSON.stringify({ loggedIn: config.signedIn !== false, authMethod: config.signedIn === false ? 'none' : 'claude.ai' }) + '\n')
    process.exit(config.signedIn === false ? 1 : 0)
  }
  const agent = openAgent(dir)
  const argv = process.argv.slice(2)
  if (argv[0] === '--version') { process.stdout.write(`${agent.config().versionLine ?? agent.config().version + ' (Claude Code)'}\n`); return }
  const invalid = (where, problems, message) => { if (problems.length > 0) agent.journal('invalid', { where, problems, message }) }
  const { flags, problems } = readFlags(argv)
  invalid('argv', problems)
  agent.journal('flags', { flags })
  agent.journal('key', { there: process.env.ANTHROPIC_API_KEY !== undefined, isFixture: process.env.ANTHROPIC_API_KEY === agent.config().key })

  const file = path.join(dir, 'threads.json')
  const known = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {})
  const resuming = flags['--resume'] !== undefined
  const session = flags['--resume'] ?? flags['--session-id']
  if (!isUuid(session)) invalid('argv', ['the conversation\'s id is no UUID'])
  const out = says(session)
  const write = (message) => { agent.journal('out', { message }); process.stdout.write(JSON.stringify(message) + '\n') }
  const quit = async (reason, message) => {
    write(out.failure([message], { startup_failure_reason: reason }))
    process.exit(1)
  }

  // The server with the permission tool: read, connected and listed before the first message, as the real program does.
  const servers = JSON.parse(readFileSync(flags['--mcp-config'], 'utf8')).mcpServers
  const mode = statSync(flags['--mcp-config']).mode & 0o777
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(flags['--permission-prompt-tool'] ?? '') ?? []
  const at = servers[server]
  agent.journal('approver', { url: at?.url, header: Object.keys(at?.headers ?? {}), servers: Object.keys(servers), mode, configFile: flags['--mcp-config'], inArguments: Object.values(at?.headers ?? {}).some((value) => argv.join(' ').includes(String(value).replace(/^Bearer /, ''))) })
  if (agent.config().diesAtStart === true) process.exit(1)
  if (agent.config().refusesToStart !== undefined) return quit(agent.config().refusesToStart, agent.config().refusesToStart)
  // It may say so before or after it has listed its tools.
  const lost = async () => resuming && (known()[session] === undefined || agent.config().forgets !== undefined) && quit('resume_target_not_found', 'No conversation found with session ID: ' + session)
  if (agent.config().forgets === 'at once' && await lost()) return
  let id = 0
  const call = (method, params, signal) => mcpCall(at, { jsonrpc: '2.0', id: ++id, method, params }, signal)
  const hello = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: agent.config().version } })
  if (typeof hello.message?.result?.protocolVersion !== 'string') invalid('approver', ['no answer to initialize'], hello)
  await mcpCall(at, { jsonrpc: '2.0', method: 'notifications/initialized' })
  const listed = await call('tools/list', {})
  const offered = listed.message?.result?.tools?.find(({ name }) => name === tool)
  if (offered?.inputSchema?.type !== 'object') invalid('approver', ['the tool is not listed'], listed)
  if (await lost()) return
  if (!resuming && known()[session] !== undefined && agent.config().forgets === undefined) return void await quit('session_id_in_use', `Session ID ${session} is already in use.`)

  let turn
  const waiting = []
  function end(of, message) {
    if (of.over) return
    of.over = true
    turn = undefined
    write(message)
    next()
  }
  async function asks(of, ask) {
    const name = ask.tool ?? 'Bash'
    const input = ask.input ?? { command: ask.command, description: ask.description ?? 'fbtest does it' }
    const toolUse = ask.itemId ?? 'toolu_' + ask.id
    write(out.assistant([{ type: 'tool_use', id: toolUse, name, input }]))
    let allowed = false
    let told
    try {
      const { message } = await call('tools/call', { name: tool, arguments: { tool_name: name, input, tool_use_id: toolUse }, _meta: { 'claudecode/toolUseId': toolUse } })
      const text = message?.result?.content?.[0]?.text
      const answer = message?.result?.isError === true || text === undefined ? undefined : JSON.parse(text)
      invalid('client answers approve', permissionProblems(answer), answer)
      allowed = answer?.behavior === 'allow' && permissionProblems(answer).length === 0
      told = answer?.message
      agent.journal('decision', { id: ask.id, decision: answer?.behavior ?? null, message: answer?.message, input: answer?.updatedInput, sent: input })
      // The reason reaches the model as the call's result, so it counts as told.
      if (told !== undefined) agent.journal('in', { message: { denied: told } })
    } catch (error) { agent.journal('decision', { id: ask.id, decision: null, error: String(error) }) }
    if (allowed) ran(agent, ask.id, ask.command)
    if (!of.over) write(out.toolResult(toolUse, allowed ? 'fbtest output' : told ?? 'denied', !allowed))
  }
  let last = ''
  const face = {
    async step(of, step) {
      if ('say' in step) { last = step.say; write(out.assistant([{ type: 'text', text: step.say }], step.parent ?? null)) }
      else if ('think' in step) write(out.assistant([{ type: 'thinking', thinking: step.think, signature: 'x' }]))
      else if ('run' in step) {
        const toolUse = 'toolu_' + randomUUID()
        write(out.assistant([{ type: 'tool_use', id: toolUse, name: 'Bash', input: { command: step.run.command } }]))
        write(out.toolResult(toolUse, step.run.output ?? '', false))
      } else if ('ask' in step) await asks(of, step.ask)
      else if ('askAll' in step) await Promise.all(step.askAll.map((ask) => asks(of, ask)))
      else if ('tell' in step) write({ type: 'system', subtype: step.tell.method, ...step.tell.params, session_id: session })
      else if ('raw' in step) write(step.raw)
      else if ('request' in step) {
        // Claude Code asks nothing over stdio without the SDK's control protocol; the nearest thing is another MCP method.
        const { message } = await call(step.request.method, step.request.params)
        agent.journal('answered', { method: step.request.method, answer: message ?? null })
      } else if ('endThenAsk' in step) {
        end(of, out.success(last))
        await asks(of, step.endThenAsk)
      } else if ('endTwice' in step) {
        end(of, out.success(last))
        write(out.failure(['fbtest second end']))
      } else throw new Error('fake claude: unknown step ' + JSON.stringify(step))
    },
    finished: (of) => end(of, out.success(last)),
    failed: (of, message) => end(of, out.failure([message])),
  }
  function next() {
    if (turn !== undefined || waiting.length === 0) return
    const text = waiting.shift()
    turn = { over: false }
    last = ''
    writeFileSync(file, JSON.stringify({ ...known(), [session]: true }))
    agent.journal('turn', { text })
    write(out.init({ cwd: process.cwd(), model: flags['--model'] ?? 'claude-fbtest', version: agent.config().version, apiKeySource: 'none', permissionMode: flags['--permission-mode'] ?? 'default', servers: Object.keys(servers) }))
    const steps = agent.stepsOf(text)
    void runTurn(agent, face, turn, steps.length > 0 ? steps : [{ say: DEFAULT_TEXT }])
  }
  onLines(process.stdin, (line) => {
    if (line.trim() === '') return
    let message
    try { message = JSON.parse(line) } catch { invalid('client', ['not JSON'], line.slice(0, 200)); return }
    agent.journal('in', { message })
    invalid('client', userMessageProblems(message), message)
    const { content } = message.message ?? {}
    waiting.push(typeof content === 'string' ? content : (content ?? []).map(({ text }) => text).join('\n'))
    next()
  }, () => { agent.journal('stdin-end'); process.exit(0) })
}
