/** Values of Fishball's own sessions run by a coding agent (docs/design/own-sessions-on-agents). */
import { AGENT_PROVIDER } from 'fishball-shared/agent-provider'
import { CARD_LANGUAGE } from 'fishball-shared/profile-language'

export const OWN_AGENTS = Object.freeze({
  name: 'fishball-core-own-agents',
  provider: AGENT_PROVIDER,
  /** DSH's services the row itself needs. */
  inject: Object.freeze(['llm', 'settings', 'storage', 'storageDomain']),
  /** What exists only beside DSH-NTR and DSH's web listener: without them no agent is offered. */
  beside: Object.freeze(['ntrLlm', 'webServer', 'connection', 'connection:authentication']),
  /** DSH's lists of sessions: which there are, and which are archived. */
  lists: Object.freeze(['workspaceRegistry', 'sessionPersistence']),
  /** DSH's event for a settings entry that appeared or changed, with its name. */
  settingsUpdated: 'settings/document-updated',
  /** What the settings page's line needs. */
  page: Object.freeze(['connection', 'pluginManager']),
  store: Object.freeze({ domain: 'fishball_own_agents', version: 1, table: 'sessions' }),
  textFailed: 'fishball_instructions_unreadable',
  /** The agent's turn came to nothing. */
  emptyTurn: 'fishball_agent_no_answer',
  /** What a model may hold, as DSH must know it. The agent keeps its own context, so DSH's own compaction has no reason to run. */
  contextWindow: 1_000_000,
  /** How long a model list waits for an agent that has never told its models. DSH gives a list about five seconds. */
  askMs: 4_000,
  /** Between an agent and its model in a model id, as DSH-NTR writes it. */
  choice: '@',
})

/** How the provider is called in the model lists. */
export const PROVIDER_NAME = Object.freeze({ [CARD_LANGUAGE.en]: 'External Agents (beta)', [CARD_LANGUAGE.zh]: '外部智能体 (beta)' })

/** DSH-NTR in Fishball's own DSH (plugin.js). `tested`, `state` and `problem` are the connector's (its src/external-agents/constants.js, K1). */
export const PLUGIN = Object.freeze({
  package: 'dsh-ntr',
  service: 'ntrLlm',
  /** The exact version that was tested with each DSH (the owner, 2027-01-02): only these are installed, and a DSH that is not named here gets none. */
  tested: Object.freeze({ '0.4.0-rc.1': '0.9.2', '0.4.0-rc.2': '0.9.2' }),
  state: Object.freeze({ notInstalled: 'not-installed', installing: 'installing', off: 'off', ready: 'ready', untested: 'untested', unsupported: 'unsupported' }),
  problem: Object.freeze({ noPnpm: 'no-pnpm', network: 'network', restart: 'restart-required', failed: 'failed' }),
  /** How DSH's plugin manager ended, and its failures that have a text of their own. */
  application: Object.freeze({ applied: 'applied', restart: 'restart-required' }),
  failure: Object.freeze({ 'pnpm-missing': 'no-pnpm', network: 'network' }),
  /** The page's half is EXTERNAL_AGENTS.own.route (ui/src/external-agents.js). */
  route: Object.freeze({ list: '/api/fishball/own-agents', install: '/api/fishball/own-agents/install', connect: '/api/fishball/own-agents/connect' }),
  unavailable: Object.freeze({ status: 503, code: 'unavailable' }),
})

/** An agent that the first-run guide connects (connect.js). `missing`: DSH-NTR doesn't find its program on this computer. `signedOut`: how ACP's own error for a missing sign-in begins; DSH-NTR hands on its text, not its code. */
export const CONNECT = Object.freeze({
  state: Object.freeze({ missing: 'missing', connecting: 'connecting', connected: 'connected', signedOut: 'signed-out', silent: 'silent', unsupported: 'unsupported' }),
  signedOut: /^Authentication required/,
})

/** DSH-NTR as 0.9.2 has it. Only `ntrLlm` is an interface it promises; the rest has to be looked at again with each of its versions. */
export const NTR = Object.freeze({
  provider: 'acp',
  /** The card DSH-NTR shows for a tool call of the agent. Fishball's own calls run as DSH's, so the card says nothing new. */
  card: 'tool-call',
  rpc: Object.freeze({
    agents: 'agents/list', found: 'agents/detect', catalog: 'agent/catalog', probe: 'agent/probe-models', save: 'agent/save', delete: 'agent/delete', sessions: 'sessions/list',
    pending: 'pending/list', transcript: 'transcript/get', permission: 'permission/respond', elicitation: 'elicitation/respond',
    model: 'session/chat-model-set', effort: 'session/chat-effort-set',
  }),
  path: '/acp/',
  state: Object.freeze({ variable: 'DSH_NTR_STATE_DIR', folder: Object.freeze(['.dsh', 'dsh-ntr']), file: 'agents.json' }),
  initFailed: 'session_init_failed',
  /** The state of an agent whose program starts, and how long and how often Fishball looks for what it then reports. */
  starting: 'starting',
  reportMs: 20_000,
  reportEveryMs: 50,
  question: 'question',
  /** The lines its stream carries when the agent reports a compaction of its context, and the word of one that is done. */
  compaction: /^\s*\[dsh-ntr\] context compaction (\S+)/,
  compacted: 'completed',
  /**
   * The lines it writes in the agent's place when a prompt ended without a word. They are no answer: after a tool call the turn is simply over (`quiet`),
   * the others say that it came to nothing: `ended` when the agent simply ended its turn, `refused` with the agent's own reason.
   */
  quiet: /^\s*\[dsh-ntr\] agent "[^"]*" executed its tool call/,
  nothing: /^\s*\[dsh-ntr\] (?:agent "[^"]*" (?:(?<ended>ended the turn with no visible output(?: \(stop reason: end_turn\))?\.)|ended the turn with no|produced no|deferred this turn|(?<refused>refused this turn)(?:: (?<reason>[^]*?))?\.\s*$)|this conversation has no in-flight)/,
})

