/**
 * Answers Fishball's sidebar tools (src/child/ui-tools.js: their names and what core offers) on the host. The call
 * comes over the authenticated wire of the embedded Fishball, so there is one caller; its arguments are still held to
 * the tool's shape here, because the browser draws what is stored.
 */
import { NOTIFY, UI_TOOL } from '../../../src/child/ui-tools.js'
import { UI_CODE } from './constants.js'
import { appearanceOf, isRecord, validIcon } from './icon.js'

const ACCEPTED = Object.freeze({ ok: true, data: Object.freeze({ accepted: true }) })
const refused = (code) => Object.freeze({ ok: false, code })
const INVALID = refused(UI_CODE.invalidArguments)
/** Whether `args` is a record of `names` only, each value passing its check; `required` ones present. */
const shaped = (args, checks, required) => isRecord(args) && Object.entries(args).every(([name, value]) => Object.hasOwn(checks, name) && checks[name](value))
  && required.every((name) => Object.hasOwn(args, name))
const isText = (value) => typeof value === 'string'
const isFlag = (value) => typeof value === 'boolean'

/**
 * @param state - the UI state (`./state.js`)
 * @returns `(name, args) => {ok: true, data} | {ok: false, code}`
 */
export function uiCalls(state) {
  const calls = {
    // 1 to NOTIFY.maxChars code points after trimming. The shown message is the trimmed text, plain.
    [UI_TOOL.notify](args) {
      if (!shaped(args, { message: isText, important: isFlag }, ['message'])) return INVALID
      const text = args.message.trim()
      if (text.length === 0) return refused(UI_CODE.messageEmpty)
      if ([...text].length > NOTIFY.maxChars) return refused(UI_CODE.limitExceeded)
      state.notify(text, args.important === true)
      return ACCEPTED
    },
    [UI_TOOL.signal](args) {
      if (!shaped(args, { important: isFlag }, ['important'])) return INVALID
      state.signal(args.important)
      return ACCEPTED
    },
    [UI_TOOL.state]: (args) => (shaped(args, {}, []) ? { ok: true, data: state.attention() } : INVALID),
    [UI_TOOL.identity](args) {
      if (!shaped(args, { icon: (value) => value === null || isRecord(value), appearance: isRecord }, ['icon'])) return INVALID
      const { icon, appearance } = args
      if (icon !== null && !validIcon(icon)) return refused(UI_CODE.invalidIcon)
      const look = appearance === undefined ? null : appearanceOf(appearance, icon)
      if (look === undefined) return refused(UI_CODE.invalidAppearance)
      state.setIdentity(icon, look)
      return ACCEPTED
    },
  }
  return (name, args) => (Object.hasOwn(calls, name) ? calls[name](args) : refused(UI_CODE.unsupported))
}
