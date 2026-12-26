/**
 * Vocabulary for the marks suite (DESIGN.md §28 "Hand over" row; the user's decisions of 2026-11-20, R1–R6). The marks
 * part is dsh-agent-connector's browser half: Hand over / Take back in the session header and the row menu, "Managed by
 * <agent>" beside the title, the managed mark on sidebar rows. The backend's relayed surface is the C-UI-BACKEND
 * suite's, reused; everything else is DSH's slot contracts, the requirements' words, fixture data or harness timing.
 */
import { packageDir } from 'dsh-connector-test-helpers/repo'
import { K3, SURFACE as BACKEND } from '../ui/constants.mjs'

export { BACKEND }
export { PLUG } from 'dsh-connector-test-helpers/static/icon-set'

/** The connector's browser entry (package.json exports ./client = client.js) and the marks part's chunk. */
export const CLIENT = Object.freeze({
  moduleId: 'dsh-agent-connector',
  dir: packageDir('dsh-connector'),
  entry: 'client.js',
  marksChunk: 'client.marks.js',
  /** The graph revision the fake module table hands the chunk loader (any value: no cache here). */
  rev: 'fbtest-marks',
})

/**
 * The marks part: its slot entry ids, its locale namespace, its words (en / zh templates, `{name}` the principal label),
 * its hook and class prefixes, and the running row mark's flip class.
 */
export const MARKS = Object.freeze({
  ids: Object.freeze({ handOver: 'dsh-connector-hand-over', notice: 'dsh-connector-hand-over-notice', managed: 'dsh-connector-managed' }),
  /** Ids no registration may carry. */
  oldIds: Object.freeze(['fishball-hand-over', 'fishball-managed']),
  namespace: 'dsh-connector-marks',
  words: Object.freeze({
    en: Object.freeze({ handOverTo: 'Hand over to {name}', handOverMany: 'Handover to…', takeBack: 'Take back', managedBy: 'Managed by {name}' }),
    zh: Object.freeze({ handOverTo: '交给 {name}', handOverMany: '交给…', takeBack: '收回', managedBy: '由 {name} 管理' }),
  }),
  fill: (template, name) => template.replace('{name}', name),
  hookPrefix: 'data-dsh-connector-',
  classPrefix: 'dshc-',
  oldHookPrefix: 'data-fishball-',
  oldClassPrefix: 'fb-',
  flip: 'dshc-flip',
  rowState: Object.freeze({ running: 'running', idle: 'idle' }),
  /** The connector row's log line when one of its chunks fails to load. */
  unavailable: 'part unavailable',
  warnType: 'warn',
  errorType: 'error',
})

/** The page's origin, and how the route table answers a missing path or method. */
export const PAGE_HOST = Object.freeze({ origin: 'http://127.0.0.1:43123', notFound: 404, methodNotAllowed: 405 })

/** DSH's slots the part fills (the slot contracts of the workspace, the conversation and the layout). */
export const SLOT = Object.freeze({
  overlay: 'shell.overlay',
  rowLeading: 'sidebar.session.row.leading',
  rowTrailing: 'sidebar.session.row.trailing',
  rowMenu: 'sidebar.workspaces.session.menu.item',
  /**
   * The session header's two seats: "Managed by <principal>" is title-adjacent in header.actions; Hand over /
   * Handover to… / Take back are in DSH's right-aligned header.utilities. Cases mount both as the one header DSH draws.
   */
  header: Object.freeze(['conversation.session.header.actions', 'conversation.session.header.utilities']),
  headerActions: 'conversation.session.header.actions',
  headerUtilities: 'conversation.session.header.utilities',
  /** The seats a managed or unmanaged session's controls are in. */
  connectorSeats: Object.freeze(['sidebar.session.row.leading', 'conversation.session.header.actions', 'conversation.session.header.utilities', 'sidebar.workspaces.session.menu.item']),
})

/** Data attributes and roles. */
export const ATTR = Object.freeze({
  yes: 'true',
  no: 'false',
  managedRow: 'data-dsh-connector-managed-row',
  rowState: 'data-dsh-connector-row-state',
  managedBy: 'data-dsh-connector-managed-by',
  takeBack: 'data-dsh-connector-take-back',
  handOver: 'data-dsh-connector-hand-over',
  handOverMany: 'data-dsh-connector-hand-over-many',
  target: 'data-dsh-connector-target',
  online: 'data-dsh-connector-online',
  confirm: 'data-dsh-connector-hand-over-confirm',
  refusal: 'data-dsh-connector-refusal',
  role: 'role',
  alert: 'alert',
  menuitem: 'menuitem',
  dialog: 'dialog',
  ariaLabel: 'aria-label',
  /** The fake Menu's item marker (world.mjs), carrying the item id the Menu was given. */
  menuItemId: 'data-fbtest-menu-item',
})
/** Host elements the cases look for. */
export const TAG = Object.freeze({ svg: 'svg', strong: 'strong', textarea: 'textarea', path: 'path' })
/** Element kinds a markup name would turn into if it were interpreted (HAND-EP-02 row 8). */
export const MARKUP_TAGS = Object.freeze(['b', 'script', 'i', 'img'])

