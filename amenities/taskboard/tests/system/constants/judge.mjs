/**
 * The step judge (C §7; the owner, 2026-12-07 and 2027-01-02, DESIGN §53.3): the step field autoJudge, taskboard_step redo's note, the judge's one
 * request and its forced tool call with its two answers, the words of its failures, the activity line and the wake-line suffixes.
 */
import { unique } from './harness.mjs'

const VERDICT = Object.freeze({ done: 'done', redo: 'redo' })
export const JUDGE = Object.freeze({
  /** C §9: autoJudge and a redo note are trimmed strings of 0–1000 code points. */
  autoJudgeMax: 1000, redoNoteMax: 1000,
  field: Object.freeze({ autoJudge: (i, j) => 'stages[' + i + '].steps[' + j + '].autoJudge', note: 'note', inline: 'tasks[0].procedure.' }),
  /**
   * C §7: the one user message is exactly {instruction, autoJudge, run, report, targets}; targets are {id, name} with per-request keys S1, S2, …
   * (no real step id, task, stage or review flag).
   */
  userRole: 'user', textBlock: 'text',
  requestKeys: Object.freeze(['autoJudge', 'instruction', 'report', 'run', 'targets']),
  targetKeys: Object.freeze(['id', 'name']),
  targetKey: (n) => 'S' + n,
  realStepId: 'ps_',
  /** The escaped characters of the user text and their JSON escapes. */
  escaped: Object.freeze([['<', '\\u003c'], ['｜', '\\uff5c']]),
  /** The one tool and its schema. */
  tool: 'step_transition',
  verdict: VERDICT,
  verdicts: Object.freeze([VERDICT.done, VERDICT.redo]),
  argKeys: Object.freeze(['note', 'redoStepId', 'verdict']),
  required: Object.freeze(['verdict', 'note']),
  noteMin: 1, noteMax: 1000,
  /** The input budget (UTF-8 bytes of system + user text + the tools JSON). */
  inputBudgetBytes: 32768,
  /** Reasoning off where the model offers it, and the output cap then; the cap as reasoning headroom for any other. */
  reasoningOff: 'off', maxTokens: 1024, reasoningMaxTokens: 8192,
  deadlineMs: 30000,
  /** What a failure is logged as. */
  failure: Object.freeze({ modelUnavailable: 'model-unavailable', timeout: 'timeout', rateLimited: 'rate-limited', modelFailed: 'model-failed', inputBudget: 'input-budget' }),
  /** The one activity line of a verdict. */
  linePrefix: 'step-judge ',
  line: (verdict, stepId, note) => 'step-judge ' + verdict + ' ' + stepId + ' ' + JSON.stringify(note),
  /** C §9: a step line's suffixes in a wake notice, in this order, each only when present (run only above 1). */
  suffix: ({ run, autoJudge, note }) => [
    run > 1 ? ' · run ' + run : '',
    autoJudge ? ' · auto-judge ' + JSON.stringify(autoJudge) : '',
    note ? ' · redo note ' + JSON.stringify(note) : '',
  ].join(''),
})
/** A step's run count as read: a stored step without run reads 1 (C §9). */
export const runOf = (step) => step?.run ?? 1
/** Test data of the judge rows: the scripted replies' pieces and failures (fake-llm step kinds), texts of a given size. */
export const JUDGE_FIXTURE = Object.freeze({
  failCode: 'fbtest-judge-failure',
  /** DSH dsh-llm error.ts: the canonical rate-limit code, with the HTTP status a provider gives it. */
  rateLimit: Object.freeze({ code: 'RATE_LIMIT', status: 429 }),
  wrongTool: 'taskboard_step', blank: '   ',
  reasoning: 'fbtest weighing the report', prose: 'fbtest the step looks done', unknownChunk: 'fbtest-unknown-chunk',
  /** A unique note. */
  note: (label) => 'fbtest verdict ' + label + ' ' + unique(),
  autoJudge: (label) => 'fbtest judge ' + label + ' ' + unique(),
  /** Exactly n code points (an astral symbol each after a unique ASCII head). */
  codePointsOf: (n, symbol = '🐟') => { const head = 'fbtest ' + unique() + ' '; return head + symbol.repeat(n - head.length) },
  /** A report of about n UTF-8 bytes carrying the characters the request escapes. */
  reportOf: (n) => { const head = 'fbtest report <tag> ｜ ' + unique() + ' '; return head + 'r'.repeat(Math.max(0, n - head.length)) },
})