/**
 * The outside engines as the cases know them: what the design says of each (sections 3 to 5 and 9), and its fake. A fact here is a
 * requirement, not a copy of the code.
 */
export const CODEX = Object.freeze({
  id: 'codex', name: 'Codex', settingsFolder: '.codex', testedOnly: true, minimum: [0, 180, 0],
  fake: Object.freeze({
    kind: 'codex', command: 'codex', schema: 'codex-app-server.schema.json',
    config: Object.freeze({ version: '0.180.0', account: { type: 'apiKey' }, models: [{ model: 'gpt-fbtest-a', efforts: ['low', 'high'] }, { model: 'gpt-fbtest-b', efforts: ['medium'] }] }),
  }),
  versionLine: (version) => 'codex-cli ' + version,
  /** How the real program words a command it asks for (seen on Linux and macOS, 0.180.0). */
  words: (command) => `/bin/bash -lc ${/[^\w./:@%+=,-]/.test(command) ? (command.includes("'") ? JSON.stringify(command) : `'${command}'`) : command}`,
  /** Whether its newest program runs without asking, by the program's own words for it: the conversation's, and each turn's. */
  isFree(agent) {
    const { params } = agent.journal('in').map(({ message }) => message).filter(({ method }) => ['thread/start', 'thread/resume'].includes(method)).at(-1)
    const turn = agent.lines('in', 'turn/start').at(-1)?.params
    if (turn !== undefined && turn.approvalPolicy !== params.approvalPolicy) throw new Error('a turn and its conversation differ')
    return params.sandbox === 'danger-full-access' && params.approvalPolicy === 'never'
  },
  /** §4: a message during a turn joins it (`turn/steer`). */
  steers: true,
  /** The texts of the messages the program got as turns, oldest first. */
  prompts: (agent) => agent.journal('turn').map(({ text }) => text),
  /** The instructions a session was opened with. */
  instructions: (agent) => agent.lines('in', 'thread/start').map(({ params }) => params.developerInstructions),
  /** How the program was told to go on with an earlier conversation: that conversation's own ids. */
  resumed: (agent) => agent.lines('in', 'thread/resume').map(({ params }) => params.threadId),
  /** The program learns why a call was rejected. */
  tellsReason: true,
  /** A program without a sign-in; `listed`: models_list can tell without starting a session. */
  signedOut: { config: { account: null }, listed: true },
  notSignedIn: 'not-signed-in',
})

export const ANTIGRAVITY = Object.freeze({
  id: 'antigravity', name: 'Antigravity', settingsFolder: '.gemini', testedOnly: true, minimum: [1, 6, 4],
  fake: Object.freeze({
    kind: 'acp', command: 'agy', schema: 'acp.schema.json',
    config: Object.freeze({
      version: '1.6.4', capabilities: { loadSession: true, sessionCapabilities: { resume: {}, systemPrompt: {} } }, modes: { current: 'auto', available: ['default', 'accept-edits', 'auto', 'plan'] },
    }),
  }),
  versionLine: (version) => version,
  /** Whether its newest program runs without asking, by the program's own words for it. */
  isFree: (agent) => agent.journal('start').filter(({ argv }) => argv.includes('acp')).at(-1).argv.includes('--dangerously-skip-permissions'),
  /** §4: the stable protocol has no way to add to a running turn. */
  steers: false,
  prompts: (agent) => agent.journal('turn').map(({ text }) => text),
  instructions: (agent) => agent.lines('in', 'session/new').map(({ params }) => params.systemPrompt?.content.map(({ text }) => text).join('\n')),
  resumed: (agent) => [...agent.lines('in', 'session/resume'), ...agent.lines('in', 'session/load')].map(({ params }) => params.sessionId),
  /** The protocol's answer has no room for a reason. */
  tellsReason: false,
  signedOut: { config: { signedIn: false }, listed: true },
  notSignedIn: 'not-signed-in',
})

/** Put together here: these files are part of the package, and a test looks for the whole value in every file of DSH's home. */
const KEY = ['sk-ant-api03-fbtestcanary', 'Key0123456789abcdefghijklmnopqrstuvwxyz'].join('')
export const CLAUDE = Object.freeze({
  id: 'claude', name: 'Claude Code', settingsFolder: '.claude', minimum: [2, 1, 286],
  fake: Object.freeze({ kind: 'claude', command: 'claude', config: Object.freeze({ version: '2.1.286', key: KEY }) }),
  /** §9: a key in DSH's own environment is nobody's business here: it must never reach the program. */
  env: Object.freeze({ ANTHROPIC_API_KEY: KEY }), key: KEY,
  versionLine: (version) => version + ' (Claude Code)',
  isFree(agent) {
    const { flags } = agent.journal('flags').at(-1)
    if (!['acceptEdits', 'bypassPermissions'].includes(flags['--permission-mode'])) throw new Error('a mode nobody expected')
    return flags['--permission-mode'] === 'bypassPermissions'
  },
  steers: false,
  prompts: (agent) => agent.journal('turn').map(({ text }) => text),
  instructions: (agent) => agent.journal('flags').map(({ flags }) => flags['--append-system-prompt']),
  resumed: (agent) => agent.journal('flags').map(({ flags }) => flags['--resume']).filter((id) => id !== undefined),
  tellsReason: true,
  /** `claude auth status` tells it without a session. */
  signedOut: { config: { signedIn: false }, listed: true },
  notSignedIn: 'not-signed-in',
  secrets: () => ({ key: KEY }),
})
