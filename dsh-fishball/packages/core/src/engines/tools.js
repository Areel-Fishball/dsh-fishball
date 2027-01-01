/**
 * The work-session tools of this machine's coding agents, under the names a DSH's connector has for its own (contracts `MCP.tools`),
 * so everything of Fishball that works through a target's tools works with them unchanged. What an engine cannot do is not offered:
 * no presets, no standing grants, no attachments, no prompts shown elsewhere.
 */
import { APPROVAL, MCP } from '../../contracts/constants.js'
import { LOG, PLACE, TOOLS } from './constants.js'
import { placeOf } from './place.js'
import { ArgumentRefusal, diagnosticOf, REFUSAL, RefusalError } from './support.js'
import { closeWorktree, openWorktree, WORKTREE, WorktreeError } from './worktree.js'

const { tools: T } = MCP
const { text: TEXT, limits: LIMITS } = TOOLS

const object = (properties, required = Object.keys(properties), description) => Object.freeze({ type: 'object', properties: Object.freeze(properties), required: Object.freeze(required), additionalProperties: false, ...(description === undefined ? {} : { description }) })
const string = (description) => Object.freeze({ type: 'string', ...(description === undefined ? {} : { description }) })
const integer = (description) => Object.freeze({ type: 'integer', ...(description === undefined ? {} : { description }) })
const boolean = () => Object.freeze({ type: 'boolean' })
const array = (items, description) => Object.freeze({ type: 'array', items, ...(description === undefined ? {} : { description }) })
const sessionId = () => string(TEXT.sessionId)
const attachments = () => array(string(), TEXT.attachments)

const DEFINITIONS = Object.freeze({
  [T.sessionsList]: object({ limit: integer() }, []),
  [T.workspacesList]: object({}),
  [T.modelsList]: object({}),
  [T.sessionStart]: object({
    folder: string(TEXT.folder), title: string(), message: string(), engine: string(TEXT.engine), model: string(TEXT.model), reasoningEffort: string(TEXT.effort), attachments: attachments(), worktree: string(TEXT.worktree),
  }, ['folder', 'title', 'message']),
  [T.worktreeClose]: object({ repository: string(), worktree: string(TEXT.worktree), merge: boolean(), message: string() }),
  [T.sessionMessage]: object({ sessionId: sessionId(), message: string(), attachments: attachments() }, ['sessionId', 'message']),
  [T.sessionRedirect]: object({ sessionId: sessionId(), message: string(), attachments: attachments() }, ['sessionId', 'message']),
  [T.sessionStop]: object({ sessionId: sessionId(), reason: string() }, ['sessionId']),
  [T.sessionRead]: object({
    sessionId: sessionId(), maxMessages: integer(), maxBytes: integer(),
    [MCP.workTurn.checkField]: object({ assignmentId: string(), turnSeq: integer() }, undefined, TEXT.checkTurn),
  }, ['sessionId', 'maxMessages', 'maxBytes']),
  [T.sessionRelease]: object({ sessionId: sessionId(), reason: string() }),
  [T.approvalsList]: object({ sessionId: sessionId() }),
  [T.approvalAnswer]: object({
    sessionId: sessionId(), approvalId: string(), offerId: string(),
    answer: object({ decision: Object.freeze({ type: 'string', enum: Object.freeze([APPROVAL.decision.allow, APPROVAL.decision.reject]) }), risk: string(), reason: string(TEXT.reason) }, ['decision', 'reason']),
  }),
  [T.questionAnswer]: object({
    sessionId: sessionId(), questionId: string(TEXT.questionId), offerId: string(),
    answers: array(object({ id: string(), selected: array(string()), custom: string() }, ['id', 'selected'])),
  }),
})

/** The tools as a target lists them. */
export const ENGINE_TOOLS = Object.freeze(Object.entries(DEFINITIONS).map(([name, inputSchema]) => Object.freeze({ name, description: TEXT.tools[name], inputSchema })))

const IS = Object.freeze({
  string: (value) => typeof value === 'string', integer: Number.isSafeInteger, boolean: (value) => typeof value === 'boolean', array: Array.isArray,
  object: (value) => value !== null && typeof value === 'object' && !Array.isArray(value),
})
/** Where `value` breaks `schema` (the few words used above), or undefined. */
function problemIn(schema, value, at) {
  if (!IS[schema.type](value)) return TEXT.wrongType(at, schema.type)
  if (schema.enum !== undefined && !schema.enum.includes(value)) return TEXT.notListed(at, schema.enum)
  if (schema.type === 'array') return value.map((item, index) => problemIn(schema.items, item, `${at}[${index}]`)).find((problem) => problem !== undefined)
  if (schema.type !== 'object') return undefined
  const under = (name) => (at === '' ? name : `${at}.${name}`)
  const missing = schema.required.find((name) => value[name] === undefined)
  if (missing !== undefined) return TEXT.missing(under(missing))
  for (const [name, item] of Object.entries(value)) {
    if (!Object.hasOwn(schema.properties, name)) return TEXT.unknown(under(name))
    const problem = item === undefined ? undefined : problemIn(schema.properties[name], item, under(name))
    if (problem !== undefined) return problem
  }
  return undefined
}

