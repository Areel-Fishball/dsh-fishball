/**
 * The outside engines' own fixed values: their names, their session store and record, the
 * line protocol, the programs and what a program may see of this process. Each driver keeps its protocol's words in its own
 * module.
 */
import { SEAM_ENGINES } from 'fishball-shared/ui-seam'

/** The engines, as session_start's `engine` and the settings name them. */
export const ENGINE = Object.freeze({ codex: 'codex', claude: 'claude', antigravity: 'antigravity' })

/** Their settings in core's row (main/config.js). */
export const ENGINE_SETTING = Object.freeze({ name: 'engines', enabled: 'enabled', fullAccess: 'fullAccess', program: 'program' })

/** Why an engine cannot start a session now (models_list `engines[].reason`). */
export const NOT_READY = Object.freeze({ off: 'off', ...SEAM_ENGINES.reason })

/** The refusal's text for each (English: a model reads it). */
export const NOT_READY_TEXT = Object.freeze({
  [NOT_READY.off]: (name) => `${name} is switched off. The owner switches it on in Fishball's settings.`,
  [NOT_READY.notInstalled]: (name) => `${name} was not found on this machine. The owner installs it.`,
  [NOT_READY.tooOld]: (name, minimum) => `${name} is older than ${minimum}. The owner updates it.`,
  [NOT_READY.untested]: (name) => `No version of ${name} has been tried with Fishball on this system yet, so it is not used here.`,
  [NOT_READY.newer]: (name, _minimum, tested) => `This version of ${name} is not among those tried with Fishball on this system (${tested.join(', ')}), so it is used only for sessions with full access, which this is not. It goes on after a Fishball update that has tried it; or the owner switches full access for ${name} on in Fishball's settings, which counts for sessions started from then on.`,
  [NOT_READY.notSignedIn]: (name) => `${name} is not signed in on this machine. The owner signs in in ${name} itself; nothing here reads, stores or passes on a sign-in or an API key.`,
  [NOT_READY.failed]: (name) => `${name} did not answer.`,
})

/** This machine's coding agents as one target beside the DSHs (local-link.js, targets/index.js). */
export const LOCAL = Object.freeze({
  /** The name a connector would tell of itself; the page words the target by its kind. */
  name: 'Coding agents',
})

/** Where a coding agent may not work (place.js): the places the agents keep their settings and sign-ins in, and by which name they are moved, if by one. */
export const PLACE = Object.freeze({
  settings: Object.freeze([Object.freeze({ variable: 'CODEX_HOME', folder: '.codex' }), Object.freeze({ variable: 'CLAUDE_CONFIG_DIR', folder: '.claude' }), Object.freeze({ folder: '.gemini' })]),
  text: Object.freeze({
    absolute: 'folder must be the absolute path of an existing directory on this computer.',
    missing: 'folder is not an existing directory on this computer.',
    tooWide: 'A coding agent edits files in its folder without asking, so it may not work in the home folder, above it, or where Fishball and the coding agents keep their settings. Name a project\'s own folder.',
  }),
})

/** The tools (tools.js): their words, which a model reads. */
export const TOOLS = Object.freeze({
  limits: Object.freeze({ sessions: 100, folders: 50, titleChars: 200 }),
  text: Object.freeze({
    tools: Object.freeze({
      sessions_list: 'List the sessions you manage with coding agents on this computer (Codex, Claude Code, Antigravity).',
      workspaces_list: 'List the folders coding agents have worked in on this computer, newest first. Any other project folder on this computer can be used too.',
      models_list: 'List the coding agents that are switched on for this computer: whether each is ready (else why not), and the models it says it offers.',
      session_start: 'Start a session with a coding agent on this computer, which is not a DSH session: it runs the owner\'s own Codex, Claude Code or Antigravity, already installed and signed in. In a Git repository it works in a worktree of the task, not in the folder itself. It may edit files in its folder without asking; whatever else it wants to run asks first, and you get that request, unless the owner has given that agent full access. models_list says which are ready.',
      worktree_close: 'End a worktree that session_start made: commit what is left there, with merge bring its work into the branch it was made from, and remove its folder unless it holds files that Git ignores (left).',
      session_message: 'Send a message to a session you manage. During a turn it joins that turn, or starts the next one.',
      session_redirect: 'Stop the running turn of a session you manage, and send a new message instead.',
      session_stop: 'Stop a session you manage: its running turn and everything it started. A later message goes on in the same conversation.',
      session_read: 'Read the latest messages of a session you manage, within the given bounds.',
      session_release: 'Let go of a session you manage: it stops, and nobody can send it anything any more.',
      approvals_list: 'List the permission requests and questions that wait in a session you manage.',
      approval_answer: 'Answer a permission request by its current offerId. Its risk is judged by the same rules as a DSH\'s request; low are only reads, tests, builds and local commits inside its folder, though nothing sandboxes them either. The owner\'s setting for high-risk requests holds for it too. Requests cannot be granted ahead.',
      question_answer: 'Answer a question by its current offerId; questionId is its approvalId.',
    }),
    sessionId: 'a session id of sessions_list',
    folder: 'Absolute path of the project folder on this computer.', engine: 'codex, claude or antigravity. Needed only while more than one is switched on.',
    model: 'A model name as that coding agent writes it. Omit it for the owner\'s own default.', effort: 'A reasoning effort that the coding agent offers. Omit it for its default.',
    attachments: 'Not supported here: leave it out or empty.', checkTurn: 'Core\'s own check of a finished turn; not for you.',
    worktree: 'The worktree\'s name.', notOpened: (reason) => `The folder's repository has no worktree for this, so nothing was started: ${reason}.`, notClosed: (reason) => `The worktree could not be ended: ${reason}.`,
    reason: 'Why, in one line; the coding agent may read it.', questionId: 'The question\'s approvalId.',
    noneOn: 'No coding agent is switched on. The owner switches one on in Fishball\'s settings.',
    whichEngine: (known) => `engine must be one of: ${known.join(', ')}.`,
    missing: (name) => `${name} is required.`, unknown: (name) => `${name} is not an argument of this tool.`,
    wrongType: (name, type) => `${name === '' ? 'The arguments' : name} must be of type ${type}.`, notListed: (name, known) => `${name} must be one of: ${known.join(', ')}.`,
  }),
})

