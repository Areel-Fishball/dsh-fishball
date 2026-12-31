/**
 * Claude Code as an engine: the owner's own unmodified `claude`, by its documented flags alone (code.claude.com/docs/en/cli-reference),
 * its messages as the published types of @anthropic-ai/claude-agent-sdk 0.3.358 give them. No package of Anthropic's is used here.
 *
 * It runs with whatever sign-in the owner made in Claude Code itself: only whether there is one is asked (`claude auth status`),
 * nothing of it is read, and no key of this DSH's environment is passed on.
 *
 * Every call Claude Code would ask about reaches the approval path of Fishball (approver.js). What could let a call run
 * unasked is left out: `--setting-sources=` loads no settings, hooks, plugins, skills or agents of the user, the repository or the
 * folder, `--strict-mcp-config` no MCP server but the approver, and a fixed list of tools leaves out subagents, wake-ups and web
 * access (all seen on 2.1.358). Background commands are off, because Claude Code starts turns by itself when one ends. An
 * organization's managed settings still apply; a session is refused while their files hold allow rules.
 * Not seen from here, and so why this engine is experimental: managed settings that come from a device manager or a server.
 * Claude Code runs git commands that only read without asking, and git then runs what the folder's own configuration names
 * (`core.fsmonitor`, `diff.<name>.textconv`, …), a submodule's too. So every git command asks. Reading the configuration
 * instead would mean knowing for each command which repositories git will visit, at the moment it runs.
 * With the owner's full access it runs in its own mode for that, `bypassPermissions`, and none of this asks; the settings, hooks and
 * servers of the user and the folder stay unloaded as before.
 *
 * Claude Code has no documented message that ends a turn over stdin, so a stop ends the program, and the next message resumes
 * the conversation by its id. A message that comes during a turn is the next turn (hosted.js).
 */
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { openApprover } from './approver.js'
import { APPROVER, ENGINE, LOG, NOT_READY, NOT_READY_TEXT, PROGRAM, RECORD, REQUEST, SESSION } from './constants.js'
import { readLines } from './line-rpc.js'
import { ArgumentRefusal, diagnosticOf, REFUSAL, RefusalError } from './support.js'

const { type: TYPE, status: STATUS, tool: KIND } = RECORD

/** Claude Code's own words. */
const CLAUDE = Object.freeze({
  name: 'Claude Code', command: 'claude', minimum: '2.1.286',
  /** Where Claude Code keeps its settings and its sign-in, when the owner moved it. */
  environment: Object.freeze(['CLAUDE_CONFIG_DIR']), fixed: Object.freeze({ CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
    // Each command starts in the session's folder, not where the last one went: so it is known where one runs.
    CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR: '1' }),
  /** Whether there is a sign-in, without a helper program that the owner's settings may name: no session runs one. */
  account: Object.freeze({ arguments: Object.freeze(['--setting-sources=', 'auth', 'status']), waitMs: 20_000, maxBytes: 64 * 1024 }),
  arguments: Object.freeze([
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources=', '--strict-mcp-config',
    '--tools=Bash,Read,Edit,Write,Glob,Grep',
    // Servers that the sign-in itself may bring. The approver is asked by Claude Code, not by the model, and still works.
    '--disallowedTools=mcp__*',
  ]),
  /** How a session runs: edits in its folder unasked and every git command asked for, or, with the owner's full access, nothing asked. */
  access: Object.freeze({
    asking: Object.freeze(['--permission-mode', 'acceptEdits', `--settings=${JSON.stringify({ permissions: { ask: ['Bash(git)', 'Bash(git *)'] } })}`]),
    full: Object.freeze(['--permission-mode', 'bypassPermissions']),
  }),
  flag: Object.freeze({
    start: '--session-id', resume: '--resume', model: '--model', effort: '--effort', instructions: '--append-system-prompt',
    approver: '--permission-prompt-tool', servers: '--mcp-config',
  }),
  managed: Object.freeze({
    folder: Object.freeze({ darwin: '/Library/Application Support/ClaudeCode', win32: 'C:\\Program Files\\ClaudeCode', other: '/etc/claude-code' }),
    file: 'managed-settings.json', parts: 'managed-settings.d', extension: '.json', encoding: 'utf8',
  }),
  success: 'success', newConversation: 'resume_target_not_found',
  /** The reasons a start can fail for that the log may name. */
  failures: Object.freeze(['resume_target_not_found', NOT_READY.failed]), otherFailure: 'startup-failure',
  bash: 'Bash',
  /** The arguments of those two that name nothing of what is run or read beside the command and the file. */
  plain: Object.freeze({ Bash: Object.freeze(['command', 'description', 'timeout']), Read: Object.freeze(['file_path', 'offset', 'limit']) }),
  /** How a call reads to the manager; there is no sandbox, so a command is judged as one that may do anything. */
  tool: Object.freeze({ command: REQUEST.shell, other: (name) => `claude_${name}` }), outside: 'danger-full-access',
  kind: Object.freeze({ Bash: KIND.command, Read: KIND.read, Edit: KIND.edit, Write: KIND.edit, Glob: KIND.search, Grep: KIND.search }),
  text: Object.freeze({
    command: (command) => `Run: ${command}`,
    call: (name, title) => `${name}: ${title}`,
    rejected: 'The managing agent refused this call.',
    cancelled: 'The turn was stopped before this call was answered.',
    managed: (file) => `This machine's managed Claude Code settings (${file}) hold allow rules that let calls run without asking, which no session here may do. Use another engine.`,
    forgotten: 'Claude Code no longer has this session\'s conversation (it deletes old ones), so the session cannot go on. Start a new session, and tell it what it needs to know.',
  }),
})

