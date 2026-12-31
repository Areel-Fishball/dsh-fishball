/**
 * The owner's saved icon choice of main as the task board follows it when main draws itself a new icon
 * (amenities/taskboard/docs/project-icon.md "Worn at once"): the board knows the drawings, core the setting.
 */
import { APPEARANCE } from '../settings/constants.js'
import { MAIN_APPEARANCE, appearanceChoiceOf, drawnIconOf } from './appearance.js'

const { icon: ICON, color: COLOR, before: BEFORE } = APPEARANCE.field

/**
 * @param {() => {appearance?: object}} read the settings main's look comes from, live
 * @param {{value(): object | null}} mainIcon main's drawing (index.js `createMainIcon`)
 * @param {(value: object) => Promise<void>} save writes the whole `appearance` setting
 */
export function createIconChoice({ read, mainIcon, save }) {
  return Object.freeze({
    /** The icon and colour in force, saved or not, and the icon worn `before` the drawing while it is known. */
    choice() {
      const settings = read()
      const before = settings[APPEARANCE.setting]?.[BEFORE]
      return { ...appearanceChoiceOf(settings, drawnIconOf(mainIcon.value())), ...(MAIN_APPEARANCE.icons.includes(before) || before === MAIN_APPEARANCE.drawing ? { [BEFORE]: before } : {}) }
    },
    /** Answers whether it was saved. */
    async choose({ icon, color, before }) {
      try {
        await save({ [ICON]: icon, [COLOR]: color, ...(before === undefined ? {} : { [BEFORE]: before }) })
        return true
      } catch { return false }
    },
  })
}
