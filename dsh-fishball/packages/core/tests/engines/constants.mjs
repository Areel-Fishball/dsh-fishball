/** Fixture data and harness timing of the engine cases. */
/** Fixture secrets: each looks like the real thing to a masker, and is found anywhere by its middle part. */
const canary = (name) => `fbtestcanary${name}`
export const CANARY = Object.freeze({
  /** In DSH's environment, for nobody. */
  environment: canary('Env') + '0a1b2c3d4e5f',
  /** What the program itself prints: a key in a command's output, in its own words, on its error stream, in an error. */
  output: 'sk-proj-' + canary('Output') + '9Z8Y7X6W5V4U3T2S1R0Q',
  said: 'ghp_' + canary('Said') + '0123456789ABCDEFGHIJ',
  stderr: 'sk-proj-' + canary('Stderr') + '9Z8Y7X6W5V4U3T2S1R0Q',
  error: 'sk-proj-' + canary('Error') + '9Z8Y7X6W5V4U3T2S1R0Q',
  /** The sign-in's own details, which the program tells the connector. */
  account: canary('account') + '@example.com',
})
/** The part of a canary that a mask must not leave. */
export const heart = (value) => /fbtestcanary[A-Za-z]+/.exec(value)[0]
export const TIME = Object.freeze({ /** An idle session's program is closed after this. */ idleMs: 10 * 60_000 })
export const TURN_OUTCOME = Object.freeze({ completed: 'completed', stopped: 'stopped' })