/**
 * @param engine - hosted.js; `store` - store.js; `requests` - requests.js
 * @param programs - program.js: the owner's home and environment
 * @param dshHome - `() => string | undefined`
 * @returns `call(name, args)`: the tool's answer, `{ok: true, …}` or `{ok: false, code, message?}`; it never rejects
 */
export function createEngineTools({ engine, store, requests, programs, dshHome, logger }) {
  const { port } = engine
  const managed = () => store.all().filter((row) => row.managed).sort((a, b) => b.startedAt - a.startedAt)

  /** The engine a start names, or the only one that is on. */
  async function engineFor(given) {
    const on = engine.enabled()
    if (on.length === 0) throw new ArgumentRefusal(REFUSAL.featureOff, TEXT.noneOn)
    if (given === undefined && on.length > 1) throw new ArgumentRefusal(REFUSAL.invalidArguments, TEXT.whichEngine(on))
    if (given !== undefined && !engine.ids.includes(given)) throw new ArgumentRefusal(REFUSAL.invalidArguments, TEXT.whichEngine(engine.ids))
    return given ?? on[0]
  }
  /** Git's own reason goes to the caller; any other failure is `operation-failed`. */
  const byGit = (run, text) => run.catch((error) => { throw error instanceof WorktreeError ? new ArgumentRefusal(REFUSAL.conflict, text(error.message)) : error })
  const sent = async (send, args) => ({ ...await send({ sessionId: args.sessionId, message: args.message, attachments: args.attachments }) })

  const bodies = {
    [T.sessionsList]: ({ limit = LIMITS.sessions }) => ({
      sessions: managed().slice(0, Math.max(0, limit)).map(({ sessionId: id }) => {
        const { title, engine: name, running } = port.describe(id)
        // A request waits on its manager, not on the owner, so no session here counts as waiting for the owner.
        return { sessionId: id, title, engine: name, workspaceId: null, running, runningSubagents: 0, pendingInteraction: false }
      }),
    }),
    [T.workspacesList]: () => ({ folders: [...new Set(store.all().sort((a, b) => b.startedAt - a.startedAt).map(({ cwd, project }) => project ?? cwd))].slice(0, LIMITS.folders) }),
    [T.modelsList]: async () => ({ engines: await engine.status() }),
    async [T.sessionStart]({ engine: given, folder, title, message, model, reasoningEffort, attachments: files, worktree: name }) {
      if (name !== undefined && !WORKTREE.name.test(name)) throw new ArgumentRefusal(REFUSAL.invalidArguments, WORKTREE.text.name)
      if (title.trim() === '') throw new ArgumentRefusal(REFUSAL.invalidArguments, TEXT.missing('title'))
      const engineId = await engineFor(given)
      const place = await placeOf(folder, { dshHome: dshHome(), home: programs.home(), env: programs.environment(PLACE.settings.map(({ variable }) => variable)) })
      const made = name === undefined ? undefined : await byGit(openWorktree(place, name), TEXT.notOpened)
      const { from = null, ...worktree } = made ?? {}
      return {
        managed: true, engine: engineId, ...(made === undefined ? {} : { worktree: { ...worktree, ...(from === null ? {} : { from }) } }),
        ...await port.start({ engine: engineId, cwd: made?.folder ?? place, project: place, title: [...title].slice(0, LIMITS.titleChars).join(''), message, model, reasoningEffort, attachments: files }),
      }
    },
    [T.worktreeClose]: ({ repository, worktree, merge, message }) => byGit(closeWorktree({ repository, name: worktree, merge, message }), TEXT.notClosed),
    [T.sessionMessage]: (args) => sent(port.message, args),
    [T.sessionRedirect]: (args) => sent(port.redirect, args),
    async [T.sessionStop]({ sessionId: id }) { await port.stop({ sessionId: id }); return { stopped: true } },
    async [T.sessionRead]({ sessionId: id, [MCP.workTurn.checkField]: turn, maxMessages, maxBytes }) {
      return turn === undefined ? port.read({ sessionId: id, maxMessages, maxBytes }) : { current: port.isCurrentTurn(id, turn) }
    },
    async [T.sessionRelease]({ sessionId: id }) { await port.release({ sessionId: id }); return { sessionId: id, managed: false } },
    [T.approvalsList]: ({ sessionId: id }) => {
      if (store.get(id)?.managed !== true) throw new RefusalError(REFUSAL.unknownSession)
      return { approvals: requests.list(id) }
    },
    async [T.approvalAnswer](args) { await requests.answerApproval(args); return { accepted: true } },
    async [T.questionAnswer](args) { await requests.answerQuestion(args); return { accepted: true } },
  }

  return async function call(name, args) {
    if (!Object.hasOwn(bodies, name)) return { ok: false, code: REFUSAL.unsupportedOperation }
    const problem = problemIn(DEFINITIONS[name], args, '')
    if (problem !== undefined) return { ok: false, code: REFUSAL.invalidArguments, message: problem }
    try { return { ok: true, ...await bodies[name](args) } } catch (error) {
      if (error instanceof RefusalError) return { ok: false, code: error.code, ...(error.detail === undefined ? {} : { message: error.detail }) }
      logger.warn(LOG.format, LOG.toolFailed, diagnosticOf(error))
      return { ok: false, code: REFUSAL.operationFailed }
    }
  }
}
