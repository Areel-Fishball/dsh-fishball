/**
 * Values of the header-entry rows: F-SETTINGS requirements 7, 8, 10 and the F-UI interface (items 8–9: the
 * header-action id and order, the locale namespace), UI-POLISH-F §5 (label, side, glyph), the owner's 2026-12-30 (only
 * "Fishball Settings" is left in the header), DSH's page contracts (the session mark). Copied from the old core settings suite.
 */
export const ENTRIES = Object.freeze({
  clientExport: './client', lang: 'en', langs: Object.freeze(['en', 'zh']),
  pageMark: 'data-fishball-page', sessionMark: 'data-fishball-session', again: 'again',
  hook: 'data-fishball-settings-entry', which: Object.freeze({ fishball: 'fishball' }),
  action: Object.freeze({ fishball: Object.freeze({ id: 'fishball-core-settings', order: 90 }) }),
  /** What the removed DSH settings entry had: its header id, its words, and the class that only it needed. */
  gone: Object.freeze({ id: 'fishball-dsh-settings', words: /DSH settings|DSH 设置/i, style: 'fb-ui-entries' }),
  locale: 'fishball-ui-entries',
  continuation: '#view=settings', otherPanel: 'fbtest-other-panel',
  fragments: Object.freeze([['empty', ''], ['plugins', '#view=plugins'], ['case', '#view=Settings'], ['suffix', '#view=settings2'], ['lang only', '#lang=zh'], ['bare', '#settings']]),
  queryBase: 'http://scripted.test/?view=settings',
  configForms: 'configForms',
  button: 'button', svg: 'svg',
  labels: Object.freeze({ en: Object.freeze({ fishball: 'Fishball Settings' }), zh: Object.freeze({ fishball: 'Fishball 设置' }) }),
  side: 'bottom',
  glyph: Object.freeze({ fishball: /^IconSliders/ }),
})
