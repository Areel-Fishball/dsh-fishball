/**
 * What the sidebar's Fishball entry shows, owned here; the browser half keeps none of it.
 * - **Latch**: 0/1 with importance. A signal sets it, the window's opening clears it. No timer.
 * - **Notice**: the newest notify message, its importance and how many arrived since the user last clicked the prompt
 *   or opened the window. A newer notice replaces the text.
 * - **Identity**: Fishball's own icon and look, as it last sent them. Fishball sends them again on every start and
 *   change, on one ordered channel, so the last one is the current one. They stay while it restarts.
 * - **Snapshot**: `light` is on for a set latch or a pending notice; `hosted` is what the entry opens and is called:
 *   `url`, the page Fishball published for itself (its Quick access URL; null: the one-time local admission), and
 *   `name`, its own Name setting (null: "Fishball").
 * Nothing here is stored: it is in memory, and a DSH restart starts Fishball again too.
 */
import { LATCH } from './constants.js'
import { isClear } from './icon.js'

/** The clear latch: count 0, not important. Frozen, so every clear shares it. */
const CLEARED = Object.freeze({ count: LATCH.clear, important: false })
const NO_IDENTITY = Object.freeze({ icon: null, appearance: null })

/**
 * @param {object} deps
 * @param deps.exposure - `() => {exposedUrl, name}`: what Fishball last reported (the locator's `exposure()`)
 * @param deps.changed - called after every change of the latch, the notice or the identity
 */
export function createUiState({ exposure, changed }) {
  let latch = CLEARED
  let notice = null
  let identity = NO_IDENTITY
  /** Applies a change. It publishes only if something changed, so a no-op sends no frame. */
  function update(nextLatch, nextNotice) {
    const same = nextLatch.count === latch.count && nextLatch.important === latch.important && nextNotice === notice
    latch = nextLatch
    notice = nextNotice
    if (!same) changed()
  }

  return Object.freeze({
    /** count = 1, important ||= important. */
    signal(important) { update(Object.freeze({ count: LATCH.set, important: latch.important || important }), notice) },
    attention: () => Object.freeze({ ...latch }),
    /** The new text replaces the old; the count goes on until a dismiss or an open. */
    notify(message, important) { update(latch, Object.freeze({ message, important, count: (notice?.count ?? 0) + 1 })) },
    /** The user clicked the prompt: it goes; the latch is the window's to clear. */
    dismiss() { update(latch, null) },
    /** The window opened: the latch and the prompt go. */
    opened() { update(CLEARED, null) },
    /** A checked `icon` (icon.js; null or a clear: none) and `look` (null: none). */
    setIdentity(icon, look) {
      const next = { icon: icon === null || isClear(icon) ? null : structuredClone(icon), appearance: look }
      if (JSON.stringify(next) === JSON.stringify(identity)) return
      identity = Object.freeze(next)
      changed()
    },
    snapshot() {
      const { exposedUrl = null, name = null } = exposure() ?? {}
      return Object.freeze({
        hosted: Object.freeze({ url: exposedUrl, name }),
        identity,
        attention: Object.freeze({ ...latch }), notice,
        light: Object.freeze({ on: latch.count === LATCH.set || notice !== null, important: latch.important || notice?.important === true }),
      })
    },
  })
}
