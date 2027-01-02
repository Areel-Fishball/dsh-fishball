/**
 * Vocabulary for the persona bold-text rule cases (R-B4; README.md beside this file).
 *
 * The requirement: in bold text, Chinese punctuation goes outside the `**` markers, because DSH's
 * chat renderer leaves `**还在进行中：**dsh` unclosed (asterisks shown) and renders
 * `**还在进行中**：dsh` bold. The persona (core's src/persona.js, its PERSONA_ROLE data export) carries
 * the rule line with both forms of the example. Every value here is the requirement's example or
 * fixture text, or the shape of DSH's own shipped web frontend bundle.
 */
import path from 'node:path'

/** fishball-core's folder (tests/persona/ is two levels below it). */
const PACKAGE_DIR = path.join(import.meta.dirname, '..', '..')

export const PERSONA_BOLD = Object.freeze({
  /** The persona module as the plugin ships it (data exports only are read). */
  module: path.join(PACKAGE_DIR, 'src', 'persona.js'),
  roleExport: 'PERSONA_ROLE',
  lineBreak: '\n',
  /** The bold marker, and the two forms of the requirement's example: to write, and not to write. */
  marker: '**',
  asterisk: '*',
  /** The example's words and its Chinese punctuation mark (the full-width colon, U+FF1A). */
  words: '还在进行中',
  punct: '：',
  good: '**还在进行中**：',
  bad: '**还在进行中：**',
})


/** The mdast node types the bold checks read. */
export const MDAST = Object.freeze({ text: 'text', strong: 'strong' })

/** Characters that may follow the punctuation, by class (the renderer decides by what follows a closing marker). */
export const AFTER_PUNCT = Object.freeze({
  latin: 'dsh',
  upper: 'DSH',
  digit: '1',
  accented: 'é',
  cyrillic: 'ж',
  chinese: '好',
  space: ' dsh',
  end: '',
  asciiPunct: '.',
})
/** After which the unclosed form stays unclosed (a letter or digit follows the closing marker), and after which it closes. */
export const AFTER_WORD = Object.freeze(['latin', 'upper', 'digit', 'accented', 'cyrillic'])
export const AFTER_NON_WORD = Object.freeze(['chinese', 'space', 'end', 'asciiPunct'])

/** Chinese (full-width and CJK) punctuation marks: the persona rule covers these. */
export const CHINESE_PUNCT = Object.freeze(['，', '。', '！', '？', '；', '：', '、', '）', '」', '”', '…', '—', '（', '【', '》'])
/**
 * Required task start (2026-12-16): the start rule the persona and the fishball-task-dispatch skill
 * both state. Names are the requirement's own words.
 */
export const TASK_START_RULE = Object.freeze({
  skillFile: path.join(PACKAGE_DIR, 'src', 'skills', 'fishball-task-dispatch', 'SKILL.md'),
  /** The skill's sections start at a level-2 heading. */
  sectionBreak: '\n## ',
  /** Watchdog's start left with dsh-connector-watchdog (owner decision, PS1-ADVISOR): session_start alone. */
  startTools: Object.freeze(['session_start']),
  /**
   * PS1-WORKER C6 (the approved model, 2026-12-22): only a task's own Session starts work sessions, so the start rule is
   * the Task persona's; main's and the Project persona state no part of it. The skill, for the Task, names only
   * `session_start` and sends a manager to the task's session (`taskboard_task`).
   */
  taskRoleExport: 'TASK_PERSONA_ROLE',
  managerRoleExports: Object.freeze(['PERSONA_ROLE', 'PROJECT_PERSONA_ROLE']),
  taskStartTools: Object.freeze(['session_start']),
  managerTool: 'taskboard_task',
  askProject: 'taskboard_ask_project',
  skillOnlyLead: /\btask session\b[^\n]*\bonly role that starts work sessions\b/i,
  skillManagers: /\bmain or a Project session\b[^\n]*\bstart that task's session\b/i,
  taskId: 'taskId',
  /** Tools no role is offered: a work session comes to a task by its start alone. */
  absentTools: Object.freeze(['taskboard_attach', 'taskboard_detach']),
  genericLoader: /use the skill tool/i,
  /** One rule per row: [row name, pattern a passage of the rule must match]. */
  rules: Object.freeze([
    ['taskId required', /\brequire[sd]?\b[^.]*\btaskId\b/i],
    // DESIGN §53.1, §53.3: the board opens the sessions of a procedure's steps itself.
    ['the board opens a procedure\'s steps', /\bprocedure\b[^.]*\bboard (?:itself )?opens\b[^.]*\bsessions?\b/i],
    ['a start is refused while it runs', /\bprocedure\b[^.]*\bstart\b[^.]*\brefused\b/i],
    ['the start attaches the new session', /\bstart itself attaches\b[^.]*\bnew session\b/i],
    ['nothing to attach after the start', /\bstart itself attaches\b[^.]*\b(?:nothing to attach|no (?:second )?attach)\b/i],
    ['board-not-loaded is retryable', /\bboard-not-loaded\b[^.]*\bretryable\b/i],
    ['no replacement session in another folder', /\bnever start a replacement session in another folder\b/i],
  ]),
  /**
   * Rules the change must keep (the Task persona since PS1-WORKER, then the skill). The Watchdog start line ("Pass the same
   * arguments plus purpose and approvable scope.") is gone: no role is offered watchdog_session_start.
   */
  keptPersona: Object.freeze([
    'Never substitute another folder or Ungrouped.',
    'On workspaceError, report the failure and existing session ID; do not start a replacement.',
  ]),
  /** The step rules §53 replaced: nobody but the board starts a session for a step or gives one to a session. */
  goneSteps: Object.freeze([
    /\bSTEP_ALREADY_STAFFED\b/, /\bits own step\b/i, /\bunfinished procedure\b[^.]*\bneeds?\b[^.]*\bstep/i, /\bunstaffed\b/i, /\bstepId\b[^.]*\boptional\b/i,
    /\bstepId\b[^.]*\bgives? it that step\b/i,
  ]),
  /**
   * Work sessions stay until the task closes (owner, 2026-12-30): per section of the skill, what it says; and what it no
   * longer says anywhere.
   */
  staySkill: Object.freeze({
    2: Object.freeze([/\bone unit at a time per session\b/i, /\bnew managed session for each new unit\b/i, /\bfurther unit only when what it already knows helps\b/i]),
    3: Object.freeze([/\bstay with the task until it is done or dropped\b[^.]*\bonly then are they released\b[^.]*\byou release none\b/i]),
    4: Object.freeze([/\bcheck fails\b[^.]*\bback to the session that did the work\b/i, /\bverify the unit again\b[^.]*\bin a new session told what was fixed\b/i]),
  }),
  goneSkill: Object.freeze([/session_release/, /\bsecond unit\b/i, /\brework in a fresh session\b/i]),
})

