/**
 * A DSH's external agents (Codex, Claude Code and others) as the owner sees them (DESIGN §50): one line under each connected DSH in the
 * settings and in the first-run guide, and the press that puts the plugin dsh-ntr there. The same line stands beside the model for
 * Fishball's own DSH (`own`; core's src/own-agents/plugin.js answers it).
 *
 * Both pages are classic browser modules, which can import no package module, so the region below is copied into each of them by
 * `node scripts/client-stamps.mjs` (REGION_COPIES): edit it here only, then run the script. This module exports the same names for tests.
 */

// #region external-agents
/**
 * - `route`: core's owner-only routes (`SEAM_TARGETS.route`), page-relative; `state` / `problem`: the connector's words (K1 `AGENTS_STATE`, `AGENTS_PROBLEM`);
 * - `own`: the routes for Fishball's own DSH and the words that differ there;
 * - `pollMs`: how often a running installation is asked for;
 * - `words`: the line's texts. An agent's name is the remote DSH's own text and is drawn as text.
 */
const EXTERNAL_AGENTS = Object.freeze({
  route: Object.freeze({ list: 'api/fishball/targets/agents', install: 'api/fishball/targets/agents/install' }),
  targetIdField: 'targetId',
  state: Object.freeze({ notInstalled: 'not-installed', installing: 'installing', off: 'off', ready: 'ready', untested: 'untested', unsupported: 'unsupported' }),
  /** How connecting one agent of `choices` stands (core's src/own-agents/constants.js CONNECT.state); without a state it is not added. */
  choice: Object.freeze({ missing: 'missing', connecting: 'connecting', connected: 'connected', signedOut: 'signed-out', silent: 'silent', unsupported: 'unsupported' }),
  problem: Object.freeze({ noPnpm: 'no-pnpm', network: 'network', restart: 'restart-required', failed: 'failed' }),
  /** A connector from before external agents lists no such tool. */
  oldConnector: 'unsupported-operation',
  tone: Object.freeze({ ok: 'ok', busy: 'busy', bad: 'bad', idle: 'idle' }),
  pollMs: 1500,
  words: Object.freeze({
    zh: Object.freeze({
      name: '外部智能体', loading: '加载中……', unread: '读取失败', oldConnector: '前往该 DSH 更新连接器',
      notInstalled: '未安装', noVersion: '不支持该 DSH 的版本', installing: '安装中……', off: '前往该 DSH 的「插件」启用 DSH-NTR', none: '前往该 DSH 的「设置 > NTR」添加智能体', unsupported: '不支持',
      untested: (names) => `${names} (beta)`, joiner: '、',
      problem: Object.freeze({ 'no-pnpm': '未找到 pnpm', network: '网络连接失败', 'restart-required': '重启该 DSH 后生效', failed: '安装失败' }),
      install: '安装 DSH-NTR', update: '更新 DSH-NTR',
    }),
    en: Object.freeze({
      name: 'External Agents', loading: 'Loading…', unread: 'Loading Failed', oldConnector: 'Update the connector on this DSH',
      notInstalled: 'Not Installed', noVersion: 'Not Supported on This DSH Version', installing: 'Installing…', off: 'Turn on DSH-NTR in this DSH\'s Plugins', none: 'Add agents in this DSH\'s Settings > NTR', unsupported: 'Not Supported',
      untested: (names) => `${names} (beta)`, joiner: ', ',
      problem: Object.freeze({ 'no-pnpm': 'pnpm Not Found', network: 'Network Error', 'restart-required': 'Restart this DSH to finish', failed: 'Installation Failed' }),
      install: 'Install DSH-NTR', update: 'Update DSH-NTR',
    }),
  }),
  own: Object.freeze({
    route: Object.freeze({ list: 'api/fishball/own-agents', install: 'api/fishball/own-agents/install', connect: 'api/fishball/own-agents/connect' }),
    words: Object.freeze({
      zh: Object.freeze({ noVersion: '不支持当前 DSH 版本', off: '前往「插件」启用 DSH-NTR', none: '前往「设置 > NTR」添加智能体', restart: '重启 DSH 后生效' }),
      en: Object.freeze({ noVersion: 'Not Supported on This DSH Version', off: 'Turn on DSH-NTR in Plugins', none: 'Add agents in Settings > NTR', restart: 'Restart DSH to finish' }),
    }),
  }),
})
/** The line's words in `lang`; `own`: for Fishball's own DSH. */
function externalAgentsWords(lang, own) {
  const t = EXTERNAL_AGENTS.words[lang]
  if (!own) return t
  const { restart, ...words } = EXTERNAL_AGENTS.own.words[lang]
  return Object.freeze({ ...t, ...words, problem: Object.freeze({ ...t.problem, [EXTERNAL_AGENTS.problem.restart]: restart }) })
}
/**
 * What the line says of an `agents_list` answer: `{text, tone, press?}`. `answer` is undefined while there is none yet and null when it could not be read;
 * `press` is the button's label, there only when the connector offers a version that was tested with its DSH.
 */
