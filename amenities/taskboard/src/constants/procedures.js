/** Procedures (docs/design/taskboard-procedure; the owner's limits, Q9); names follow the Project name grammar. */
export const PROCEDURE = Object.freeze({
  stages: Object.freeze({ min: 1, max: 20 }),
  steps: Object.freeze({ min: 1, max: 5 }),
  stepNameChars: Object.freeze({ min: 1, max: 200 }),
  instructionChars: Object.freeze({ min: 0, max: 2000 }),
  /** The owner's auto-judge instructions for the step judge (OPEN-QUESTIONS Q1) and a redo's note to the next session (Q2). */
  autoJudgeChars: Object.freeze({ min: 0, max: 1000 }),
  noteChars: Object.freeze({ min: 0, max: 1000 }),
  /** A step's run count before it is ever reopened (information only, Q3). */
  firstRun: 1,
  perBoard: 100,
  /** The ready-made step after the owner's acceptance that the board runs itself (after-acceptance.js): its name, and the fields a caller gives it. */
  merge: Object.freeze({ name: 'Merge', fields: Object.freeze(['name', 'merge']) }),
  action: Object.freeze({ list: 'list', create: 'create', update: 'update', delete: 'delete' }),
  stepAction: Object.freeze({ place: 'place', done: 'done', skip: 'skip', redo: 'redo', revise: 'revise', block: 'block' }),
  /** Who sent a step back, when it was the owner (steps.js). */
  owner: 'owner',
  /** A step's own statuses beyond the task's (the owner, m06860: a step is an internal task): not created yet, and skipped. */
  status: Object.freeze({ pending: 'pending', skipped: 'skipped' }),
  /** The owner's last decision on a step's review, kept in its history. */
  decision: Object.freeze({ approved: 'approved', sentBack: 'sent_back' }),
  /** Why the connector is told a step's session is stopped and given back. */
  reason: 'The procedure step this session worked on ended.',
  /** Lines of the task's activity about what the owner is asked, and what they answered. */
  asks: (step) => `asks the owner to skip ${step.id} ${JSON.stringify(step.name)}`,
  asksChange: 'asks the owner to change the procedure',
  skippedText: (step) => `the owner lets step ${step.id} ${JSON.stringify(step.name)} be skipped`,
  wantedText: (step) => `the owner wants step ${step.id} ${JSON.stringify(step.name)} done`,
  changedText: 'the owner agrees to the change of the procedure',
  keptText: 'the owner keeps the procedure as it is',
  answered: (task, text, words) => `Task board: task ${task.id} ${JSON.stringify(task.title)}: ${text}. The board goes on by that.${words === undefined ? '' : ` They wrote beside it (their words, quoted): ${JSON.stringify(words)}`}`,
  activity: (action, step) => (step ? action + ' ' + step.id + ' ' + JSON.stringify(step.name) : action),
})