const environmentOf = (programs) => ({ ...programs.environment(CLAUDE.environment), ...CLAUDE.fixed })

/** Why no session can start for want of a sign-in, or undefined. Of the answer only `loggedIn` is looked at. */
async function signInMissing(programs, program) {
  const { account } = CLAUDE
  try {
    const { loggedIn } = JSON.parse(await programs.output([program, ...account.arguments], { environment: environmentOf(programs), waitMs: account.waitMs, maxBytes: account.maxBytes }))
    return loggedIn === true ? undefined : NOT_READY.notSignedIn
  } catch { return NOT_READY.failed }
}

const refuse = (code, text) => { throw new ArgumentRefusal(code, text) }

/** The first file of the machine's managed settings with allow rules, or undefined; one that cannot be read counts as one. */
async function allowingSettings() {
  const { managed } = CLAUDE
  const folder = managed.folder[process.platform] ?? managed.folder.other
  const parts = await readdir(join(folder, managed.parts)).catch(() => [])
  const files = [join(folder, managed.file), ...parts.filter((name) => name.endsWith(managed.extension)).map((name) => join(folder, managed.parts, name))]
  for (const file of files) {
    let settings
    try { settings = JSON.parse(await readFile(file, managed.encoding)) } catch (error) {
      if (error?.code === RECORD.missingCode) continue
      return file
    }
    if ((settings?.permissions?.allow ?? []).length > 0) return file
  }
  return undefined
}

const titleOf = (input) => String(input?.command ?? input?.file_path ?? input?.pattern ?? input?.url ?? input?.query ?? input?.description ?? '')
const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).filter(({ type }) => type === 'text').map(({ text }) => text).join('\n'))

function diffsOf(name, input) {
  if (name === 'Edit') return [{ path: input.file_path, change: 'edit', old: input.old_string ?? '', new: input.new_string ?? '' }]
  if (name === 'Write') return [{ path: input.file_path, change: 'add', old: '', new: input.content ?? '' }]
  return undefined
}