/**
 * Who runs a procedure, and what every session asks first that is woken because one below it stopped (DESIGN §53, 2027-01-02; step-cases.mjs).
 * The tool and its actions as the board's contract has them.
 */
export const STEP_RULE = Object.freeze({
  task: 'TASK_PERSONA_ROLE',
  project: 'PROJECT_PERSONA_ROLE',
  tool: 'taskboard_step',
  place: 'taskboard_step {taskId, action: "place", place}',
  /** What it told a task session before: that it runs the steps, gives a session the next one, and does those after the acceptance itself. */
  gone: Object.freeze([/\badvance your own procedure steps\b/i, /\bdone, skip, redo\b/i, /\bwoken for those steps\b/i, /\bgives it that step\b/i, /\bdecide the steps\b/i]),
})

/** What others have to know is passed on, and kept (DESIGN §54, 2027-01-02; pass-on-cases.mjs). */
export const PASS_ON = Object.freeze({ task: 'TASK_PERSONA_ROLE', append: 'taskboard_append_own', ask: 'taskboard_ask_project' })

/** A question that needs research is a task (the owner, 2027-01-02; research-cases.mjs): the managers' rule, which a task session is not given. */
export const RESEARCH = Object.freeze({ managers: Object.freeze(['PERSONA_ROLE', 'PROJECT_PERSONA_ROLE']), task: 'TASK_PERSONA_ROLE', topic: /\bdeliverable is the answer\b/i })

/**
 * Who accepts a result, who approves a wait and where a question goes (DESIGN §46, 2026-12-31 and 2027-01-01; acceptance-cases.mjs). Tool names, inputs
 * and hooks as the board's contract has them (docs/plugins/fishball-taskboard.md).
 */
export const ACCEPTANCE_RULE = Object.freeze({
  boardTools: path.join(PACKAGE_DIR, 'src', 'board-tools.js'),
  main: 'PERSONA_ROLE',
  project: 'PROJECT_PERSONA_ROLE',
  task: 'TASK_PERSONA_ROLE',
  roles: Object.freeze(['PERSONA_ROLE', 'PROJECT_PERSONA_ROLE', 'TASK_PERSONA_ROLE']),
  tools: Object.freeze({ submit: 'taskboard_submit_own', block: 'taskboard_block_own', ask: 'taskboard_ask_project', task: 'taskboard_task', tell: 'message_user' }),
  input: Object.freeze({
    submit: 'taskboard_submit_own {taskId, review: {whatToReview, howToVerify}}',
    ask: 'taskboard_ask_project {taskId, question}',
  }),
  /** §46.4: the hooks a task session may ask with, each with its fields; `{kind: "dependency"}` is refused. */
  hooks: Object.freeze([['time', ['at']], ['prerequisites', ['needs']], ['userFeedback', ['cardId', 'questionId']]]),
  hookNames: Object.freeze({ feedback: 'userFeedback', prerequisites: 'prerequisites' }),
  gone: Object.freeze([
    /\bkind: "dependency"/,
    /\bblocks itself\b/i,
    /\bonly the owner (?:accepts it or sends it back|approves or sends back)\b/i,
    /\bthe board’s follow-ups\b/i,
    /\bnot reminded of the task\b/i,
    /\bcannot accept a task for the owner\b/i,
  ]),
  /** A sentence on the owner who accepts something, and the words that leave it to the manager or the owner (§46.2, 2027-01-01). */
  ownerAccepts: /\bowner\b[^.;]*\baccepts?\b/i,
  managerOrOwner: /\bor the owner accepts\b/i,
})

/** Texts for the sentence-level cases. */
export const BOLD_SENTENCES = Object.freeze({
  midLine: Object.freeze({ text: '状态：**还在进行中**：dsh 继续', strong: Object.freeze(['还在进行中']) }),
  twoBold: Object.freeze({ text: '**还在进行中**：dsh 和 **另一个**：abc', strong: Object.freeze(['还在进行中', '另一个']) }),
  list: Object.freeze({ text: '- **还在进行中**：dsh\n- **完成**：x', strong: Object.freeze(['还在进行中', '完成']) }),
})
