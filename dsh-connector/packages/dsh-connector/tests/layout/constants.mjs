/**
 * Vocabulary for the narrow-width layout rows. Values come from the requirements (UI-FIX-D R1 and R2), from DSH's own
 * words (its header buttons' accessible names) and from the page's data hooks. Everything else is fixture data or
 * harness timing.
 */
export const CHROME = Object.freeze({
  /** The variable naming this suite's Chromium binary (the launcher keeps the brief's mock keychain, basic password store and temp profile). */
  env: 'FBTEST_CHROME',
  tempPrefix: 'fbtest-uifixd-chrome-',
  /** Harness only: how many times a measured row is scrolled back into view while the page settles. */
  revealTries: 5,
  loadMs: 45000,
  /** After a viewport change: layout and DSH's own width budget settle. */
  settleMs: 700,
  /** How long a fresh profile may take to show DSH's first-run notice (absent on SDKs without one). */
  firstRunMs: 8000,
  testMs: 300000,
  /** Where the pointer rests off every row: DSH's empty main area at the wide viewport. */
  away: Object.freeze({ x: 1000, y: 750 }),
})

/** DSH's own UI as a user reaches it (DSH 0.2.1-rc.5 / 0.2.2-rc.1 words and hooks, English). */
export const NAV = Object.freeze({
  tree: '[role=treeitem]',
  sessionKey: 'session:',
  workspaceKey: 'workspace:',
  headerSlot: '[data-slot="conversation.session.header"]',
  actionsSlot: '[data-slot="conversation.session.header.actions"]',
  utilitiesSlot: '[data-slot="conversation.session.header.utilities"]',
  firstRun: 'Continue',
  plugins: 'Plugins',
  connectorCard: 'Agent connector',
  /** Page-side: the deepest element whose text is exactly `text`. */
  findText: (text) => `[...document.querySelectorAll('*')].filter((e) => e.textContent.trim() === ${JSON.stringify(text)}).at(-1)`,
})

/** The viewport widths every requirement names (R1: 320, 390, 768, 1440). */
export const WIDTH = Object.freeze({ all: Object.freeze([320, 390, 768, 1440]), narrow: 390, wide: 1440, clickable: Object.freeze([390, 1440]) })

/** R1: the session header's hooks and words. */
export const HEADER = Object.freeze({
  takeBack: 'data-dsh-connector-take-back',
  managedBy: 'data-dsh-connector-managed-by',
  handOver: 'data-dsh-connector-hand-over',
  handOverMany: 'data-dsh-connector-hand-over-many',
  managedByPrefix: 'Managed by ',
  takeBackWords: 'Take back',
  handOverPrefix: 'Hand over to ',
  handOverManyWords: 'Handover to…',
  /** "Managed by" is display:none when the title row's content box is this wide or narrower (DSH's container query), shown when wider. */
  titleRowPx: 540,
  /** DSH's own header buttons (their accessible names on DSH 0.2.1-rc.5 / 0.2.2-rc.1, English). */
  dshButtons: Object.freeze([/^Open in /, /^More ways to open/, /^More actions$/, /sidebar/i]),
})

/** R2: the connector settings page's hooks and words. */
export const SETTINGS = Object.freeze({
  /** The connector page's hooks: its token card, token rows and limit fields, and the settings kit's tabs, sections and cards. */
  tokens: 'data-dsh-connector-tokens',
  row: 'data-dsh-connector-token-row',
  limit: 'data-dsh-connector-limit',
  tab: 'data-settings-tab',
  section: 'data-settings-section',
  card: 'data-settings-card',
  tabs: Object.freeze({ tokens: 'tokens', advanced: 'advanced' }),
  approvalCard: 'cn.card.approval',
  limitsCard: 'cn.card.limits',
  /** The approval card's two rows (port, DSH name). */
  minRows: 2,
  limitPath: 'maxQueuedInputs',
  alert: 'alert',
  status: 'status',
  switchRole: 'switch',
  menu: 'menu',
  /** The design's phrase for a limit (whole number, 1 or more). */
  errorText: '≥ 1',
  invalidValue: 'abc',
  longLabel: 'Coding agent (MacBook Pro)',
  // The theme does not select a layout mode. Cover every specified width in light,
  // and both named layout modes in dark without repeating the intermediate widths.
  widthsByTheme: Object.freeze({ light: WIDTH.all, dark: Object.freeze([WIDTH.narrow, WIDTH.wide]) }),
  themes: Object.freeze(['light', 'dark']),
})

/** Measurement tolerances (sub-pixel rounding only). */
export const PX = Object.freeze({ epsilon: 0.5, edge: 2, search: 6 })

/** Fixture data (not product values). */
export const FIXTURE = Object.freeze({
  scenario: 'uifixd',
  /** 64 characters: the longest name pair accepts (K1 NAME_RULES.maxChars). */
  longName: 'Navigator of an Extremely Long Principal Name For Truncation Tes',
  oneName: 'Navigator',
  otherName: 'Pathfinder',
  labelBase: 'uifixd-entry',
  idBase: 'uifixd-agent',
})