export const REFUSED_TEXT = Object.freeze({
  attachments: 'Attachments are not supported for this engine yet: describe the content in the message, or put the file in the folder.',
})

/** A session's turns and its program (hosted.js). */
export const SESSION = Object.freeze({
  idPrefix: 'eng_',
  /** An idle session's program is closed after this; the next message starts it again and resumes the same conversation. */
  idleCloseMs: 10 * 60_000,
  /** How long a stop waits for the program to end its turn before the program itself is ended. */
  stopWaitMs: 5000,
  /** At most one replacement of a growing text in this time. */
  growEveryMs: 250,
  outcome: Object.freeze({ completed: 'completed', stopped: 'stopped', failed: 'failed' }),
  /** How a request a program made was answered (requests.js). */
  answer: Object.freeze({ allowed: 'allowed', rejected: 'rejected', cancelled: 'cancelled' }),
  /** How much of each message that was lost its report repeats. */
  heldChars: 200,
  /** The longest reason a turn's end carries. */
  reasonBytes: 2048,
  /** `turnFinal.reason` and `stop.kind`: DSH's own turn end words, which the board reads. */
  endKind: Object.freeze({ completed: 'completed', stopped: 'aborted', failed: 'error', interrupted: 'interrupted' }),
  text: Object.freeze({
    interrupted: 'the turn was interrupted: its DSH stopped or restarted, and it did not finish; any request it was waiting on is closed',
    stopped: 'the turn was stopped',
    failed: 'the turn failed',
    leftover: (name) => `A ${name} of an earlier run still works on this conversation and could not be ended. End it on this machine, or start a new session.`,
    exited: (name) => `${name} ended before the turn was finished`,
    heldLost: (texts, reason) => `${texts.length === 1 ? 'A message' : `${texts.length} messages`} that waited for the next turn ${texts.length === 1 ? 'was' : 'were'} not delivered and did not run: ${reason} Send again what still counts. ${texts.map((text) => `"${text}"`).join(' ')}`,
    notOpened: 'the program could not be opened again.', restarted: 'DSH stopped or restarted before its turn came.',
    broken: (name) => `${name} sent a message that Fishball cannot read, so its program was ended. The next message goes on with the same conversation.`,
  }),
  /** What an outside agent is told of where it works. */
  instructions: [
    'You are a work session. An agent on the owner\'s behalf started you and reads your answers; the owner does not see this conversation directly.',
    'Work only in this folder and what the message names. Your last message of a turn is your report: say what you did, what you checked and what is left, complete in itself.',
    'If you need a decision, end your turn with the question. When a call is refused, read the reason and find another way inside the task, or say what is blocked.',
  ].join('\n'),
})

/** The sessions' durable table and the events that wait in it (store.js). */
export const STORE = Object.freeze({
  domain: 'fishball_core_engines', version: 1, table: 'sessions',
  digest: 'sha256', generation: 'engines',
  /** The event ids: a turn's end, the message that was held for the next turn and lost, and an offer's withdrawal. */
  turn: (sessionId, turn) => `${sessionId}:t${turn}`, held: ':held', withdrawn: ':withdrawn', withdrawnReason: 'withdrawn',
  /** What core has not acknowledged is told again after this. */
  againMs: 30_000,
})

