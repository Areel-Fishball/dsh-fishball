/**
 * The project-icon area's world extension (fishball-test-helpers/dsh-world `extension`), loaded in the
 * booted DSH's process: core's own world ops (../support/core-world-ext.mjs) plus the ops this area needs,
 * each over a public surface only: `fishballInstance.mainIcon` `set`, `choice` and `choose` (contracts index.d.ts),
 * `fishballStatus.onChange` (the status service) and DSH's settings service, whose `mutate` is observed and can be made to fail.
 */
import { ops as coreOps } from '../support/core-world-ext.mjs'
import { CORE_WORLD } from '../support/core-world-names.mjs'
import { MAIN_ICON } from './constants.mjs'

export { prepare, ready } from '../support/core-world-ext.mjs'

const SPECIAL = new Map([[MAIN_ICON.special.nan, NaN], [MAIN_ICON.special.infinity, Infinity], [MAIN_ICON.special.undefined, undefined]])
/** A JSON value with the marker strings replaced by the values JSON cannot carry. */
function revive(value) {
  if (typeof value === 'string') return SPECIAL.has(value) ? SPECIAL.get(value) : value
  if (Array.isArray(value)) return value.map(revive)
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v)]))
  return value
}

export function ops(args) {
  const { ctx } = args
  const instance = () => ctx.get(CORE_WORLD.services.instance)
  const status = () => ctx.get(CORE_WORLD.services.status)
  const watch = { seen: [], off: null }
  /** When core last provided `fishballInstance` (again after core was off and on). */
  let providedAt = null
  ctx.inject([CORE_WORLD.services.instance], () => { providedAt = Date.now() })
  /** Every write through DSH's settings service since the first look (`{ns, ops}`), and how the next ones fail. */
  const settings = { writes: null, fault: MAIN_ICON.fault.none }
  function observeSettings() {
    if (settings.writes !== null) return
    settings.writes = []
    const service = ctx.settings
    const mutate = service.mutate.bind(service)
    service.mutate = (ns, ops, ...rest) => {
      settings.writes.push(structuredClone({ ns: String(ns), ops }))
      if (settings.fault === MAIN_ICON.fault.throws) throw new Error('fbtest: the settings cannot be written')
      return settings.fault === MAIN_ICON.fault.rejects ? Promise.reject(new Error('fbtest: the settings cannot be written')) : mutate(ns, ops, ...rest)
    }
  }
  return {
    ...coreOps(args),
    [MAIN_ICON.op.member]: () => typeof instance()?.[MAIN_ICON.member]?.set,
    /** `mainIcon.set(value)`; answers whether it threw (a malformed value must be ignored, not thrown). */
    [MAIN_ICON.op.set]({ value }) {
      try { instance()[MAIN_ICON.member].set(revive(value)); return { thrown: null } } catch (e) { return { thrown: String(e?.message ?? e) } }
    },
    /** Starts recording every status emission's `mainIcon` and `mainIconBoard`, with its time (from now on). */
    [MAIN_ICON.op.watch]() {
      watch.off?.()
      watch.seen = []
      watch.off = status().onChange((snapshot) => { watch.seen.push({ at: Date.now(), icon: snapshot?.[MAIN_ICON.member] ?? null, board: snapshot?.[MAIN_ICON.boardMember] }) })
      return true
    },
    [MAIN_ICON.op.emits]: () => watch.seen,
    [MAIN_ICON.op.provided]: () => providedAt,
    [MAIN_ICON.op.choice]: () => instance()[MAIN_ICON.member].choice(),
    /** `mainIcon.choose(value)`: what it answered, or that it threw or rejected. */
    async [MAIN_ICON.op.choose]({ value }) {
      try { return { answer: await instance()[MAIN_ICON.member].choose(revive(value)) } } catch (e) { return { thrown: String(e?.message ?? e) } }
    },
    [MAIN_ICON.op.saves]() { observeSettings(); return settings.writes },
    [MAIN_ICON.op.failing]({ fault }) { observeSettings(); settings.fault = fault; return true },
  }
}