/** One block of an assistant message as a record entry, or undefined for one that holds nothing to show. */
function entryOf(block, id) {
  if (block.type === 'text') return { id, type: TYPE.message, role: RECORD.role.assistant, text: block.text, status: STATUS.done }
  if (block.type === 'thinking') return block.thinking === '' ? undefined : { id, type: TYPE.reasoning, text: block.thinking, status: STATUS.done }
  if (block.type !== 'tool_use') return undefined
  const diffs = diffsOf(block.name, block.input)
  return {
    id: block.id, type: TYPE.tool, status: STATUS.running, name: block.name, kind: CLAUDE.kind[block.name] ?? KIND.other, title: titleOf(block.input), input: JSON.stringify(block.input),
    ...(diffs === undefined ? {} : { diffs }),
  }
}

/** The call as DSH's own tool would take it, when it holds nothing more (requests.js `plain`). */
function plainOf(name, input) {
  if (!Object.hasOwn(CLAUDE.plain, name) || !Object.keys(input ?? {}).every((key) => CLAUDE.plain[name].includes(key))) return {}
  if (name === CLAUDE.bash) return typeof input.command === 'string' ? { plain: { toolName: CLAUDE.tool.command, args: { command: input.command } } } : {}
  return typeof input.file_path === 'string' ? { plain: { toolName: REQUEST.read, args: input } } : {}
}

/**
 * One run of the program. @returns `{ask(text), end(), startup}`: `startup` resolves with undefined once the program is ready for
 * its first message, or with why it ended before that.
 */
async function launch({ programs, program, cwd, conversation, model, effort, fullAccess, instructions, host, onMessage, onBroken, onExit }) {
  const approver = await openApprover(async ({ tool_name: name, input, tool_use_id: callId }) => {
    const title = titleOf(input)
    const about = String(input?.description ?? '')
    const answer = await host.approve(name === CLAUDE.bash && typeof input?.command === 'string'
      // The whole input is what an allow lets through, so all of it is shown.
      ? { callId, toolName: CLAUDE.tool.command, args: input, reason: about, mode: CLAUDE.outside, workdir: cwd, summary: CLAUDE.text.command(input.command), ...plainOf(name, input) }
      : { callId, toolName: CLAUDE.tool.other(name), args: input ?? {}, reason: about, mode: CLAUDE.outside, summary: CLAUDE.text.call(name, title), ...plainOf(name, input) })
    if (answer.outcome === SESSION.answer.allowed) return { behavior: 'allow', updatedInput: input }
    return { behavior: 'deny', message: answer.outcome === SESSION.answer.cancelled ? CLAUDE.text.cancelled : answer.reason || CLAUDE.text.rejected }
  })
  const { flag } = CLAUDE
  const given = (name, value) => (value === undefined ? [] : [name, value])
  let run
  try {
    run = programs.spawn([
      program, ...CLAUDE.arguments, ...(fullAccess ? CLAUDE.access.full : CLAUDE.access.asking), ...conversation, flag.approver, approver.tool, flag.servers, approver.config, flag.instructions, instructions,
      ...given(flag.model, model), ...given(flag.effort, effort),
    ], { cwd, environment: environmentOf(programs) })
  } catch (error) {
    await approver.close()
    throw error
  }
  run.stdin.on('error', () => {})
  let failed
  readLines(run.stdout, (line) => {
    let message
    try { message = JSON.parse(line) } catch { return }
    failed ??= message?.startup_failure_reason
    onMessage(message ?? {})
  }, (error) => {
    onBroken(error)
    void run.end().catch(() => {})
  })
  const gone = run.done.then(() => {}, () => {}).then(async () => {
    await approver.close()
    onExit()
  })
  // A program that ends at once may still have listed the tool; it says why it ends before that.
  const ready = approver.asked.then(() => (failed === undefined ? undefined : gone.then(() => failed)))
  return Object.freeze({
    startup: Promise.race([ready, gone.then(() => failed ?? NOT_READY.failed), new Promise((resolve) => { setTimeout(resolve, PROGRAM.openWaitMs, NOT_READY.failed).unref() })]),
    ask: (text) => { run.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null }) + '\n') },
    async end() {
      await run.end()
      await gone
    },
  })
}

