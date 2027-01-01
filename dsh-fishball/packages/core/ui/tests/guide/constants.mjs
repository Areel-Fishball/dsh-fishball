/** What the first-run guide's requirements name (R2, R4 to R7), and the values its fixtures use. Expected values are never read from the implementation. */
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'

const route = (path) => path.slice(1)

/** DSH's onboarding slot and the orders the guide stands between: DSH's welcome notice and its provider step. */
export const STEP = Object.freeze({ slot: 'settings.onboarding', id: 'fishball-guide', after: -100, before: 0 })
export const SETTING = Object.freeze({ form: 'fishball-core', done: 'guideDone' })
export const HOOK = Object.freeze({ phase: 'data-fishball-guide-phase', skip: 'data-fishball-guide-skip', next: 'data-fishball-guide-next', back: 'data-fishball-guide-back', say: 'data-fishball-guide-say', prompt: 'data-fishball-guide-prompt', model: 'data-fishball-guide-model', join: 'data-fishball-guide-join', field: 'data-fishball-guide-field', says: 'data-fishball-guide-says', unsent: 'data-fishball-guide-unsent',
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

/** The guide's pages, by the names that the dots of the first two say, and what "Step n of 3" is in each language. The last page has no dots. */
export const PAGES = Object.freeze({
  model: 0, agents: 1, say: 2,
  en: Object.freeze({ names: Object.freeze(['Model', 'Coding agents', 'First message']), dots: (n, name) => `Step ${n} of 3: ${name}`, back: 'Back', later: 'Skip' }),
  zh: Object.freeze({ names: Object.freeze(['模型', '编程助手', '第一句话']), dots: (n, name) => `第 ${n} 步，共 3 步：${name}`, back: '上一步', later: '跳过' }),
})

/** What the last page says: with a model, and, in `none`, without one. `skipAll` is the first two pages' button that it does not have. */
export const LAST = Object.freeze({
  en: Object.freeze({
    title: 'You are all set', line: 'Just tell me what you want to do.', field: 'Say something to Fishball', placeholder: 'Send a message or create a task', send: 'Send',
    tips: Object.freeze(['What can you do for me?', 'Look at my project and tell me what to do next']), enter: 'Open Fishball', back: 'Back', show: 'Jump to Message', skipAll: 'Skip guide',
    none: Object.freeze({ title: 'One model to go', line: 'No model is chosen yet, so Fishball cannot reply.', choose: 'Choose a Model' }),
  }),
  zh: Object.freeze({
    title: '都准备好了', line: '想做什么，跟我说一声就行。', field: '跟鱼丸说第一句话', placeholder: '发消息或创建任务', send: '发送',
    tips: Object.freeze(['你能帮我做什么？', '看看我的项目，告诉我下一步做什么']), enter: '直接进入鱼丸', back: '上一步', show: '跳转到消息', skipAll: '跳过引导',
    none: Object.freeze({ title: '还差一个模型', line: '还没有选模型，鱼丸现在回复不了。', choose: '去选模型' }),
  }),
})
/** The media query of a touch device, and the size that every element of the page has (there is no layout). */
export const TOUCH = '(pointer: coarse)'
export const BOX = Object.freeze({ width: 88, height: 88 })

/** What the first page says, and its section of the default model. `named` is a chosen model's text on its button, `effortOf` the name of a section's effort button. */
export const CHOICE = Object.freeze({
  hook: 'data-fishball-guide-model', named: (model, provider) => `${model} · ${provider}`, effortOf: (section, lang) => `${section}, ${CHOICE[lang].effort}`,
  en: Object.freeze({
    title: 'Choose models for Fishball', lead: 'Add a provider, then choose the models.', model: 'Default model', about: 'Talks with you and coordinates every task, but does none of the work itself.',
    effort: 'Reasoning effort', none: 'Choose a model', empty: 'Add a provider first', standard: 'Default', failed: 'Not saved. Choose again.',
  }),
  zh: Object.freeze({
    title: '给鱼丸选模型', lead: '先添加供应商，再选模型。', model: '默认模型', about: '和你沟通，统筹一切任务，但不负责具体的执行。',
    effort: '推理强度', none: '请选择模型', empty: '先添加一个供应商', standard: '默认',
  }),
})
/** The section of the task sessions' own model, core's setting `field` in the form SETTING.form. */
export const TASK = Object.freeze({
  hook: 'data-fishball-guide-task-model', field: 'taskModel',
  en: Object.freeze({
    model: 'Task session model', about: 'Does the actual work, and mostly talks with Fishball.', follow: 'Follow default model',
    gone: 'This model is not available. Task sessions fail until you choose another or follow the default model.',
    effort: 'This model does not support the saved reasoning effort. Task sessions fail until you choose another effort or model.',
  }),
  zh: Object.freeze({
    model: '任务会话模型', about: '具体工作的执行者，主要和鱼丸沟通。', follow: '跟随默认模型',
    gone: '该模型不可用。在你另选模型或改回跟随之前，任务会话会失败。', effort: '该模型不支持已保存的推理强度。在你另选强度或模型之前，任务会话会失败。',
  }),
})
/** What the second page says of the coding agents' route and of an agent that is not there. */
export const ENGINE = Object.freeze({
  route: 'api/fishball/engines', row: 'data-fishball-guide-engine', missing: 'not-installed',
  en: Object.freeze({ missing: 'Not found on this computer', looking: 'Looking for coding agents on this computer', unread: 'The coding agents on this computer could not be read' }),
  zh: Object.freeze({ missing: '这台电脑上没有找到', looking: '正在这台电脑上查找编程助手', unread: '没能查到这台电脑上有哪些编程助手' }),
})
/** The guide's own style sheet, the connect page's text field, the message field and the box around it with the property of its edge's colour, the box of DSH's Models page, and the colour that shows a field's focus. */
export const STYLE = Object.freeze({ id: 'fishball-guide-style', models: 'fb-guide-models', join: '.fb-guide-field input', say: '.fb-guide-say', ask: '.fb-guide-ask', edge: '--dsw-elevation-stroke-color', focus: 'var(--dsw-alias-state-business-primary)' })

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
/** What DSH says, as [event, ...arguments], when a provider's model list was edited, and when a provider was added or removed. */
const [LIST_EDITED, ADAPTERS] = [Object.freeze(['settings/document-updated', 'fbtest-provider-row', 8]), Object.freeze(['llm/adapters-updated'])]
/**
 * How soon an open guide asks again for a catalog that was never read, and a time in which any polling would show; `events` are all after
 * which DSH's own model pickers read the catalog again.
 */
export const CATALOG = Object.freeze({
  againMs: 5000, quietMs: 20_000, listEdited: LIST_EDITED, adapters: ADAPTERS,
  events: Object.freeze([LIST_EDITED, ADAPTERS, ['llm/models-updated', MODEL.provider], ['credentials/record-updated', 'FBTEST_KEY'], ['credentials/reference-updated', 'FBTEST_KEY']]),
})
/** Virtual time: one step of the fake clock, how soon a DSH answers, and longer than any attempt may take. */
export const TIME = Object.freeze({ stepMs: 100, answersMs: 700, laterMs: 3000, shortMs: 300, attemptMs: 60_000, fadeMs: 2000 })

/** Core's routes for plugins, which the guide leaves alone. */
export const PLUGIN_ROUTES = Object.freeze(['api/fishball/recommended', 'api/fishball/plugins/folder'])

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
/**
 * The real fish on a clock of the case's own (guide/fish.mjs), and its turn on the last page: it begins once `waitMs` have passed since the
 * setup is done and the fish rests at its place, at most `slackMs` later, and lasts about `turnMs`; `endMs` after the last thing that happens,
 * all is over. A friend's round is a circle of about `radius` px around the fish's place.
 */
export const MOTION = Object.freeze({
  chunks: Object.freeze(['client.guide-style.js', 'client.guide-words.js', 'client.guide-motion.js']), calm: '(prefers-reduced-motion: reduce)',
  window: Object.freeze({ width: 1200, height: 800 }), at: Object.freeze([600, 400]), size: 88, fromMs: 1000, frameMs: 16, restMs: 4000, endMs: 5000, longMs: 20_000,
  waitMs: 420, turnMs: 1300, slackMs: 100, full: 360,
  /** How far the turn may go in one frame without a jump. */
  stepDeg: 15,
  /**
   * How far a resting fish may be from its place, and one that turns ("about 2 px"); how far ahead of a swimming fish its place
   * moves, for it to pass it; how much larger than at rest it may be without a swelling.
   */
  stillPx: 0.5, turnPx: 3, aheadPx: 20, swell: 0.005, radius: Object.freeze([8, 20]),
})
