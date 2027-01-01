/**
 * A work session's record as a connector answers it (mcp-schema README "Session record": `RecordEntry`, `RecordPage`), under the
 * hand of a case: `put` adds an entry or changes one, `page(params)` reads it. Data and the contract's paging only.
 */
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'

export const { type: TYPE, role: ROLE, kind: KIND, status: STATUS, turnState: TURN, outcome: OUTCOME, level: LEVEL, state: STATE, query: QUERY } = K1.RECORD

/** When the work session did its first thing (epoch ms); each new entry is a second later. */
export const BEGAN_AT = 1_700_000_000_000
const STEP_MS = 1_000
export const TITLE = 'fbtest work title'
const ELLIPSIS = '…'

/** The members of an entry a page cuts when they are long. */
const TEXTS = Object.freeze(['text', 'output', 'input'])

export class RecordBook {
  #entries = new Map()
  #turn = 0
  #named = 0
  /** Every state the record went through, one per `put`: the entries as they stood then. */
  history = []

  /** @param {{title?: string, state?: string, pageEntries?: number, textChars?: number}} [options] `pageEntries` a page's most, `textChars` where a page cuts a text */
  constructor({ title = TITLE, state = STATE.running, pageEntries = K1.RECORD.limits.pageEntries, textChars = K1.RECORD.limits.textBytes } = {}) {
    Object.assign(this, { title, state, pageEntries, textChars, seq: 0, pos: 0 })
  }

  /** Adds an entry, or changes the one with this `id`: it keeps its place and its time, and gets the newest `seq`. */
  put({ id = `e-${++this.#named}`, ...fields }) {
    const before = this.#entries.get(id)
    const entry = { pos: before?.pos ?? ++this.pos, at: before?.at ?? BEGAN_AT + this.pos * STEP_MS, turn: this.#turn, ...before, ...fields, id, seq: ++this.seq }
    this.#entries.set(id, entry)
    this.history.push(this.all())
    return entry
  }
  all() { return [...this.#entries.values()].sort((a, b) => a.pos - b.pos) }
  get(id) { return this.#entries.get(id) }

  // ---- what a session does
  /** The next turn starts, as a DSH's record tells it: an entry of its own. */
  start() { this.#turn += 1; this.state = STATE.running; return this.put({ id: `turn-${this.#turn}`, type: TYPE.turn, state: TURN.started }) }
  /** The turn ends: another entry, as a DSH's record tells it. */
  end(outcome = OUTCOME.completed, more = {}) { this.state = STATE.idle; return this.put({ id: `turn-${this.#turn}-end`, type: TYPE.turn, state: TURN.ended, outcome, ...more }) }
  /** The turn ends as this computer's agents tell it: the entry of its start changes. */
  endInPlace(outcome = OUTCOME.completed, more = {}) { this.state = STATE.idle; return this.put({ id: `turn-${this.#turn}`, state: TURN.ended, outcome, ...more }) }
  hear(text, more = {}) { return this.put({ type: TYPE.message, role: ROLE.principal, text, ...more }) }
  say(text, more = {}) { return this.put({ type: TYPE.message, role: ROLE.assistant, text, ...more }) }
  call(more = {}) { return this.put({ type: TYPE.tool, name: 'bash', kind: KIND.command, title: 'ls', input: JSON.stringify({ command: 'ls' }), status: STATUS.running, ...more }) }

  // ---- how it is read
  #shown(entry, chars) {
    const long = TEXTS.filter((name) => typeof entry[name] === 'string' && entry[name].length > chars)
    return long.length === 0 ? entry : { ...entry, ...Object.fromEntries(long.map((name) => [name, entry[name].slice(0, chars) + ELLIPSIS])), truncated: true }
  }
  /** One read: the newest page, the one before a `pos`, what changed after a `seq`, or one entry uncut. */
  page(params = new URLSearchParams()) {
    const [one, after, before] = [QUERY.entry, QUERY.after, QUERY.before].map((name) => params.get(name))
    const answer = { ok: true, title: this.title, state: this.state }
    const shown = (entries) => entries.map((entry) => this.#shown(entry, this.textChars))
    if (one !== null) return { ...answer, entries: this.all().filter(({ id }) => id === one), more: false }
    if (after !== null) {
      const changed = this.all().filter(({ seq }) => seq > Number(after)).sort((a, b) => a.seq - b.seq)
      const page = changed.slice(0, this.pageEntries)
      const more = page.length < changed.length
      return { ...answer, entries: shown(page).sort((a, b) => a.pos - b.pos), next: more ? page.at(-1).seq : this.seq, more }
    }
    const standing = before === null ? this.all() : this.all().filter(({ pos }) => pos < Number(before))
    return { ...answer, entries: shown(standing.slice(-this.pageEntries)), more: standing.length > this.pageEntries, ...(before === null ? { next: this.seq } : {}) }
  }
}