/** One conversation (hosted.js says what a driver answers). */
async function open({ programs, program, cwd, nativeId, hasWorked, model, effort, fullAccess, instructions, host, logger }) {
  const missing = await signInMissing(programs, program)
  if (missing !== undefined) refuse(REFUSAL.featureOff, NOT_READY_TEXT[missing](CLAUDE.name))
  const allowing = fullAccess ? undefined : await allowingSettings()
  if (allowing !== undefined) refuse(REFUSAL.forbidden, CLAUDE.text.managed(allowing))
  const conversationId = nativeId ?? randomUUID()
  let over = false
  let ready = false
  /** The manager stopped the turn: the program is ending, and what it still says is no turn's end. */
  let stopping = false
  let running

  const told = {
    assistant({ uuid, message, parent_tool_use_id: parent }) {
      for (const [index, block] of message.content.entries()) {
        const entry = entryOf(block, `${uuid}-${index}`)
        if (entry !== undefined) host.put({ ...entry, ...(parent ? { parent } : {}) })
      }
    },
    user({ message }) {
      if (!Array.isArray(message.content)) return
      for (const { type, tool_use_id: id, content, is_error: failed } of message.content) {
        if (type === 'tool_result') host.put({ id, output: textOf(content), status: failed ? STATUS.failed : STATUS.done })
      }
    },
    result({ subtype, is_error: failed, result, errors }) {
      if (subtype === CLAUDE.success && !failed) host.turnEnded({ outcome: SESSION.outcome.completed })
      else host.turnEnded({ outcome: SESSION.outcome.failed, message: errors?.join('\n') || result || subtype })
    },
  }
  const run = (conversation) => launch({
    programs, program, cwd, conversation, model, effort, fullAccess, instructions, host,
    onMessage(message) { if (ready && !stopping && Object.hasOwn(told, message.type)) told[message.type](message) },
    onBroken(error) { if (ready && !stopping) host.broken(error) },
    onExit() {
      if (!ready || over) return
      if (stopping) host.turnEnded({ outcome: SESSION.outcome.stopped })
      host.exited()
    },
  })

  try {
    const { start, resume } = CLAUDE.flag
    running = await run([nativeId === undefined ? start : resume, conversationId])
    let failure = await running.startup
    if (failure === CLAUDE.newConversation) {
      if (hasWorked) refuse(REFUSAL.operationFailed, CLAUDE.text.forgotten)
      // Stopped before Claude Code had written anything: the same conversation, still empty.
      await running.end()
      running = await run([start, conversationId])
      failure = await running.startup
    }
    if (failure !== undefined) {
      // Its other reasons are its own words, which stay out of the log.
      logger.warn(LOG.format, LOG.openFailed, CLAUDE.failures.includes(failure) ? failure : CLAUDE.otherFailure)
      refuse(REFUSAL.operationFailed, NOT_READY_TEXT[NOT_READY.failed](CLAUDE.name))
    }
    ready = true
  } catch (error) {
    await running?.end().catch(() => {})
    if (error instanceof RefusalError) throw error
    logger.warn(LOG.format, LOG.openFailed, diagnosticOf(error))
    throw new ArgumentRefusal(REFUSAL.operationFailed, NOT_READY_TEXT[NOT_READY.failed](CLAUDE.name))
  }

  return Object.freeze({
    nativeId: conversationId,
    async prompt(text) { running.ask(text) },
    // The turn ends once the program has: a message before that would go to one that is ending.
    async interrupt() {
      stopping = true
      await running.end()
    },
    async close() {
      over = true
      await running.end()
    },
  })
}

export const claude = Object.freeze({
  id: ENGINE.claude, name: CLAUDE.name, command: CLAUDE.command, minimum: CLAUDE.minimum, environment: CLAUDE.environment,
  /** Claude Code lists its models only with a sign-in at work, so a name is passed on as given. */
  async offers({ programs, program }) {
    const reason = await signInMissing(programs, program)
    return { ...(reason === undefined ? {} : { reason }), models: [] }
  },
  // It finishes its turn even after this DSH was killed. Its conversation's id and the approver's name are on its command line.
  leftoverMarks: (nativeId) => [nativeId, `mcp__${APPROVER.server.name}__${APPROVER.tool.name}`],
  open,
})
