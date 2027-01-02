/** What the first-run guide's requirements name (R2, R4 to R7), and the values its fixtures use. Expected values are never read from the implementation. */
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'

const route = (path) => path.slice(1)

/** DSH's onboarding slot and the orders the guide stands between: DSH's welcome notice and its provider step. */
export const STEP = Object.freeze({ slot: 'settings.onboarding', id: 'fishball-guide', after: -100, before: 0 })
export const SETTING = Object.freeze({ form: 'fishball-core', done: 'guideDone' })
export const HOOK = Object.freeze({ phase: 'data-fishball-guide-phase', step: 'data-fishball-guide-step', skip: 'data-fishball-guide-skip', next: 'data-fishball-guide-next', back: 'data-fishball-guide-back', say: 'data-fishball-guide-say', prompt: 'data-fishball-guide-prompt', model: 'data-fishball-guide-model', join: 'data-fishball-guide-join', name: 'data-fishball-guide-name', side: 'data-fishball-guide-side', field: 'data-fishball-guide-field', says: 'data-fishball-guide-says', unsent: 'data-fishball-guide-unsent',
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

/** The guide's pages, and what "Step n of 4" is in each language; the names that the dots say are the dictionary's `steps`. */
export const PAGES = Object.freeze({
  connect: 0, model: 1, agents: 2, say: 3,
  en: Object.freeze({ names: Object.freeze(['Agents', 'Model', 'DSH', 'First message']), dots: (n, name) => `Step ${n} of 4: ${name}`, back: 'Back', later: 'Skip' }),
  zh: Object.freeze({ names: Object.freeze(['智能体', '模型', 'DSH', '第一句话']), dots: (n, name) => `第 ${n} 步，共 4 步：${name}`, back: '上一步', later: '跳过' }),
})

/** What the last page says: with a model, and, in `none`, without one; `notReady` while the main session cannot take a message. `skipAll` is the other pages' button that it does not have. */
export const LAST = Object.freeze({
  en: Object.freeze({
    title: 'You are all set', line: 'Just tell me what you want to do.', field: 'Say something to Fishball', placeholder: 'Send a message or create a task', send: 'Send',
    tips: Object.freeze(['What can you do for me?', 'Look at my project and tell me what to do next']), enter: 'Open Fishball', back: 'Back', show: 'Jump to Message', notReady: 'The main session is not ready yet, send again in a moment', skipAll: 'Skip guide',
    none: Object.freeze({ title: 'One model to go', line: 'No model is chosen yet, so Fishball cannot reply', choose: 'Choose a Model' }),
  }),
  zh: Object.freeze({
    title: '都准备好了', line: '想做什么，跟我说一声就行。', field: '跟鱼丸说第一句话', placeholder: '发消息或创建任务', send: '发送',
    tips: Object.freeze(['你能帮我做什么？', '看看我的项目，告诉我下一步做什么']), enter: '直接进入鱼丸', back: '上一步', show: '跳转到消息', notReady: '主会话还没准备好，请稍等再发', skipAll: '跳过引导',
    none: Object.freeze({ title: '还差一个模型', line: '还没有选模型，鱼丸现在回复不了', choose: '去选模型' }),
  }),
})
/** The media query of a touch device, and the size that every element of the page has (there is no layout). */
export const TOUCH = '(pointer: coarse)'
export const BOX = Object.freeze({ width: 88, height: 88 })

/** What the model page says, first of the default model. `named` is a chosen model's text on its button, `effortOf` the name of a model's effort, `form` the page that adds a provider with DSH's own part `slot`. */
export const CHOICE = Object.freeze({
  hook: 'data-fishball-guide-model', swims: 'data-fishball-guide-pellet', effort: 'data-fishball-guide-effort', again: 'data-fishball-guide-test-again', slot: 'settings.section.view', section: 'models',
  named: (model, provider) => `${model} · ${provider}`, effortOf: (model, lang) => `${model}, ${CHOICE[lang].effort}`,
  /** At most so many models swim; one that is tried waits at the mouth for `holdMs` at least, and what was eaten or not is over after about `overMs`. */
  swimming: 5, holdMs: 900, overMs: 2000,
  en: Object.freeze({
    title: 'Feed it a default model', lead: 'It talks with you and coordinates every task, but does none of the work itself.', model: 'Default model',
    effort: 'Reasoning effort', none: 'Choose a model', empty: 'No models yet, add a provider first.', standard: 'Default', failed: 'Save Failed', add: 'Add a provider', manage: 'Manage Providers',
    form: Object.freeze({ title: 'Manage Providers', lead: 'Once saved, its models swim over.', back: 'Back to Models' }),
  }),
  zh: Object.freeze({
    title: '喂它一个默认模型', lead: '它和你沟通，统筹一切任务，但不负责具体的执行。', model: '默认模型',
    effort: '推理强度', none: '请选择模型', empty: '还没有模型，先添加一个供应商。', standard: '默认', failed: '保存失败', add: '添加供应商', manage: '管理供应商',
    form: Object.freeze({ title: '管理供应商', lead: '保存后，它的模型会游过来。', back: '返回模型' }),
  }),
})
/** What it says then, of the task sessions' own model, core's setting `field` in the form SETTING.form. */
export const TASK = Object.freeze({
  hook: 'data-fishball-guide-task-model', field: 'taskModel',
  en: Object.freeze({
    title: 'Now one for the real work', lead: 'Task sessions do the actual work with it, so a strong model is best.', model: 'Task session model', follow: 'Follow default model',
    gone: 'Model not available, choose another', effort: 'The chosen reasoning effort is not supported, choose another',
  }),
  zh: Object.freeze({
    title: '再喂一个干活的模型', lead: '任务会话用它完成实际工作，最好选强模型。', model: '任务会话模型', follow: '跟随默认模型',
    gone: '该模型不可用，请另选一个', effort: '不支持已选的推理强度，请另选',
  }),
})
/** The guide's own style sheet and the one that all pages share, its root, the text field of the page that connects a DSH, the message field, the box of DSH's Models page, and the colour of a field's focus, DSH's own. */
export const STYLE = Object.freeze({ id: 'fishball-guide-style', shared: 'fishball-ui-base-style', root: '.fb-guide', models: 'fb-guide-models', join: '.fb-guide-field input', say: '.fb-guide-say', focus: 'var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))' })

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

/**
 * The desktop app's local DSH on the DSH page: its route, everything its answer can say, and how often it is read; the route of its models, and the mark of the field that
 * chooses one. A button that asks for something carries `act` and its name. `whole`: the pieces of the small fish with its eye, one for each step. In each language, what the
 * page says: `join` is the page that connects a DSH that is there already.
 */
export const LOCAL = Object.freeze({
  route: 'api/fishball-local-dsh', modelsRoute: 'api/fishball-local-dsh/models', choice: 'data-fishball-guide-local-model', act: 'data-fishball-guide-local-act-',
  states: Object.freeze(['absent', 'working', 'running', 'stopping', 'stopped', 'failed']), steps: Object.freeze(['prepare', 'start', 'pair', 'connect']), whole: 4,
  problems: Object.freeze(['disk', 'port', 'start', 'ended', 'connect', 'token', 'remove']), models: Object.freeze(['ok', 'none', 'login']),
  targetId: 'fbtest-local-target', command: 'dsh plugin --profile web add dsh-agent-connector',
  /** "About every 0.4 s" and "about every second": the shortest and the longest time between two reads. */
  gap: Object.freeze({ busy: Object.freeze([300, 500]), idle: Object.freeze([800, 1200]) }), watchMs: 6000, quietMs: 10_000,
  zh: Object.freeze({
    title: '再拼一条干活的小鱼', lead: '工作会话在本地 DSH 里运行，鱼丸这边的设置会复制过去一份。', loading: '加载中……', unread: '读取失败', ok: '已连接', unsaved: '保存失败',
    install: '安装本地 DSH', start: '启动本地 DSH', retry: '重试', cancel: '取消', move: '更改端口', open: '打开子实例', other: '接入现有 DSH', back: '上一步', next: '下一步', later: '跳过', skipAll: '跳过引导',
    working: '安装中', step: Object.freeze({ prepare: '准备中', start: '启动中', pair: '配对中', connect: '连接中' }), stopping: '停止中', stopped: '已停止', failed: '未运行', waiting: '等待连接', copying: '正在复制设置',
    model: '子实例的默认模型', noModel: '请选择模型', agents: '外部智能体',
    needs: Object.freeze({ none: '无可用模型，前往子实例「设置 > 模型」添加', login: '模型未登录，前往子实例「设置 > 模型」登录', plugins: '部分插件安装失败，前往子实例「插件」安装' }),
    problem: Object.freeze({ disk: '硬盘空间不足', port: '端口被占用', start: '启动失败', ended: '意外退出', connect: '连接失败', token: '连接被禁用，前往子实例「插件 > MCP connector」启用', save: '保存失败，下次仍会启动', remove: '删除失败' }),
    join: Object.freeze({
      title: '接入现有 DSH', lead: '安装连接器并填入 token', steps: Object.freeze(['退出该 DSH，在其电脑上运行', '重新打开，前往「插件 > MCP connector」新建并复制 token', '粘贴 token 和网页地址']), token: 'token', url: '网页地址',
      copy: '复制', copied: '已复制', go: '连接', waiting: '连接中', apart: '未连接', empty: 'token 和地址不能为空', refused: 'token 无效', unreachable: '连接失败，检查该 DSH 和连接器是否运行', incompatible: '连接器版本过时',
      unproven: '无法验证该 DSH，token 未发送，更新连接器至 1.5.0 以上', 'target-duplicate': '地址已接入', 'target-invalid': '地址无效', 'target-insecure': '其他电脑上的 DSH 需使用 https 地址', failed: '保存失败',
    }),
  }),
  en: Object.freeze({
    title: 'Build a small fish for the work', lead: 'Work sessions run in the local DSH, which gets a copy of your Fishball setup.', loading: 'Loading…', unread: 'Loading Failed', ok: 'Connected', unsaved: 'Save Failed',
    install: 'Install Local DSH', start: 'Start Local DSH', retry: 'Retry', cancel: 'Cancel', move: 'Change Port', open: 'Open Child Instance', other: 'Connect an Existing DSH', back: 'Back', next: 'Next', later: 'Skip', skipAll: 'Skip guide',
    working: 'Installing', step: Object.freeze({ prepare: 'Preparing', start: 'Starting', pair: 'Pairing', connect: 'Connecting' }), stopping: 'Stopping', stopped: 'Stopped', failed: 'Not Running', waiting: 'Waiting to Connect', copying: 'Copying your setup',
    model: 'Default model of the child instance', noModel: 'Choose a model', agents: 'External Agents',
    needs: Object.freeze({
      none: 'No available model, add one in the child instance: Settings > Models', login: 'Model not signed in, sign in in the child instance: Settings > Models', plugins: 'Some plugins failed to install, add them in the child instance: Plugins',
    }),
    problem: Object.freeze({
      disk: 'Not Enough Disk Space', port: 'Port in Use', start: 'Start Failed', ended: 'Quit Unexpectedly', connect: 'Connection Failed', token: 'Connection disabled, enable it in the child instance: Plugins > MCP connector',
      save: 'Save failed, will start again next time', remove: 'Remove Failed',
    }),
    join: Object.freeze({
      title: 'Connect an Existing DSH', lead: 'Install the connector and enter its token',
      steps: Object.freeze(['Quit that DSH, then run on its computer', 'Reopen it, then create and copy a token in Plugins > MCP connector', 'Paste the token and web address']), token: 'token', url: 'Web Address',
      copy: 'Copy', copied: 'Copied', go: 'Connect', waiting: 'Connecting', apart: 'Not Connected', empty: 'Token and address are required', refused: 'Invalid Token',
      unreachable: 'Connection failed, check that the DSH and its connector are running', incompatible: 'Connector Outdated', unproven: 'DSH not verified, token not sent, update its connector to 1.5.0 or later',
      'target-duplicate': 'Already Connected', 'target-invalid': 'Invalid Address', 'target-insecure': 'A DSH on another computer needs an https address', failed: 'Save Failed',
    }),
  }),
})
/**
 * The real scene on a clock of the case's own (guide/stage.mjs). `endMs`: everything has come to its place, `longMs`: long after that, `frameMs` one frame.
 * At rest all still breathe: a fish by at most `fish` px and degrees (`wag` degrees while it swims in place), one of the school by `school`; with reduced motion nothing does (`still`). `jump`: the farthest anything seen may go in one frame.
 */
export const MOTION = Object.freeze({
  frameMs: 17, endMs: 4000, longMs: 20_000, fish: 3.5, wag: 7.1, school: 6, still: 0.6, jump: 45,
  /** The desktop app's mark is a square of `box` units of the drawing, and its middle is `off` units from the fish's pivot; the drawing stands upright there. `size` is the mark's without a place. */
  mark: Object.freeze({ box: 17.8, off: Object.freeze([0.4, -0.4]), turn: -45, size: 88 }),
  /** The fish's pivot and the two tips of its fin in the drawing, which is turned by 45 degrees to swim to the right; where its eye goes to smile, seen from its own place, and how near it has to be. */
  pivot: Object.freeze([10.9, 13.1]), tips: Object.freeze([Object.freeze([2.6, 21.4]), Object.freeze([7.4, 21.4])]), smile: Object.freeze([-0.3, -0.75]), near: 0.11,
  /** What a fast pointer does at the least, and how long the way home takes at most; the picture in the sidebar is `picture` px. */
  scatter: 15, homeMs: 1500, picture: 18,
  note: Object.freeze({ wide: 1200, narrow: 719, keptMs: 8000, goneMs: 10_000, narrowMs: 3000 }),
})