export const DEFINITION = Object.freeze({
  prefix: 'fishball-own-',
  title: 'Fishball session',
  /** How long an unused agent process stays. It resumes its session when it is needed again. */
  idleTimeoutMs: 10 * 60_000,
  /** The fields of the owner's own definition a session's copy keeps. Not its mode, which may allow everything, nor its MCP servers. */
  kept: Object.freeze(['command', 'args', 'env', 'npmPackage', 'writeTextFileEnabled']),
})

/** What an agent gets of the owner's account where this DSH's own home is a private one (owner.js). The folders are the defaults of each name. */
export const OWNER = Object.freeze({
  home: Object.freeze(['HOME', 'USERPROFILE']), name: Object.freeze(['USER', 'LOGNAME', 'USERNAME']),
  folders: Object.freeze({
    XDG_CONFIG_HOME: '.config', XDG_CACHE_HOME: '.cache', XDG_DATA_HOME: '.local/share', XDG_STATE_HOME: '.local/state', APPDATA: '.config', LOCALAPPDATA: '.local/share',
  }),
  windows: Object.freeze({
    APPDATA: 'AppData\\Roaming', LOCALAPPDATA: 'AppData\\Local', XDG_CONFIG_HOME: '.config', XDG_CACHE_HOME: '.cache', XDG_DATA_HOME: '.local\\share', XDG_STATE_HOME: '.local\\state',
  }),
  /** How often DSH-NTR's list is looked at for an agent the owner has just added. */
  everyMs: 1000,
})

export const TOOLS = Object.freeze({
  server: 'fishball',
  path: '/mcp',
  host: '127.0.0.1',
  protocol: '2025-06-18',
  maxBodyBytes: 16 * 1024 * 1024,
  /**
   * How long one tool call is held open. Codex gives a call up after 60 seconds and Claude Code after five minutes without a sign of
   * life, and a command or an approval may take longer: then the agent is told to ask again.
   */
  holdMs: 45_000,
  listChanged: 'notifications/tools/list_changed',
  own: Object.freeze({ text: 'fishball_instructions', wait: 'fishball_wait' }),
})

export const PERMISSION = Object.freeze({
  everyMs: 400,
  /** One of Fishball's tools, as agents write it: `mcp__fishball__board`, `fishball: board`, `mcp_fishball_board`. */
  tool: new RegExp(`^(?:mcp[\\W_]+)?${TOOLS.server}[\\W_]+(.+)$`),
  allow: 'allow_once',
  reject: Object.freeze(['reject_once', 'reject_always']),
  cancel: 'cancel',
})

/** The log handed to an agent that takes a conversation over: the newest part that fits, without DSH's old notes on its surroundings. */
export const EARLIER = Object.freeze({ context: 'runtime-context', chars: 120_000, resultChars: 2_000 })

export const TEXT = Object.freeze({
  lead: `You are a session of Fishball. The instructions below are your role; follow them as you would a system prompt. Every tool they name is a tool of the MCP server "${TOOLS.server}". Work with those tools only: do not run commands, change files or start agents with tools of your own. When the instructions are no longer in your context, call ${TOOLS.own.text}.`,
  server: `The tools of a Fishball session. When Fishball's instructions are not in your context, call ${TOOLS.own.text} before anything else.`,
  instructions: "Fishball's instructions for this session, whole. Call it when they are not in your context, for instance after your context was compacted.",
  wait: 'Wait on for the result of an earlier call that was still running.',
  waitId: 'The id that call answered with.',
  running: (id) => `Still running. Call ${TOOLS.own.wait} with {"id": "${id}"} to wait on for its result.`,
  noCall: 'No such call, or its result was already given.',
  noTool: 'This session has no such tool.',
  noTurn: 'No turn is running.',
  stopped: 'Stopped.',
  tooBig: 'An image was left out: it could not be read.',
  noAgent: 'This agent is not set up any more.',
  noMcp: 'This agent takes no MCP servers over HTTP, so it cannot run a Fishball session.',
  save: 'The agent could not be started.',
  empty: Object.freeze({ [CARD_LANGUAGE.en]: 'The agent ended its turn without an answer.', [CARD_LANGUAGE.zh]: '智能体结束了这一轮，但什么都没有回答。' }),
  refused: Object.freeze({ [CARD_LANGUAGE.en]: 'The agent refused this turn.', [CARD_LANGUAGE.zh]: '智能体拒绝了这一轮。' }),
  noText: 'The instructions of this session could not be read.',
  purpose: 'A coding agent does not answer this kind of request.',
})
