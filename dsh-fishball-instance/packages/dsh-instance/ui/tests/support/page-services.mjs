/** The page services of a scripted DSH page: `slots` and `locale` (dsh-test-support), and `layout` (the selected panel). */
import { pageServices as slotsAndLocale } from 'dsh-test-support/page-services'

/** @param shim - a createReactShim() instance; @param lang - the page language. */
export function pageServices(shim, lang) {
  let active = null
  const layout = {
    panelInfo: { getSnapshot: () => ({ activePanelId: active }), subscribe: () => () => {} },
    selectPanel(id) { active = id; shim.rerender() },
    toggleSidebar() {},
  }
  return { ...slotsAndLocale(shim, lang), layout }
}