function externalAgentsLine(t, answer) {
  const { state: S, problem: P, tone: T } = EXTERNAL_AGENTS
  const line = (text, tone = T.idle) => Object.freeze({ text, tone })
  if (answer === undefined) return line(t.loading, T.busy)
  if (answer?.ok !== true) return answer?.code === EXTERNAL_AGENTS.oldConnector ? line(t.oldConnector) : line(t.unread, T.bad)
  const { state, problem, offered, version, agents } = answer
  const press = offered === undefined ? undefined : version === undefined ? t.install : t.update
  const names = () => (Array.isArray(agents) ? agents : []).map(({ name }) => name).join(t.joiner)
  const said = state === S.installing ? line(t.installing, T.busy)
    : Object.hasOwn(t.problem, problem ?? '') ? line(t.problem[problem], problem === P.restart ? T.idle : T.bad)
      : state === S.notInstalled ? line(press === undefined ? t.noVersion : t.notInstalled)
        : state === S.off ? line(t.off)
          : state === S.ready || state === S.untested ? (names() === '' ? line(t.none) : line(state === S.ready ? names() : t.untested(names()), T.ok))
            : line(t.unsupported, T.bad)
  return press === undefined ? said : Object.freeze({ ...said, press })
}
/** Whether an answer is of something that goes on, and has to be asked for again. */
const isBusy = (answer) => answer?.state === EXTERNAL_AGENTS.state.installing || answer?.choices?.some(({ state }) => state === EXTERNAL_AGENTS.choice.connecting) === true
/**
 * The line's data for one connected DSH: `[answer, install, connect]`, read on mount, when the page gets the focus (the owner comes back from that DSH) and again
 * while an installation runs or an agent of Fishball's own DSH is being connected (`connect(agent)`, only with that DSH's `route`; `own`, `{name, command}`, in place of an agent's id is one the owner sets up). `post(path, body)` answers the route's JSON, or undefined; `route`: the two paths. Nothing settles after unmount.
 */
function useExternalAgents(React, post, targetId, route = EXTERNAL_AGENTS.route) {
  const [answer, setAnswer] = React.useState(undefined)
  const turn = React.useRef(0)
  const ask = React.useCallback(async (path, more) => {
    const mine = ++turn.current
    const next = await post(path, { [EXTERNAL_AGENTS.targetIdField]: targetId, ...more })
    if (mine !== turn.current) return
    // The DSH takes the plugin in while it runs, so a read may fail in the middle of an installation: it is asked again. So is it when connecting an agent fails to answer.
    setAnswer((now) => (next?.ok !== true && path !== route.install && isBusy(now) ? { ...now } : next ?? null))
  }, [targetId])
  const read = React.useCallback(() => ask(route.list), [ask])
  React.useEffect(() => {
    void read()
    window.addEventListener('focus', read)
    return () => { ++turn.current; window.removeEventListener('focus', read) }
  }, [read])
  React.useEffect(() => {
    if (!isBusy(answer)) return undefined
    const id = setTimeout(read, EXTERNAL_AGENTS.pollMs)
    return () => clearTimeout(id)
  }, [answer, read])
  const install = React.useCallback(() => {
    setAnswer((now) => ({ ...now, state: EXTERNAL_AGENTS.state.installing, offered: undefined, problem: undefined }))
    return ask(route.install)
  }, [ask])
  const connect = React.useCallback((agent, own) => {
    const { connecting: state } = EXTERNAL_AGENTS.choice
    setAnswer((now) => ({ ...now, choices: own === undefined ? now.choices.map((one) => (one.agent === agent ? { ...one, state } : one)) : [...now.choices.filter((one) => one.own !== true || one.state === EXTERNAL_AGENTS.choice.connected).map((one) => ({ ...one, own: undefined })), { agent: '', name: own.name, state, own: true }] }))
    return ask(route.connect, own === undefined ? { agent } : { own })
  }, [ask])
  return [answer, install, connect]
}
// #endregion external-agents

export { EXTERNAL_AGENTS, externalAgentsLine, externalAgentsWords, useExternalAgents }
