/**
 * Child side of the plugin-install system suites: the task-model-setting world (main, one task and one Project Session side by
 * side on a stand-in board) plus what these suites read of the hidden search Session, DSH's plugin list and its sidebar list, and
 * DSH's language setting. Harness only.
 */
import { ops as rolesOps } from '../task-model-setting/world.mjs'
export { prepare, ready } from '../task-model-setting/world.mjs'

/** Stands in the first message of the hidden search Session. */
const SEARCH_MARK = 'Find one DSH plugin'

export function ops(input) {
  const { ctx, model } = input
  const base = rolesOps(input)
  const searches = () => model.requests.filter((request) => request.sessionId !== base.managerId() && request.texts.includes(SEARCH_MARK))
  return {
    ...base,
    /** The scripted responses of the next search Session, one per model request. */
    piSearch({ script }) { model.markers.set(SEARCH_MARK, { except: base.managerId(), script, sessions: new Set() }); return true },
    /** Each model request of the search Sessions: the Session, its tools, the last tool answer; whether it is open and in a sidebar. */
    async piSearches() {
      const origins = new Map((await ctx.sessionQuery.listSessions()).map(({ header }) => [header.id, header.origin ?? null]))
      return searches().map((request) => ({
        id: request.sessionId, texts: request.texts, tools: request.tools.map(({ name }) => name).sort(),
        answer: request.last.filter(({ role }) => role === 'tool').at(-1)?.text ?? null, open: ctx.agents.get(request.sessionId) !== undefined, origin: origins.get(request.sessionId) ?? null,
      }))
    },
    async piListed({ name }) { const [one] = await ctx.pluginManager.listBundles({ names: [name] }); return one === undefined ? null : { version: one.version ?? null, installed: one.installed } },
    async piLanguage({ to }) { await ctx.settings.mutate('locale', [{ op: 'set', path: ['preference'], value: to }]); return true },
  }
}