/** English copy (the requirements' words). `{name}` is the principal label. */
export const TEXT = Object.freeze({
  takeBack: 'Take back',
  handoverMany: 'Handover to…',
  handOverTo: (label) => 'Hand over to ' + label,
  managedBy: (label) => 'Managed by ' + label,
  idPrefix: 'ID:',
  idLabel: (id) => 'ID: ' + id,
  online: 'online',
  offline: 'offline',
  fishballLabel: 'Hand over to Fishball',
  langs: Object.freeze(['en', 'zh']),
})

/** Refusal codes the backend answers (K3 from the declaration; the backend's own `operation-failed`). */
export const CODES = Object.freeze({
  handOver: Object.freeze([...K3.handOverCodes, BACKEND.code.operationFailed]),
  takeBack: Object.freeze([...K3.takeBackCodes, BACKEND.code.operationFailed]),
})

/** Fixture principals `[key, name, id]` and sessions. Not product values. */
const principal = (key, name, id) => Object.freeze({ key, name, id })
export const FIXTURE = Object.freeze({
  navigator: principal('fbtest-draw-pk-nav', 'Navigator', 'agent-nav'),
  nameless: principal('fbtest-draw-pk-x', null, 'agent-x'),
  /** A principal NAMED "ID: agent-y" by hand (HAND-EP-02 row 3a): plain text, no bold. */
  idNamed: principal('fbtest-draw-pk-y', 'ID: agent-y', 'agent-y'),
  markup: principal('fbtest-draw-pk-m', '<b>x</b><script>fbtest()</script>', 'agent-m'),
  fishball: principal('fbtest-draw-pk-f', 'Fishball', 'fishball-f'),
  indexer: principal('fbtest-draw-pk-i', 'Indexer', 'agent-i'),
  renamed: 'Cartographer',
  sessions: Object.freeze({ s1: 'fbtest-draw-s1', s2: 'fbtest-draw-s2' }),
  title: 'fbtest draw session',
  note: 'fbtest draw note: please watch the build',
  emptyNote: '',
  failure: 'fbtest draw: the hand-over service failed',
})

/** Expected counts, each named for its meaning. */
export const EXPECT = Object.freeze({ none: 0, once: 1, twice: 2 })

/** Installed SDK packages the page is built from (read only), and cordis LoggerLevel.DEBUG: every line. */
export const DSH = Object.freeze({
  cordis: '@deepseek-ai/cordis',
  react: 'react',
  primitives: '@deepseek-ai/dsh-client-ui-primitives',
  allLevels: 3,
})

/** Harness timing only (waiting, never an oracle). */
export const WAIT = Object.freeze({ settleRounds: 40, pollMs: 20, settleMs: 5000, quietMs: 300, testMs: 60000 })

/** The presence table (MARKS-DT-01): the connector's UI backend present or absent. */
export const PRESENCE = Object.freeze([
  Object.freeze({ rule: 2, label: 'C + B', backend: true, marks: true }),
  Object.freeze({ rule: 4, label: 'C, no UI backend', backend: false, marks: false }),
])

/**
 * MARKS-RUN rows (running-cases.mjs): the managed row's mark flips exactly while DSH's own row dot
 * spins (the lead's relay, 2026-11-29: dsh-client-ui-workspace 0.2.2-rc.3 Rows.tsx sessionStatuses
 * and tree.ts runningChildCount). DSH's words: the pending kinds that show a warning dot instead of
 * the spinner ('approval', 'plan-review', 'question'), one kind that does not ('other'), and the
 * CSS media feature the still mark follows. The session ids are fixture data.
 */
export const RUNNING = Object.freeze({
  id: 'MARKS-RUN',
  pending: Object.freeze({ approval: 'approval', planReview: 'plan-review', question: 'question', other: 'other' }),
  /** Direct subagents A and B of the row, A's own child G, and a session outside the row's tree. */
  sessions: Object.freeze({ childA: 'fbtest-run-child-a', childB: 'fbtest-run-child-b', grandchild: 'fbtest-run-grandchild', stranger: 'fbtest-run-stranger' }),
  /** A subagent's summary origin in DSH's sessions list. */
  subagentOrigin: 'subagent',
  /** A truthy `running` that is not the boolean true (DSH compares with === true). */
  truthyNotTrue: 1,
  reducedMotion: 'prefers-reduced-motion',
})

/**
 * MARKS-MULTI rows (multi-cases.mjs): one DSH with several agents. Fixture data only; the words are
 * MARKS.words / TEXT. `renamed` is the chosen agent's new name in a rename (or a swap) while the dialog is open.
 */
export const MULTI = Object.freeze({
  id: 'MARKS-MULTI',
  renamed: 'Indexer Prime',
})
