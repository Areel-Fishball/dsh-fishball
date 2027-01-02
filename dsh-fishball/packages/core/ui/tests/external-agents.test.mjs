/**
 * What the page says of a DSH's external agents (src/external-agents.js, copied into the settings and the guide): every answer of `agents_list` in both
 * languages, and that the words it restates are their owners'. Technique: DT (state × problem × offered version × agents → text, mark, button).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { SEAM_TARGETS } from 'fishball-shared/ui-seam'
import * as K1 from 'fishball-test-helpers/connector-contract/mcp-schema'
import { EXTERNAL_AGENTS, externalAgentsLine, externalAgentsWords } from '../src/external-agents.js'

const S = K1.AGENTS_STATE
const P = K1.AGENTS_PROBLEM
const NEW = '0.9.2'
const agents = [{ name: 'Codex' }, { name: 'Claude Code' }]
const ok = (state, more) => ({ ok: true, state, agents: [], ...more })
const ROWS = [
  ['no answer yet', undefined, ['加载中……', 'Loading…', 'busy']],
  ['no readable answer', null, ['读取失败', 'Loading Failed', 'bad']],
  ['an older connector', { ok: false, code: K1.REFUSAL.unsupportedOperation }, ['前往该 DSH 更新连接器', 'Update the connector on this DSH', 'idle']],
  ['not installed', ok(S.notInstalled, { offered: NEW }), ['未安装', 'Not Installed', 'idle'], 'install'],
  ['a DSH without a tested version', ok(S.notInstalled), ['不支持该 DSH 的版本', 'Not Supported on This DSH Version', 'idle']],
  ['installing', ok(S.installing), ['安装中……', 'Installing…', 'busy']],
  ['installing again after a failure', ok(S.installing, { problem: P.network }), ['安装中……', 'Installing…', 'busy']],
  ['no pnpm', ok(S.notInstalled, { offered: NEW, problem: P.noPnpm }), ['未找到 pnpm', 'pnpm Not Found', 'bad'], 'install'],
  ['no network', ok(S.notInstalled, { offered: NEW, problem: P.network }), ['网络连接失败', 'Network Error', 'bad'], 'install'],
  ['failed', ok(S.notInstalled, { offered: NEW, problem: P.failed }), ['安装失败', 'Installation Failed', 'bad'], 'install'],
  ['a restart is due', ok(S.off, { version: NEW, problem: P.restart }), ['重启该 DSH 后生效', 'Restart this DSH to finish', 'idle']],
  ['switched off', ok(S.off, { version: NEW }), ['前往该 DSH 的「插件」启用 DSH-NTR', 'Turn on DSH-NTR in this DSH\'s Plugins', 'idle']],
  ['ready without an agent', ok(S.ready, { version: NEW }), ['前往该 DSH 的「设置 > NTR」添加智能体', 'Add agents in this DSH\'s Settings > NTR', 'idle']],
  ['ready', ok(S.ready, { version: NEW, agents }), ['Codex、Claude Code', 'Codex, Claude Code', 'ok']],
  ['a newer version', ok(S.untested, { version: '0.9.3', agents }), ['Codex、Claude Code (beta)', 'Codex, Claude Code (beta)', 'ok']],
  ['an older version', ok(S.untested, { version: '0.9.1', offered: NEW, agents }), ['Codex、Claude Code (beta)', 'Codex, Claude Code (beta)', 'ok'], 'update'],
  ['a version that lacks something', ok(S.unsupported, { version: '1.0.0' }), ['不支持', 'Not Supported', 'bad']],
  ['a state of a later connector', ok('FBTEST-later'), ['不支持', 'Not Supported', 'bad']],
]
for (const [part, answer, [zh, en, tone], press] of ROWS) {
  test('EXT-AGENTS-LINE-DT ' + part, () => {
    for (const [lang, text] of [['zh', zh], ['en', en]]) {
      const words = EXTERNAL_AGENTS.words[lang]
      assert.deepEqual({ ...externalAgentsLine(words, answer) }, { text, tone, ...(press === undefined ? {} : { press: words[press] }) })
    }
  })
}

test('EXT-AGENTS-LINE-EP the restated routes and words are core\'s and the connector\'s, and both languages have the same texts', () => {
  const { route, targetIdField, state, problem, oldConnector, words } = EXTERNAL_AGENTS
  assert.deepEqual([route.list, route.install, targetIdField].map((text) => text), [SEAM_TARGETS.route.agents.slice(1), SEAM_TARGETS.route.installAgents.slice(1), SEAM_TARGETS.route.targetIdField])
  assert.deepEqual([{ ...state }, { ...problem }, oldConnector], [{ ...S }, { ...P }, K1.REFUSAL.unsupportedOperation])
  assert.deepEqual(Object.keys(words.zh), Object.keys(words.en))
  for (const lang of Object.values(words)) assert.deepEqual(Object.keys(lang.problem).sort(), Object.values(P).sort())
})

for (const [part, answer, zh, en] of [
  ['a DSH without a tested version', ok(S.notInstalled), '不支持当前 DSH 版本', 'Not Supported on This DSH Version'],
  ['a restart is due', ok(S.off, { problem: P.restart }), '重启 DSH 后生效', 'Restart DSH to finish'],
  ['switched off', ok(S.off), '前往「插件」启用 DSH-NTR', 'Turn on DSH-NTR in Plugins'],
  ['ready without an agent', ok(S.ready), '前往「设置 > NTR」添加智能体', 'Add agents in Settings > NTR'],
  ['a failure as elsewhere', ok(S.notInstalled, { problem: P.network }), '网络连接失败', 'Network Error'],
]) {
  test('EXT-AGENTS-OWN-DT Fishball\'s own DSH, ' + part, () => {
    assert.deepEqual(['zh', 'en'].map((lang) => externalAgentsLine(externalAgentsWords(lang, true), answer).text), [zh, en])
  })
}

test('EXT-AGENTS-OWN-EP the routes for Fishball\'s own DSH are core\'s, and its words name no other DSH', () => {
  const { own } = EXTERNAL_AGENTS
  // Core's half says the same of its own (packages/core/tests/own-agents.test.mjs, OWNA-30).
  assert.deepEqual({ ...own.route }, { list: 'api/fishball/own-agents', install: 'api/fishball/own-agents/install', connect: 'api/fishball/own-agents/connect' })
  assert.deepEqual(Object.keys(own.words.zh), Object.keys(own.words.en))
  assert.equal(externalAgentsWords('zh', false), EXTERNAL_AGENTS.words.zh)
})
