/**
 * Named services of a scripted client context as Cordis serves them, and DSH's context menu service among them.
 *
 * `serveServices(ctx, services)` gives `ctx` Cordis's `get` and `inject`: a callback of `inject(names, callback)` runs, on a scope of
 * its own, only once every named service exists; it is undone (its effects disposed) when one of them goes and runs again when that
 * comes back; the fiber it answers ends all of that with `dispose()`. A service the context already has (`ctx.get`, `ctx[name]`) counts.
 * `provide(name, service)` lets one come later and answers its withdrawal.
 *
 * `contextMenus()` is DSH's context menu (dsh-client-ui-context-menu 0.4.0-rc.2, src/client: types.ts, registry.ts, trigger.ts, Button.tsx),
 * scripted: `service.register(contribution)` records it, refuses a second one of the same id for a target and answers a disposer that
 * withdraws it; `owner` is what DSH's slots hand to every occupant, `useContextMenu` and `renderFactorySlot`. A trigger's props carry the
 * bound target in `MENU_TARGET`, and its button is a `<button MENU_BUTTON>` that draws nothing while no contribution knows its target kind.
 */
export const MENU_TARGET = 'data-fbtest-menu-target'
export const MENU_BUTTON = 'data-fbtest-menu-button'
export const MENU = Object.freeze({ service: 'contextMenus', button: 'contextMenu.button', key: 'ContextMenu' })

const undo = (out) => { if (typeof out === 'function') out(); else out?.dispose?.() }

export function serveServices(ctx, services = {}) {
  const served = new Map(Object.entries(services))
  const own = ctx.get
  const find = (name) => (served.has(name) ? served.get(name) : own ? own.call(ctx, name) : ctx[name])
  const fibers = new Set()
  const update = () => { for (const fiber of [...fibers]) fiber.update() }
  ctx.get = find
  ctx.inject = (names, callback) => {
    let effects = null
    const stop = () => { const out = effects?.splice(0) ?? []; effects = null; for (const one of out.reverse()) undo(one) }
    const fiber = {
      update() {
        const ready = names.every((name) => find(name) !== undefined)
        if (!ready) stop()
        else if (effects === null) {
          effects = []
          const mine = effects
          mine.push(callback({ ...ctx, effect(run) { const out = run(); mine.push(out); return out } }))
        }
      },
      dispose() { fibers.delete(fiber); stop() },
    }
    fibers.add(fiber)
    fiber.update()
    return { dispose: fiber.dispose }
  }
  return {
    provide(name, service) {
      served.set(name, service)
      update()
      return () => { if (served.get(name) === service) { served.delete(name); update() } }
    },
  }
}

/** DSH's context menu service, scripted; `React` draws its button (only a case that mounts one needs it). */
export function contextMenus() {
  const contributions = new Map()
  const log = { registered: [], disposed: [] }
  const keyOf = ({ target, id }) => target + '/' + id
  const of = (target) => [...contributions.values()].filter((one) => one.target === target.kind).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  const service = {
    register(contribution) {
      const key = keyOf(contribution)
      if (contributions.has(key)) throw new Error('Duplicate menu contribution: ' + key)
      contributions.set(key, contribution)
      log.registered.push(contribution)
      return () => { if (contributions.get(key) === contribution) { contributions.delete(key); log.disposed.push(contribution) } }
    },
  }
  return {
    service, log,
    /** The contributions there are now. */
    live: () => [...contributions.values()],
    /** The items DSH would show for `target` ({kind, value}). */
    items: async (target) => (await Promise.all(of(target).map((one) => one.resolve(target.value, new AbortController().signal)))).flat(),
    /** The owner props of a slot's occupant; `h` is the page's React.createElement. */
    owner: (h) => ({
      useContextMenu: () => ({
        getTriggerProps: (target, handlers = {}) => (target === undefined ? handlers : {
          ...handlers, tabIndex: handlers.tabIndex ?? 0, [MENU_TARGET]: JSON.stringify(typeof target === 'function' ? target() : target),
        }),
      }),
      renderFactorySlot: (name, { target, label, size }) => (name !== MENU.button || of(target).length === 0 ? null
        : h('button', { type: 'button', 'aria-label': label, 'data-fbtest-size': size, [MENU_BUTTON]: JSON.stringify(target) })),
    }),
  }
}