/** What a program asks while it waits (requests.js); the words of the connector's descriptor and assessment, restated. */
export const REQUEST = Object.freeze({
  idPrefix: 'er_', eventPrefix: 'offer:', firstOffer: '.r1', firstRevision: 1,
  /** DSH's own tools for a command and for a file that is read: a request these fit is judged as one of theirs. */
  shell: 'bash', read: 'read',
  kind: Object.freeze({ approval: 'approval', question: 'question' }), choices: Object.freeze(['allow', 'reject']),
  status: Object.freeze({ complete: 'complete', truncated: 'truncated' }),
  masked: '[credential masked]',
  /** The names a summary and a reason are masked under, beside the call's own fields. */
  name: Object.freeze({ summary: 'summary', reason: 'reason' }),
  /** What a card can show of a call in all, of its reason and of its summary. */
  callChars: 200_000, reasonChars: 500, summaryChars: 300,
  question: 'The coding agent asks a question', askTool: 'ask_user',
  rule: Object.freeze({
    each: 'answers needs exactly one item for each question, by its id.', labels: 'selected may only hold labels of that question\'s options.',
    custom: 'custom must not be blank.', single: 'That question takes one answer: one label, or custom text.',
  }),
  text: Object.freeze({
    grant: 'A coding agent\'s request can be allowed once or rejected, never granted ahead.',
    reason: 'answer.reason is required: say why, the coding agent may read it.',
    tooLong: 'This is too long to be shown to the owner whole, so it was refused. Do it in smaller steps, or put it into a script file in the folder first.',
    blocked: 'This request holds something that looks like a credential, which is not shown, so nobody can allow it. Reject it, and have the session go another way.',
  }),
})

/** The bounds of a message and of session_read: the connector's own defaults. */
export const READ_LIMITS = Object.freeze({ maxMessageBytes: 65_536, readSessionMessages: 12, readSessionBytes: 12_288 })

/** The session record (record.js). */
export const RECORD = Object.freeze({
  /** In DSH's home, under its data category; one file per session. */
  category: 'data', folder: Object.freeze(['fishball-core', 'engine-records']),
  /** The fields that hold another entry's or a request's id. */
  ids: Object.freeze(['parent', 'requestId']),
  extension: '.jsonl', encoding: 'utf8', folderMode: 0o700, fileMode: 0o600, missingCode: 'ENOENT',
  type: Object.freeze({ turn: 'turn', message: 'message', reasoning: 'reasoning', tool: 'tool', plan: 'plan', approval: 'approval', question: 'question', note: 'note' }),
  status: Object.freeze({ running: 'running', done: 'done', failed: 'failed', stopped: 'stopped' }),
  role: Object.freeze({ principal: 'principal', assistant: 'assistant' }),
  tool: Object.freeze({ command: 'command', read: 'read', edit: 'edit', search: 'search', web: 'web', agent: 'agent', other: 'other' }),
  turnState: Object.freeze({ started: 'started', ended: 'ended' }),
  /** What one text of an entry keeps in the file, and what a page shows of it. */
  storedBytes: 1024 * 1024, pageBytes: 256 * 1024, shownBytes: 16 * 1024, pageEntries: 100,
  ellipsis: '…',
})

/** A record as the work session reader's page draws it (record-link.js): the words of the connector's `RECORD` that differ from the record's own. */
export const RECORD_LINK = Object.freeze({
  allowed: 'allowed', allowedOnce: 'allowed-once', change: Object.freeze({ add: 'add', edit: 'edit' }),
  state: Object.freeze({ running: 'running', waiting: 'waiting', idle: 'idle' }), hintMs: 250,
})

/** JSON-RPC over lines (line-rpc.js). */
export const RPC = Object.freeze({
  version: '2.0', newline: 10, encoding: 'utf8',
  /** A line longer than this is no message of these protocols: the program is ended rather than the memory filled. */
  maxLineBytes: 64 * 1024 * 1024,
  error: Object.freeze({ unknownMethod: -32601, failed: -32603, unknownText: 'method not supported by this client', failedText: 'the client could not answer' }),
  closed: 'rpc-closed', timedOut: 'rpc-timeout', refused: 'rpc-error',
})

