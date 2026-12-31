/**
 * A local engine's sessions behind the four calls the relay of a work session makes on a target's link (work-session/index.js):
 * `readResource`, `watchResource`, `onStatus`, `status`. The reader, its route and the page stay as they are, whatever runs the
 * session; the connector is not involved.
 *
 * The record keeps what the program told (record.js); a page of it is worded here as the connector's `RecordPage` is. An
 * approval's `allowed` becomes DSH's `allowed-once`, a question its text, its answers one text, and a file change `add` or
 * `edit` with no old text for a new file. The texts were masked before they were kept.
 */
import { LINK, MCP } from '../../contracts/constants.js'
import { diagnosticOf, REFUSAL } from './support.js'
import { LOG, RECORD, RECORD_LINK as L } from './constants.js'

const { type: TYPE, status: STATUS } = RECORD
const WAITS = Object.freeze([TYPE.approval, TYPE.question])
const refused = (code) => ({ ok: false, code })

const answerOf = (answers) => (answers ?? []).map(({ selected = [], custom }) => [...selected, ...(custom === undefined ? [] : [custom])].join(', ')).join('\n')
const diffOf = ({ path, change, old, new: text }) => (change === L.change.add ? { path, change, old: null, new: text } : { path, change: L.change.edit, old, new: text })

/** An entry as the page draws it. */
function shown({ answers, ...entry }) {
  if (entry.type === TYPE.approval && entry.decision === L.allowed) return { ...entry, decision: L.allowedOnce }
  if (entry.type === TYPE.question) return { ...entry, questions: entry.questions.map(({ question }) => question), ...(answers === undefined ? {} : { answer: answerOf(answers) }) }
  if (entry.diffs !== undefined) return { ...entry, diffs: entry.diffs.map(diffOf) }
  return entry
}

/** `value` as a whole number; undefined when absent, null when malformed. */
const wholeOf = (value) => (value === null ? undefined : /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null)

/** The session and the query of a record's uri (contracts `MCP.record.uri`). */
function viewOf(uri) {
  const [head, tail] = MCP.record.uri.split('{sessionId}')
  const [name, search = ''] = uri.slice(head.length).split('?', 2)
  return { sessionId: decodeURIComponent(name.slice(0, -tail.replace('{+view}', MCP.record.view).length)), params: new URLSearchParams(search) }
}

/**
 * @param {{recordOf: Function, port: {describe: Function}}} engine the hosted engine (hosted.js)
 * @param {{logger: {warn: Function}, timers?: {setTimeout: Function, clearTimeout: Function}}} ports
 */
export function createRecordLink(engine, { logger, timers = globalThis }) {
  async function readResource(uri) {
    const { sessionId, params } = viewOf(uri)
    const after = wholeOf(params.get('after'))
    const before = wholeOf(params.get('before'))
    if (after === null || before === null) return refused(MCP.refusal.invalidArguments)
    const [record, summary] = await Promise.all([engine.recordOf(sessionId), engine.port.describe(sessionId)])
    if (record === undefined || summary === undefined) return refused(REFUSAL.unknownSession)
    const { entries, next, more } = record.page({ after, before, id: params.get('entry') ?? undefined })
    const waiting = record.all().some(({ type, status }) => WAITS.includes(type) && status === STATUS.running)
    return {
      ok: true, title: summary.title, state: waiting ? L.state.waiting : summary.running ? L.state.running : L.state.idle,
      entries: entries.map(shown).sort((a, b) => a.pos - b.pos), next, more,
    }
  }

  /** `moved()` at most once per interval, at its end, so the last change is always covered. */
  function watchResource(uri, moved) {
    let timer
    let off = () => {}
    let ended = false
    const changed = () => {
      if (timer !== undefined) return
      timer = timers.setTimeout(() => { timer = undefined; moved() }, L.hintMs)
      timer?.unref?.()
    }
    engine.recordOf(viewOf(uri).sessionId).then((record) => {
      if (!ended && record !== undefined) off = record.onChange(changed)
    }).catch((error) => logger.warn(LOG.format, LOG.watchFailed, diagnosticOf(error)))
    return Object.freeze({
      /** Nothing to renew: the record is in this process. */
      renew() {},
      dispose() {
        ended = true
        off()
        timers.clearTimeout(timer)
      },
    })
  }

  return Object.freeze({ readResource, watchResource, onStatus: () => () => {}, status: () => ({ state: LINK.state.connected }) })
}
