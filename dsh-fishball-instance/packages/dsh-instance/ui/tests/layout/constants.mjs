/** The layout rows' harness values: the browser, DSH's own page as a user reaches it, and the measuring tolerance. */
export const CHROME = Object.freeze({
  /** The variable naming this suite's Chromium binary. */
  env: 'FBTEST_CHROME',
  tempPrefix: 'fbtest-uifixd-chrome-',
  width: 1440,
  height: 900,
  startMs: 20000,
  pollMs: 100,
  loadMs: 45000,
  /** After a change of layout. */
  settleMs: 700,
  /** How long a fresh profile may take to show DSH's first-run notice (absent on SDKs without one). */
  firstRunMs: 8000,
  testMs: 300000,
  /** Where the pointer rests off every row: DSH's empty main area. */
  away: Object.freeze({ x: 1000, y: 750 }),
})

/** DSH's own UI (its words are English under this browser). */
export const NAV = Object.freeze({
  /** Drawn also while the home has no session. */
  tree: '[role=tree]',
  firstRun: 'Continue',
  getStarted: 'Get started',
  /** Another main view, so that the Fishball row is not the selected one. */
  elsewhere: 'Plugins',
})

/** Measurement tolerance (sub-pixel rounding only). */
export const PX = Object.freeze({ epsilon: 0.5 })

/** The stand-in instance (instance-fixture/): its bundle, its test routes and Fishball's name in the sidebar. */
export const FIXTURE = Object.freeze({
  bundle: 'fbtest-look-instance',
  label: 'look-layout',
  name: 'Look Hosted',
  call: '/api/fbtest-look/call',
  child: '/api/fbtest-look/child',
})

/** The sidebar row under test (dsh-instance-ui) and its routes. */
export const ROW_UI = Object.freeze({
  name: 'dsh-instance-ui',
  services: '/api/dsh-instance-ui/services',
  events: '/api/dsh-instance-ui/events',
  opened: '/api/dsh-instance-ui/opened',
})

/** Fishball's sidebar tools these rows call. */
export const TOOL = Object.freeze({ identity: 'embed-ui.identity.set', signal: 'embed-ui.attention.signal' })
