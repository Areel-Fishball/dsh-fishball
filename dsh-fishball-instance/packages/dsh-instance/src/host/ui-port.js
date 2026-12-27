/**
 * Between the running Fishball and the row that draws it in this DSH (ui/): Fishball's sidebar calls go to that row's
 * handler, and what Fishball last reported about itself stays readable while it restarts.
 */
import { NO_EXPOSURE } from '../native-runtime/exposure.js'
import { REFUSAL } from '../native-runtime/constants.js'
import { UI_TOOL } from '../child/ui-tools.js'

/** @param {() => void} changed - called after a report that changed anything */
export function createUiPort(changed) {
  let handler
  let identity
  let exposure = NO_EXPOSURE
  return Object.freeze({
    /** Answers one sidebar tool call; without a drawing row the tool is not there, but a look is kept for one that starts later. */
    call(name, args) {
      const answer = handler === undefined ? { ok: false, code: REFUSAL.unsupported } : handler(name, args)
      if (name === UI_TOOL.identity && (answer.ok || handler === undefined)) identity = args
      return answer
    },
    /** The drawing row's handler, until its disposer runs. It is told the look Fishball already sent (Fishball sends it once) and checks it as any call. */
    serve(next) {
      handler = next
      if (identity !== undefined) next(UI_TOOL.identity, identity)
      return () => { if (handler === next) handler = undefined }
    },
    report(next) {
      const same = next.exposedUrl === exposure.exposedUrl && next.name === exposure.name
      exposure = next
      if (!same) changed()
    },
    exposure: () => exposure,
  })
}