/** The programs (program.js). */
export const PROGRAM = Object.freeze({
  service: 'subprocess',
  /** What an outside program sees of this DSH's environment; nothing else is passed. An engine adds its own names. */
  environment: Object.freeze([
    'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TERM', 'TMPDIR', 'TEMP', 'TMP',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS',
    'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS',
    'SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'USERPROFILE', 'USERNAME', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)',
  ]),
  /** What the owner's account sets anew where this DSH's home is a private one (ownersEnvironment), and what of that home is dropped. */
  owner: Object.freeze({
    home: Object.freeze(['HOME', 'USERPROFILE']), name: Object.freeze(['USER', 'LOGNAME', 'USERNAME']),
    dropped: Object.freeze(['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA']),
    windows: Object.freeze({ APPDATA: 'AppData/Roaming', LOCALAPPDATA: 'AppData/Local' }),
  }),
  versionArgument: '--version', versionPattern: /(\d+)\.(\d+)\.(\d+)/, versionWaitMs: 10_000, versionBytes: 4096,
  /** How long a program may take to end after it is asked to. */
  graceMs: 3000,
  /** The end of what it writes to its error stream, kept for a failed start; masked, and only in the log. */
  stderrBytes: 4096,
  /** The login shell, asked for its PATH; the folders beside it are where these programs' own installers put them. */
  shell: Object.freeze({
    mac: '/bin/zsh', other: '/bin/sh', arguments: Object.freeze(['-ilc']), command: 'printf "\\n<fishball-path>%s</fishball-path>\\n" "$PATH"', answer: /<fishball-path>(.*)<\/fishball-path>/,
    waitMs: 5000, maxBytes: 256 * 1024,
    folders: Object.freeze({ home: Object.freeze(['.local/bin', '.claude/local']), system: Object.freeze(['/opt/homebrew/bin', '/usr/local/bin']) }),
  }),
  /** This machine's processes, one a line: id, process group (on Windows the id again), command line. */
  list: Object.freeze({
    command: Object.freeze({
      other: Object.freeze(['ps', '-axww', '-o', 'pid=', '-o', 'pgid=', '-o', 'args=']),
      // Not Get-CimInstance: finding that cmdlet took PowerShell over twenty seconds on a machine with many modules.
      win32: Object.freeze(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', '([wmisearcher]"select ProcessId, CommandLine from Win32_Process").Get() | ForEach-Object { "$($_.ProcessId) $($_.ProcessId) $($_.CommandLine)" }']),
    }),
    end: (pid) => ['taskkill', '/T', '/F', '/PID', String(pid)],
    line: /^\s*(\d+)\s+(\d+)\s/, waitMs: 10_000, maxBytes: 16 * 1024 * 1024, everyMs: 100,
  }),
  /** How long opening a conversation may take. */
  openWaitMs: 60_000,
})

/** The place where Claude Code asks for approval (approver.js). */
export const APPROVER = Object.freeze({
  host: '127.0.0.1', secretBytes: 32, maxBodyBytes: 16 * 1024 * 1024, folder: 'fishball-approver-', file: 'mcp.json',
  server: Object.freeze({ name: 'fishball', version: '1' }),
  tool: Object.freeze({
    name: 'approve', description: 'Asks the managing agent whether a call may run.',
    inputSchema: Object.freeze({
      type: 'object', required: Object.freeze(['tool_name', 'input']),
      properties: Object.freeze({ tool_name: Object.freeze({ type: 'string' }), input: Object.freeze({ type: 'object' }), tool_use_id: Object.freeze({ type: 'string' }) }),
    }),
  }),
  status: Object.freeze({ ok: 200, accepted: 202, badRequest: 400, unauthorized: 401, wrongMethod: 405 }),
  stream: Object.freeze({ 'content-type': 'text/event-stream', 'cache-control': 'no-store' }),
  keepAlive: ': waiting\n\n', keepAliveMs: 30_000,
  /** How long the program itself waits for an answer; a request that is still open then is refused by the program. */
  waitMs: 7 * 24 * 60 * 60_000,
})

/** The logger's name. */
export const ENGINE_LOG = 'fishball-core-engines'

/** Log lines: `logger.warn(LOG.format, line, code)`; codes only, never a program's own text. */
export const LOG = Object.freeze({
  format: '%s (%s)',
  openFailed: 'engines: a program could not be opened',
  recordFailed: 'engines: a session record could not be written',
  watchFailed: 'engines: a session record could not be followed',
  promptFailed: 'engines: a message could not be delivered to a program',
  closeFailed: 'engines: a program did not close cleanly',
  answerFailed: 'engines: a program\'s request could not be answered',
  storeFailed: 'engines: a session could not be stored',
  leftover: 'engines: a program of an earlier run could not be ended',
  toolFailed: 'engines: a tool call failed',
  exited: 'engines: a program ended by itself',
  broken: 'engines: a program sent a message that could not be read',
})

export const MISUSE = Object.freeze({
  record: 'fishball-core engines: malformed session record',
  notListed: 'engines: this machine\'s processes could not be listed',
})
