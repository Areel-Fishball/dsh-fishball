/** What the first-run guide's requirements name (R2, R4 to R7), and the values its fixtures use. Expected values are never read from the implementation. */
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'

const route = (path) => path.slice(1)

/** DSH's onboarding slot and the orders the guide stands between: DSH's welcome notice and its provider step. */
export const STEP = Object.freeze({ slot: 'settings.onboarding', id: 'fishball-guide', after: -100, before: 0 })
export const SETTING = Object.freeze({ form: 'fishball-core', done: 'guideDone' })
export const HOOK = Object.freeze({ phase: 'data-fishball-guide-phase', skip: 'data-fishball-guide-skip', next: 'data-fishball-guide-next', say: 'data-fishball-guide-say', prompt: 'data-fishball-guide-prompt', model: 'data-fishball-guide-model', join: 'data-fishball-guide-join', field: 'data-fishball-guide-field', says: 'data-fishball-guide-says', unsent: 'data-fishball-guide-unsent',
  target: 'data-fishball-guide-target', state: 'data-fishball-guide-state' })
/** The guide's state on `<html>`, for the desktop app. */
export const STATE = Object.freeze({ mark: 'data-fishball-guide', cover: 'cover', open: 'open' })
/** The desktop app's page over this one: how the address says so, and the event that says that it goes, with its fish's place or none. */
export const COVER = Object.freeze({ hash: '#cover=1', event: 'fishball:uncover', place: Object.freeze({ x: 311, y: 222, size: 96 }) })
export const WINDOW = Object.freeze({ width: 1200, height: 800 })
/** Without the event: frames drawn for less than `leastMs` don't uncover the guide yet, for `mostMs` they do. `gapMs` between two frames is no drawing. */
export const FRAME = Object.freeze({ everyMs: 16, leastMs: 3500, mostMs: 6000, gapMs: 5000, rates: Object.freeze([8, 33]) })
/** The composer's dock, where the guide learns the composer's actions of each session. */
export const DOCK = 'conversation.input.dock'
/** What a composer holds, as much of DSH's InputState as the guide may read (dsh-client-ui-conversation contract/input.d.ts, 0.3.0-rc.5). */
export const EMPTY_INPUT = Object.freeze({ draft: '', attachmentIds: Object.freeze([]), draftRev: 0, phase: 'plain', occurrences: Object.freeze([]), queue: Object.freeze([]) })
/** DSH's composer actions that change what it holds or send it (InputActions, without setDraft and submit). */
export const INPUT_EDITS = Object.freeze(['insertQuote', 'insertText', 'addAttachments', 'removeAttachment', 'pruneAttachments'])
/** An unsent message of the owner, and drafts of only blank characters. */
export const UNSENT = Object.freeze({ draft: 'FBTEST half a thought', files: Object.freeze(['fbtest-file-1', 'fbtest-file-2']), blank: ' \n\t\u3000 ' })
/** What the alert must say in each language: the main session, and that something is not sent. */
export const UNSENT_SAYS = Object.freeze({ en: Object.freeze([/main session/i, /unsent|(?:not|n[’']t)(?: \w+)? sent/i]), zh: Object.freeze([/主会话/, /[没未][\u4e00-\u9fff]{0,2}发/]) })
export const LANGS = Object.freeze(['zh', 'en'])

export const MODEL = Object.freeze({ form: 'agent-default-model', provider: 'fbtest-provider', other: 'fbtest-other', id: 'fbtest-model', second: 'fbtest-second' })
/** DSH's catalog answer (dsh-api-settings-controller ModelCatalog). */
export const catalogOf = (groups, failures = []) => ({ default: { provider: MODEL.provider, model: MODEL.id }, routableProviders: groups.map(({ id }) => id), groups, failures })
export const GROUPS = Object.freeze([
  { id: MODEL.provider, name: 'FBTEST Provider', models: [{ id: MODEL.id, name: 'FBTEST Model', reasoning: { efforts: [{ id: 'high', name: 'High' }] } }] },
  { id: MODEL.other, name: 'FBTEST Other', models: [{ id: MODEL.second, name: 'FBTEST Second' }] },
])

/** Core's target routes as a page-relative address, and what they answer. */
export const TARGET = Object.freeze({
  route: Object.freeze({ list: route(SEAM_TARGETS.route.list), add: route(SEAM_TARGETS.route.add), remove: route(SEAM_TARGETS.route.remove), retry: route(SEAM_TARGETS.route.retry) }),
  state: SEAM_TARGETS.state, http: SEAM_TARGETS.http,
  id: (n) => 'fbtest-target-' + n, epoch: 'fbtest-epoch-1',
  /** The credential name of target `n`, as the requirement spells it. */
  tokenRef: (n) => `FISHBALL_TARGET_TOKEN_fbtest_target_${n}__fbtest_epoch_1`,
  endpoint: '/api/agent/mcp',
  refused: Object.freeze({ state: 'token-refused', code: 'TOKEN_REFUSED' }), unreachable: Object.freeze({ state: 'target-unreachable', code: 'TARGET_UNREACHABLE' }),
  incompatible: Object.freeze({ state: 'target-unreachable', code: 'TARGET_INCOMPATIBLE' }), unproven: Object.freeze({ state: 'target-unreachable', code: 'TARGET_UNPROVEN' }),
  refusals: Object.freeze(['target-duplicate', 'target-invalid', 'target-insecure']),
})
export const TYPED = Object.freeze({ url: 'http://127.0.0.1:5173', token: 'dsht_fbtest_right', wrong: 'dsht_fbtest_wrong' })
/** How soon an open guide asks again for a catalog that was never read, and a time in which any polling would show. */
export const CATALOG = Object.freeze({ againMs: 5000, quietMs: 20_000 })
/** Virtual time: one step of the fake clock, how soon a DSH answers, and longer than any attempt may take. */
export const TIME = Object.freeze({ stepMs: 100, answersMs: 700, laterMs: 3000, shortMs: 300, attemptMs: 60_000, fadeMs: 2000 })

export const PLUGIN = Object.freeze({
  route: Object.freeze({ list: 'api/fishball/recommended', folder: 'api/fishball/plugins/folder' }), category: 'memory',
  spec: (folder) => 'file:/fbtest-packed' + folder.replace(/\W+/g, '-') + '.tgz',
  /** DSH's plugin manager: every problem of an inspection, every error of a change, every kind of a failed run (dsh-plugin-manager types.d.ts, 0.3.0-rc.5). */
  problems: Object.freeze(['invalid-spec', 'not-found', 'not-a-package', 'not-a-bundle', 'network', 'unknown']),
  errors: Object.freeze(['unknown-plugin', 'invalid-spec', 'already-installed', 'ambiguous-install', 'not-bundle', 'not-removable', 'stop-profile', 'bundle-in-use', 'incompatible-version', 'unsupported-platform', 'unexpected-package', 'operation-error']),
  kinds: Object.freeze(['pnpm-missing', 'timeout', 'not-found', 'no-matching-version', 'network', 'disk-full', 'permission', 'integrity', 'unknown']),
  /** What core's folder route can refuse with (core src/plugins/constants.js `PLUGINS.code`). */
  folderCodes: Object.freeze(['invalid-input', 'busy', 'plugins-unavailable', 'part-of-fishball', 'already-installed', 'folder-unusable', 'not-a-plugin', 'not-found', 'pnpm-missing', 'failed']),
})

/** The desktop app's local DSH on the second page: its route, its row's marks, everything its answer can say, and how often it is read. */
export const LOCAL = Object.freeze({
  route: 'api/fishball-local-dsh', row: 'data-fishball-guide-local', act: 'data-fishball-guide-local-act',
  states: Object.freeze(['absent', 'working', 'running', 'stopping', 'stopped', 'failed']), steps: Object.freeze(['prepare', 'start', 'pair', 'connect']),
  problems: Object.freeze(['disk', 'port', 'start', 'ended', 'connect', 'token', 'remove']), models: Object.freeze(['ok', 'none', 'login']),
  targetId: 'fbtest-local-target',
  /** The buttons' labels where the requirement gives them. */
  retry: Object.freeze({ zh: '重试', en: 'Try Again' }), cancel: Object.freeze({ zh: '取消', en: 'Cancel' }), join: Object.freeze({ none: 'Connect Existing', some: 'Connect Another' }),
  /** "About every 0.4 s" and "about every second": the shortest and the longest time between two reads. */
  gap: Object.freeze({ busy: Object.freeze([300, 500]), idle: Object.freeze([800, 1200]) }), watchMs: 6000, quietMs: 10_000,
})
