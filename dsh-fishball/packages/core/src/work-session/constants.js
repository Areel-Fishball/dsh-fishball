/** Values of the relayed work sessions' core half that are its own (the route and topic are fishball-shared's `SEAM_WORK_SESSION`). */
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'
import { MCP } from '../../contracts/constants.js'

export const WORK_SESSION = Object.freeze({
  logger: 'fishball-work-session',
  /** Background log lines (printf format): a failure's code only, never a session's text. */
  log: Object.freeze({
    readFailed: 'reading a work session failed (%s)', relayFailed: 'a relayed work session could not be kept up (%s)',
    deleteFailed: 'a relayed work session could not be deleted (%s)', recordFailed: 'the task board did not take what the owner told a work session (%s)',
  }),
  /** JSON-RPC codes a connector without the record resource answers its read with (MCP: unknown resource). */
  unknownResource: Object.freeze(['-32602', '-32002']),
  /** The connector's record query (K1 `RECORD.query`). */
  query: Object.freeze({ before: 'before', after: 'after', entry: 'entry' }),
  /** DSH's services a relayed session is kept with, read on use: a host without them has no conversation page either. */
  services: Object.freeze({ data: 'sessionData', sessions: 'sessions', title: 'sessionTitle', workspaces: 'workspaceRegistry', persistence: 'sessionPersistence', storage: 'storageDomain' }),
  /** DSH's cache of a session's title and turn texts (dsh-session-projection-cache), which DSH keeps of a deleted session. */
  cache: Object.freeze({ domain: 'session_projcache', table: 'sessions' }),
  /** DSH's session header and create mode (dsh-session `SessionHeader`; `origin: 'side'` keeps it out of its sidebar and search). */
  header: Object.freeze({ version: 4, isSeeded: false, origin: 'side' }),
  prepare: Object.freeze({ mode: 'create' }),
  digest: Object.freeze({ algorithm: 'sha256', encoding: 'hex', chars: 32 }),
  tools: Object.freeze({ message: MCP.tools.sessionMessage, stop: MCP.tools.sessionStop }),
  stopReason: 'The owner stopped it on Fishball’s page.',
  /** How much of a sent text is looked for in the record. */
  markChars: 2_000,
  /** How long an idle session may take to start on a text before that counts as not delivered. */
  settleMs: 10_000,
  /** `SEAM_TARGETS.kind` of this computer's coding agents. */
  localKind: SEAM_TARGETS.kind.local,
})
export const WORK_SESSION_HTTP = Object.freeze({ ok: 200, badRequest: 400, notFound: 404, conflict: 409 })

/** The record's words (connector mcp-schema `RECORD`), as far as the relay reads them. */
export const RELAY_RECORD = Object.freeze({
  type: Object.freeze({ turn: 'turn', message: 'message', reasoning: 'reasoning', tool: 'tool', plan: 'plan', approval: 'approval', question: 'question', note: 'note' }),
  role: Object.freeze({ principal: 'principal', assistant: 'assistant', context: 'context' }),
  kind: Object.freeze({ command: 'command', read: 'read', edit: 'edit', search: 'search', web: 'web', agent: 'agent' }),
  status: Object.freeze({ running: 'running', done: 'done', failed: 'failed', stopped: 'stopped' }),
  outcome: Object.freeze({ completed: 'completed', failed: 'failed' }),
  ended: 'ended',
  state: Object.freeze({ running: 'running', waiting: 'waiting', idle: 'idle' }),
})

/** DSH's session events (dsh-session `SessionEventMap`). */
export const RELAY_EVENT = Object.freeze({
  turnStart: 'turn/start', turnEnd: 'turn/end', stepStart: 'step/start', stepEnd: 'step/end',
  system: 'system/message', user: 'user/message', assistant: 'assistant/message', call: 'tool/call', result: 'tool/result',
})
export const RELAY_LOG = Object.freeze({
  append: 'append',
  id: (count) => `relay-${count}`,
  role: Object.freeze({ system: 'system', user: 'user', assistant: 'assistant', tool: 'tool' }),
  block: Object.freeze({ text: 'text', reasoning: 'reasoning', call: 'tool-call' }),
  system: Object.freeze({ kind: 'system-prompt' }),
  owner: Object.freeze({ kind: 'user' }),
  /** Text the work session's system added for its model; DSH names an unknown producer by its kind. */
  context: 'context',
  /** DSH requires a model on every answer. No request is ever made with it. */
  model: Object.freeze({ kind: 'model', provider: 'fishball-work-session', model: 'fishball-work-session' }),
  toolSource: 'tool',
  images: (count) => `[image ×${count}]`,
  end: Object.freeze({ completed: 'completed', error: 'error', aborted: 'aborted', cause: 'legacy' }),
  failureCode: 'WORK_SESSION',
  /** How DSH marks a call that was cut (dsh-client-ui-tool `ToolRowState` stopped). */
  interrupted: Object.freeze({ name: 'Error', code: 'interrupted', message: 'stopped' }),
})

/** Which of DSH's tool cards shows what. */
export const RELAY_TOOL = Object.freeze({
  /** DSH's own tools: their name and input are what its cards read. Not its question tool, which would take an answer here. */
  native: Object.freeze([
    'bash', 'pwsh', 'terminal_send', 'read', 'read_image', 'write', 'edit', 'apply_patch', 'str_replace_editor', 'grep', 'glob', 'web_search', 'web_fetch', 'subagent', 'subagent_fork',
  ]),
  /** Another agent's call by what it does. */
  ofKind: Object.freeze({ command: 'bash', read: 'read', edit: 'edit', search: 'grep', web: 'web_fetch', agent: 'subagent' }),
  webSearch: 'web_search',
  isUrl: /^https?:\/\//,
  plan: 'todo_write', question: 'question', approval: 'approval',
  /** DSH's three step states, from each agent's words; another word is pending. */
  stepStatus: Object.freeze({ pending: 'pending', in_progress: 'in_progress', running: 'in_progress', completed: 'completed', done: 'completed' }),
  /** How dsh-shell ends a result's text, and how dsh-tool-fs frames a read file's. */
  exit: Object.freeze({ code: (code) => `\n[exit code: ${code}]`, signal: (name) => `\n[killed by signal: ${name}]` }),
  readText: (path, content) => `<path>${path}</path>\n<type>file</type>\n<content>\n${content}\n</content>`,
})
