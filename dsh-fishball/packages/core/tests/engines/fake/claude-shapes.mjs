/**
 * The shapes the fake Claude Code needs, restated by hand from the published types of @anthropic-ai/claude-agent-sdk 0.3.358
 * (sdk.d.ts: SDKUserMessage, SDKSystemMessage, SDKAssistantMessage, SDKResultMessage, PermissionResult) and the CLI reference
 * (code.claude.com/docs/en/cli-reference), which publish no JSON Schema.
 */
import { randomUUID } from 'node:crypto'

/** The documented flags a client of `-p` with stream-json may use here: whether each takes a value. Anything else is noted. */
export const FLAGS = Object.freeze({
  '--bare': false, '-p': false, '--print': false, '--verbose': false, '--strict-mcp-config': false, '--input-format': true, '--output-format': true, '--session-id': true, '--resume': true,
  '--model': true, '--effort': true, '--append-system-prompt': true, '--permission-mode': true, '--permission-prompt-tool': true, '--mcp-config': true, '--setting-sources': true,
  '--disallowedTools': true, '--disallowed-tools': true, '--tools': true, '--settings': true, '--add-dir': true, '--include-partial-messages': false,
})
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export const isUuid = (value) => UUID.test(value)

/** `argv` as {flag: value | true}, and what is wrong with it. */
export function readFlags(argv) {
  const flags = {}
  const problems = []
  for (let at = 0; at < argv.length; at++) {
    const [name, ...rest] = argv[at].split('=')
    if (!Object.hasOwn(FLAGS, name)) { problems.push('undocumented or forbidden argument ' + argv[at].slice(0, 80)); continue }
    if (Object.hasOwn(flags, name)) problems.push('given twice: ' + name)
    flags[name] = !FLAGS[name] ? true : rest.length > 0 ? rest.join('=') : argv[++at]
  }
  return { flags, problems }
}

/** What is wrong with a line the client sent (SDKUserMessage). */
export function userMessageProblems(message) {
  if (message?.type !== 'user') return ['not a user message: ' + String(message?.type)]
  const { message: inner } = message
  const isText = typeof inner?.content === 'string' || (Array.isArray(inner?.content) && inner.content.every((block) => block?.type === 'text' && typeof block.text === 'string'))
  return [
    ...(inner?.role === 'user' ? [] : ['message.role is not user']), ...(isText ? [] : ['message.content is neither text nor text blocks']),
    ...(message.parent_tool_use_id === null || message.parent_tool_use_id === undefined ? [] : ['parent_tool_use_id']),
  ]
}
/** What is wrong with the answer of the permission tool (PermissionResult): Claude Code refuses the call then. */
export function permissionProblems(answer) {
  if (answer?.behavior === 'allow') return answer.updatedInput === undefined || (answer.updatedInput !== null && typeof answer.updatedInput === 'object') ? [] : ['updatedInput']
  if (answer?.behavior === 'deny') return typeof answer.message === 'string' ? [] : ['a denial without a message']
  return ['behavior ' + String(answer?.behavior)]
}

const USAGE = Object.freeze({ input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 })
/** The messages it writes. */
export const says = (session_id) => Object.freeze({
  init: ({ cwd, model, version, apiKeySource, permissionMode, servers }) => ({
    type: 'system', subtype: 'init', apiKeySource, claude_code_version: version, cwd, tools: ['Bash', 'Read', 'Edit', 'Write'], mcp_servers: servers.map((name) => ({ name, status: 'connected' })),
    model, permissionMode, slash_commands: [], output_style: 'default', skills: [], plugins: [], uuid: randomUUID(), session_id,
  }),
  assistant: (content, parent = null) => ({
    type: 'assistant', message: { id: 'msg_' + randomUUID(), type: 'message', role: 'assistant', model: 'fbtest', content, stop_reason: null, stop_sequence: null, usage: USAGE },
    parent_tool_use_id: parent, uuid: randomUUID(), session_id,
  }),
  toolResult: (tool_use_id, content, is_error, parent = null) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id, content, is_error }] }, parent_tool_use_id: parent, uuid: randomUUID(), session_id }),
  success: (result, more = {}) => ({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, duration_api_ms: 1, num_turns: 1, result, stop_reason: 'end_turn', total_cost_usd: 0, usage: USAGE, modelUsage: {}, permission_denials: [], uuid: randomUUID(), session_id, ...more }),
  failure: (errors, more = {}) => ({ type: 'result', subtype: 'error_during_execution', is_error: true, duration_ms: 1, duration_api_ms: 1, num_turns: 1, stop_reason: null, total_cost_usd: 0, usage: USAGE, modelUsage: {}, permission_denials: [], errors, uuid: randomUUID(), session_id, ...more }),
})
