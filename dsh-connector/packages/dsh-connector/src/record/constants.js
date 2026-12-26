/** Values of the session record that are its DSH reader's own (the contract's are mcp-schema's `RECORD`). */
import { RECORD } from '../../mcp-schema/index.js'

const { kind } = RECORD

/** The session log events that are conversation. Every other type (requests, steps, jobs, plugins' own) is no entry. */
export const LOG_EVENT = Object.freeze({
  turnStart: 'turn/start', turnEnd: 'turn/end', user: 'user/message', assistant: 'assistant/message', call: 'tool/call', result: 'tool/result',
  // A run-code program's nested calls, paired by `subCallId`.
  nestedCall: 'tool/ptc-dispatch-start', nestedResult: 'tool/ptc-dispatch',
  approvalAsked: 'approval/asked', approvalDecided: 'approval/decided', compacted: 'compaction/summary',
})

/** Several entries can come from one event, so an entry's `pos` is its event's seq times this, plus its place in it. */
export const POS_STEP = 1000

export const BLOCK = Object.freeze({ text: 'text', reasoning: 'reasoning', image: 'image' })

/**
 * What DSH's own tools do, and the argument that names what each call is about. A tool not listed
 * (a plugin's, an MCP server's) is `other`, titled by its whole input.
 */
export const DSH_TOOLS = Object.freeze({
  // A model may call a tool by any name, `constructor` included.
  __proto__: null,
  bash: [kind.command, 'command'], pwsh: [kind.command, 'command'], terminal_send: [kind.command, 'text'],
  read: [kind.read, 'file_path'], read_image: [kind.read, 'file_path'],
  write: [kind.edit, 'file_path'], edit: [kind.edit, 'file_path'], apply_patch: [kind.edit], str_replace_editor: [kind.edit, 'path'],
  grep: [kind.search, 'pattern'], glob: [kind.search, 'pattern'], web_search: [kind.web, 'query'], web_fetch: [kind.web, 'url'],
  subagent: [kind.agent, 'description'], subagent_fork: [kind.agent, 'description'],
})
/** The two DSH tools that are entry types of their own, and the argument each is read from. */
export const PLAN_TOOL = Object.freeze({ name: 'todo_write', argument: 'todos' })
export const QUESTION_TOOL = Object.freeze({ name: 'ask_user_question', argument: 'questions' })

/** DSH's tool for a terminal that stays open. Its result says in `meta.sessionStatus` whether the terminal's program ended, and how; its text has no exit marker. */
export const TERMINAL = Object.freeze({ name: 'terminal_send', exited: 'exited' })

/** How DSH's shell tools end a result's text (dsh-shell render.ts); no marker is exit code 0. */
export const EXIT_MARK = Object.freeze({ none: 'null', code: /\n?\[exit code: (-?\d+|null)\]$/, signal: /\n?\[killed by signal: ([^\]\n]+)\]$/ })

/** What a key is written with. A text cut for masking ends before its last run of these, which may be half a key. */
export const KEY_CHARACTER = /[\w+/=.-]/

/** DSH wraps the context it adds for the model in this tag, which is markup and not text. */
export const REMINDER = /^<system-reminder>\n?([\s\S]*?)\n?<\/system-reminder>\s*$/

export const TURN_REASON = Object.freeze({ completed: Object.freeze(['completed', 'forked']), failed: Object.freeze(['error', 'max-tokens']) })
export const COMPACTED_CODE = 'compacted'

/** A text is masked with this much beyond its cut, so a secret across the cut is found whole. */
export const MASK_LOOKAHEAD_BYTES = 65_536

/** Log lines (printf format). */
export const RECORD_LOG = Object.freeze({ name: 'dsh-connector-record', hintFailed: 'a session record hint failed (%s)' })
