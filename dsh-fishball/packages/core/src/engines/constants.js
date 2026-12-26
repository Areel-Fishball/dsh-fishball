/**
 * The outside engines' own fixed values: their names, their session store and record, the
 * line protocol, the programs and what a program may see of this process. Each driver keeps its protocol's words in its own
 * module.
 */

/** The engines, as session_start's `engine` and the settings name them. */
export const ENGINE = Object.freeze({ codex: 'codex', claude: 'claude' })

/** Why an engine cannot start a session now (models_list `engines[].reason`). */
export const NOT_READY = Object.freeze({
  off: 'off', notInstalled: 'not-installed', tooOld: 'too-old', notSignedIn: 'not-signed-in', failed: 'failed',
})

/** The refusal's text for each (English: a model reads it). */
export const NOT_READY_TEXT = Object.freeze({
  [NOT_READY.off]: (name) => `${name} is switched off. The owner switches it on in Fishball's settings.`,
  [NOT_READY.notInstalled]: (name) => `${name} was not found on this machine. The owner installs it, or sets its path in Fishball's settings.`,
  [NOT_READY.tooOld]: (name, minimum) => `${name} is older than ${minimum}. The owner updates it.`,
  [NOT_READY.notSignedIn]: (name) => `${name} is not signed in on this machine. The owner signs in in ${name} itself; nothing here reads, stores or passes on a sign-in or an API key.`,
  [NOT_READY.failed]: (name) => `${name} did not answer.`,
})

export const REFUSED_TEXT = Object.freeze({
  unknownEngine: (known) => `engine must be one of: ${known.join(', ')}.`,
  preset: 'preset belongs to DSH\'s own sessions: omit it for another engine.',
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
  /** How a request a program made was answered (hosted.js `bind`). */
  answer: Object.freeze({ allowed: 'allowed', rejected: 'rejected', cancelled: 'cancelled' }),
  /** The longest reason a turn's end carries. */
  reasonBytes: 2048,
  /** `turnFinal.reason` and `stop.kind`: DSH's own turn end words, which the board reads. */
  endKind: Object.freeze({ completed: 'completed', stopped: 'aborted', failed: 'error', interrupted: 'interrupted' }),
  text: Object.freeze({
    interrupted: 'the turn was interrupted: its DSH stopped or restarted, and it did not finish; any request it was waiting on is closed',
    stopped: 'the turn was stopped',
    failed: 'the turn failed',
    exited: (name) => `${name} ended before the turn was finished`,
    heldLost: (reason) => `The message that waited for the next turn was not delivered, because the program could not be opened again${reason === '' ? '.' : `: ${reason}`}`,
    broken: (name) => `${name} sent a message that Fishball cannot read, so its program was ended. The next message goes on with the same conversation.`,
  }),
  /** What an outside agent is told of where it works. `message_agent` is DSH's own, so the last message is the report. */
  instructions: [
    'You are a work session. An agent on the owner\'s behalf started you and reads your answers; the owner does not see this conversation directly.',
    'Work only in this folder and what the message names. Your last message of a turn is your report: say what you did, what you checked and what is left, complete in itself.',
    'If you need a decision, end your turn with the question. When a call is refused, read the reason and find another way inside the task, or say what is blocked.',
  ].join('\n'),
})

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
      win32: Object.freeze(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ProcessId) $($_.CommandLine)" }']),
    }),
    end: (pid) => ['taskkill', '/T', '/F', '/PID', String(pid)],
    line: /^\s*(\d+)\s+(\d+)\s/, waitMs: 10_000, maxBytes: 16 * 1024 * 1024, everyMs: 100,
  }),
  /** `--show-scope` tells the folder's own settings from the owner's. */
  git: Object.freeze({
    command: 'git', arguments: Object.freeze(['config', '--null', '--show-scope', '--includes', '--list']), scopes: Object.freeze(['local', 'worktree']), waitMs: 10_000, maxBytes: 4 * 1024 * 1024,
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
  exited: 'engines: a program ended by itself',
  broken: 'engines: a program sent a message that could not be read',
})

export const MISUSE = Object.freeze({
  unbound: 'engines: a session was started before its approvals were bound',
  gitTooLong: 'engines: a git configuration is too long to be read whole',
})
