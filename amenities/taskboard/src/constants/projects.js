/**
 * Projects (docs/design/taskboard-v3, docs/design/project-session): board folders. The Default Project is
 * known by its reserved ID and never deleted; it has no separate Project session because main is its root
 * Project session. `idSpelling` names are reserved, so a one-segment path is never ambiguous with an ID.
 * The Project icon IDs are the built-in SVG set: legacy records without one resolve to `defaultIcon` on
 * read without a migration write.
 */
import { TOOL } from './host.js'
export const PROJECT_ICONS = Object.freeze(['folder', 'flag', 'rocket', 'book', 'wrench', 'flask'])

/**
 * A Project's self-drawn icon (docs/project-icon.md, owner-approved design/project-icon): a monochrome outline SVG
 * the model submits, checked by a strict whitelist and stored only in its canonical shape form, plus one key of
 * the four-colour palette. The bounds are the approved ones: the text, the square viewBox side, the primitive and
 * path-segment counts. Only flat primitives with currentColor/none paint exist, so no stored value can reference
 * anything outside the drawing.
 */
export const PROJECT_DRAWN = Object.freeze({
  maxBytes: 16384,
  /**
   * The transfer bound on each canonical attribute value, in characters: the connector's identity tool holds
   * every value it is sent to the same number (dsh-connector src/ui/constants.js UI_ICON.maxValueChars; the root
   * tests/project-icon-contract.test.mjs ties them). Canonicalising can lengthen a value, so the submitted text's
   * byte bound alone does not keep a stored drawing within it.
   */
  maxValueChars: 16384,
  side: Object.freeze({ min: 1, max: 512 }),
  maxShapes: 64,
  /** Path segments and polyline/polygon points together, over the whole drawing. */
  maxSegments: 512,
  /** polyline/polygon `points`: at least `minPoints` points of `pointLength` numbers each. */
  minPoints: 2,
  pointLength: 2,
  root: 'svg',
  namespace: Object.freeze({ attribute: 'xmlns', value: 'http://www.w3.org/2000/svg' }),
  viewBox: 'viewBox',
  /** `[minX, minY, width, height]`. */
  viewBoxLength: 4,
  /** Optional root display sizes: checked like the viewBox side, never stored (each seat sizes the icon). */
  size: Object.freeze(['width', 'height']),
  /** Each primitive's geometry attributes; `required` ones must be present, the rest default as SVG does. */
  geometry: Object.freeze({
    path: Object.freeze(['d']),
    circle: Object.freeze(['cx', 'cy', 'r']),
    rect: Object.freeze(['x', 'y', 'width', 'height', 'rx', 'ry']),
    line: Object.freeze(['x1', 'y1', 'x2', 'y2']),
    polyline: Object.freeze(['points']),
    polygon: Object.freeze(['points']),
  }),
  required: Object.freeze({
    path: Object.freeze(['d']), circle: Object.freeze(['r']), rect: Object.freeze(['width', 'height']),
    line: Object.freeze([]), polyline: Object.freeze(['points']), polygon: Object.freeze(['points']),
  }),
  /** Geometry that must not be negative (SVG treats those as errors). */
  nonNegative: Object.freeze(['r', 'width', 'height', 'rx', 'ry', 'stroke-width']),
  /** The one primitive that a fill does not paint. */
  unfilled: 'line',
  /** Free-form geometry with its own grammar; every other geometry attribute is one number. */
  pathData: 'd',
  points: 'points',
  /** Paint keywords; `stroke-width` is the one numeric paint attribute. */
  paint: Object.freeze({
    fill: Object.freeze(['currentColor', 'none']),
    stroke: Object.freeze(['currentColor', 'none']),
    'stroke-linecap': Object.freeze(['butt', 'round', 'square']),
    'stroke-linejoin': Object.freeze(['miter', 'round', 'bevel']),
    'fill-rule': Object.freeze(['nonzero', 'evenodd']),
  }),
  strokeWidth: 'stroke-width',
  /** SVG's initial paint, written out on every stored shape so no client depends on inheritance. */
  defaults: Object.freeze({ fill: 'currentColor', stroke: 'none' }),
  /** Path commands and how many numbers one segment of each takes; arc flags are its 4th and 5th numbers. */
  commands: Object.freeze({ m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }),
  arcFlags: Object.freeze([3, 4]),
  arc: 'a',
  moveTo: 'm',
  lineTo: 'l',
  colors: Object.freeze(['blue', 'amber', 'violet', 'mint']),
  /** `iconRevision`: absent (`none`) before the first drawing, `first` after it, +`step` per drawing and per clear. */
  revision: Object.freeze({ none: 0, first: 1, step: 1 }),
  /** set_project_icon's arguments; `for` is main's alone. */
  fields: Object.freeze({ svg: 'svg', color: 'color', name: 'name', redraw: 'redraw', for: 'for' }),
  /** Whom main draws for: itself, worn at once, or a Project, whose form takes it from the saved icons. */
  for: Object.freeze({ fishball: 'fishball', project: 'project' }),
  /** What the tool's answer adds: an icon for a Project is nowhere yet, or main's could not be put on. */
  waits: 'Saved with the owner’s icons. The Project does not have it yet: it waits in the owner’s form until they save.',
  notWorn: 'The icon is saved, but Fishball could not be switched to it. Tell the owner to pick it in the Fishball appearance settings.',
  /** Fishball's icon choice in core (fishball-core `appearance.icon`): the drawing, and the preset an owner starts on. */
  worn: Object.freeze({ drawing: 'drawing', none: 'fishball' }),
})
/** The drawn icons kept for picking again (saved-icons.js): one list, `max` of them, each with a short name. */
export const SAVED_ICONS = Object.freeze({
  max: 24,
  nameChars: 40,
  fullHint: 'The owner keeps at most 24 drawn icons. Ask them to remove one they no longer want, in the icon choices of a Project’s form or of Fishball’s settings, then try again.',
})
/**
 * When a theme gets its own child Project (owner, 2026-12-24): one rule for main's tool and what a Project session is told, each
 * with the action its tools allow; core's personas state it word for word (its PROJECT_WHEN).
 */
const whenRule = (action) => `Before you add another task on a theme that already has tasks, check this rule. When a series of tasks belongs to one theme and the owner is still raising tasks on it, give that theme its own child Project: ${action}. Otherwise create the task in the current Project and get it done; a single task is not a reason for a new Project, and one final deliverable counts as one task, however long it is or however many parts it has.`
/**
 * Said to a Project session right before the rule (owner, 2026-12-25): the rule always holds for the Project's own theme, so
 * without this it may propose a sub-Project for itself. Core's Project persona says it word for word (its OWN_THEME).
 */
const OWN_THEME = 'This Project is already the one for its own theme: keep that work here as tasks; the next rule is about a narrower theme inside it.'
/** How many unfinished tasks a Project session needs to open a sub-Project by itself (the owner, 2027-01-01). */
const OPENING_TASKS = 2
export const PROJECT = Object.freeze({
  defaultId: 'p_default',
  whenRule: whenRule('use one that fits or create it, and move the theme’s open tasks there'),
  /**
   * Who makes and who moves the tasks of a new Project, one rule for main's guide and tool and `brief.taken`; core's main persona states it word for word
   * (its NEW_PROJECT). Told apart wrongly, tasks end up doubled or left behind (2026-12-24).
   */
  newRule: 'Put the whole request in its brief, new tasks included: its session starts on it at once, so add no task for it. Tasks that already exist are moved there after the create; name them in the brief as coming, not as work to create.',
  defaultName: 'Default Project',
  icons: PROJECT_ICONS,
  defaultIcon: 'folder',
  /** The colours the owner may give a Project: those of Fishball's own appearance (fishball-core MAIN_APPEARANCE.colors). */
  colors: Object.freeze(['magenta', 'coral', 'amber', 'leaf', 'mint', 'blue', 'violet', 'slate']),
  separator: '/',
  /** How deep Projects nest (owner, 2026-12-24): Default Project is level `rootDepth`, and Home's Projects are its children. */
  rootDepth: 1,
  maxDepth: 4,
  depthHint: 'Projects nest at most 4 levels deep, Default Project included. Choose a higher parent.',
  /** Why a new name is refused when its reader cannot see it. */
  nameHint: Object.freeze({
    blank: 'The name shows nothing.',
    unseen: 'The name has invisible or text-direction characters; give it without them.',
  }),
  /** The name a restored Project gets when another took its own meanwhile. */
  restoredName: (name, count) => `${name} (${count})`,
  /** How much of a Project's goal a board read shows (code points), so that its purpose can be told from the index. */
  goalChars: 120,
  dotSegments: Object.freeze(['.', '..']),
  normalForm: 'NFC',
  idSpelling: /^p_(?:default|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/,
  action: Object.freeze({ create: 'create', start: 'start', rename: 'rename', list: 'list', delete: 'delete', archive: 'archive' }),
  /** The create argument naming the new Project's parent. */
  parentField: 'parent_project_id',
  /**
   * A Project session opens sub-Projects under its own (the owner, 2027-01-01; sub-projects.js): at once when the owner asks it in
   * its conversation, by itself only with `tasks` unfinished ones of its own that go along. A brief quotes the request its
   * Project came from, and on 2026-12-22 sessions repeated it: 39 Projects in 12 minutes. Wording did not stop that, the board does.
   */
  opening: Object.freeze({
    tasks: OPENING_TASKS,
    /** The Project guide and the tool say it beforehand. */
    rule: `${OWN_THEME} ${whenRule('use one that fits, or open it and take the theme’s open tasks along')} When the owner asks you for a sub-Project, open it at once unless one already fits, with or without tasks. By yourself you open one only with at least ${OPENING_TASKS} unfinished tasks of yours that no session has taken along before, and not in your first turn; the board refuses anything else.`,
    hint: `By yourself you open a sub-Project only when at least ${OPENING_TASKS} of your own unfinished tasks go along in taskIds, and not before your first turn is over. Watching tasks, and tasks a session already took along into a Project it opened, do not count. Do not add tasks or try another name to get past this: keep the work here as tasks. The owner can ask you for the sub-Project in this conversation; then it needs no tasks.`,
    /** What a create tells its caller: the session has the brief, or did not start. */
    opened: 'The sub-Project has this brief and the tasks you named, and its session starts on them now. Do not send it the same request again or add a task for it. Tell the owner in one sentence what you opened and how many tasks went along.',
    notStarted: 'The sub-Project and its tasks are there, but its session did not start. Main was told and starts it again. Do not open another one; tell the owner in one sentence.',
    /** What an archive that took the tasks back tells its caller. */
    takenBack: 'The tasks in taskIds are yours again and go on; a watch on one is paused until you resume it.',
    /** The same for a Project whose session never started: there is no session to archive. */
    takenOnly: 'The tasks in taskIds are yours again and go on. The Project itself stays, empty, because its session never started and there is nothing to archive. Do not start it. Tell the owner in one sentence that they can delete it on its page.',
  }),
  /** Who asked for a deletion preview; a confirm token is valid only for the same caller. */
  caller: Object.freeze({ owner: 'owner', manager: 'manager' }),
  token: Object.freeze({ algorithm: 'sha256', encoding: 'hex' }),
  /** Why the connector is told a session is stopped and given back by a Project deletion. */
  reason: 'The project of the task this session worked on was deleted.',
  activity: (path) => 'dropped with project ' + path,
  /** The rest of a brief whose goal the owner wrote on the page, for a new Project and for a new task (the owner, 2026-12-29). */
  ownerBrief: Object.freeze({
    criteria: 'The owner gave none. Work out from the goal what they can check, and say it when you report.',
    background: 'The owner added this on the page. The goal is their own words, whole; nothing else was said. Ask them only for what you cannot find out and must not assume.',
  }),
  /** PS1 Project session binding, brief and single handoff record (contracts PROJECT_SESSION/PROJECT_BRIEF). */
  session: Object.freeze({
    prefix: 'session-fishball-project-',
    briefPrefix: 'fb_project_brief_',
    /** One Project per create request, so its reserved Session position is always zero. */
    position: 0,
    status: Object.freeze({ starting: 'starting', active: 'active', startFailed: 'start-failed' }),
    handoff: Object.freeze({ reserved: 'reserved', bound: 'bound', queued: 'queued', admitted: 'admitted', failed: 'failed' }),
  }),
  /** The immutable first brief's stored shape and the ordinary text blocks handed to core's ensure. */
  brief: Object.freeze({
    /** What a create or start that handed the brief over tells its caller, who else asks for or makes the same work again (2026-12-24). */
    taken: 'The Project session has this brief and starts on it now. Do not send it the same request again or add a task for it. If the brief names existing tasks as coming, move them there now.',
    /** What a start tells it when the session had the brief before. */
    had: 'Nothing was sent: this Project session already had its brief. For new work, or to go on with interrupted work, main uses taskboard_project_message.',
    fields: Object.freeze(['goal', 'criteria', 'background']),
    head: (projectId) => `Fishball project ${projectId}`,
    section: (heading, text) => `${heading}:\n${text}`,
    separator: '\n\n',
    sections: Object.freeze([['Goal', 'goal'], ['Acceptance criteria', 'criteria'], ['Background', 'background']]),
    /**
     * The request a Project came from often names other Projects too. Its session cannot see those and once took the words
     * as its own order and made a second copy (2026-12-23), so they are marked as the background they are.
     */
    ownerWords: "Owner's words this Project was created from (background, for reference only). They were already acted on: do only this Project's own goal above. If they ask something of this Project that its goal lacks, ask about it instead of dropping it. What they ask for other Projects is not yours, and do not create this or another Project because of them:",
    /** The line of a brief stored before each kept its own (2026-12-24): it may be in its session's history already, and must be sent again as it was. */
    ownerWordsBefore: "Owner's words:",
    textBlock: 'text',
  }),
  /** Where a started Project's session stands until it completed a turn (project-start.js). */
  firstTurn: Object.freeze({ awaited: 'awaited', failed: 'failed', retried: 'retried' }),
  /** What is said of a Project whose session does not run (project-start.js). */
  start: Object.freeze({
    notice: 'project-start:', again: 'project-again:', separator: ':',
    /** The code of a first turn that ended in an error without one. */
    firstTurnCode: 'project-first-turn-failed',
    /** The code of a first turn that archiving the Project ended. */
    archivedCode: 'project-first-turn-archived',
    failed: ({ id, name }, code) => `Project ${JSON.stringify(name)} (${id}) needs to be started: its session could not be started (${code}), so what comes for it waits there. Start it again with ${TOOL.project} {action: "start", id: "${id}"}, or, when the cause is not yours to fix (such as an unavailable model or used-up quota), tell the owner. Do not retry again and again. You cannot answer or decide what waits: its own session does once it runs.`,
    never: ({ id, name }) => `Project ${JSON.stringify(name)} (${id}) needs to be started: it is from before Projects had sessions of their own, and something now waits for it. Start it with ${TOOL.project} {action: "start", id: "${id}", goal, criteria, background}: a complete brief from what the board and the owner say; ask the owner if you do not know. You cannot answer or decide what waits: its own session does once it runs.`,
    goOn: 'Your first turn did not finish, and you were started again. Your brief is above: check what is already there, then carry it out.',
  }),
  /** What a Project's session is told of the owner's edit of it on the page (project-edit.js), all changes of one save together. */
  edited: Object.freeze({
    notice: 'project-edited:',
    head: 'The owner edited this Project on the page.',
    change: (what, before, after) => `${what}: ${before} -> ${after}.`,
    name: 'Name', icon: 'Icon', color: 'Colour', noColor: 'none',
    /** A drawn icon, by its saved name if it still has one. */
    drawn: (name) => (name === undefined ? 'drawn' : `drawn ${JSON.stringify(name)}`),
    goal: (before, after) => `What this Project is for changed. ${before === undefined ? '' : `Before: ${JSON.stringify(before)} `}Now: ${JSON.stringify(after)} Where your brief says otherwise, the new text holds. Running tasks go on. Check the open ones against it, and add a requirement to each one that no longer fits.`,
  }),
  /** A Project is archived and goes back to its parent (project-reclaim.js): what the sessions are told. */
  reclaim: Object.freeze({
    notice: 'project-reclaimed:', restoredNotice: 'project-restored:', requestNotice: 'project-archive-request-over:',
    /** The whole final status, in code points. */
    statusChars: 600,
    head: ({ id, name }) => `Project ${JSON.stringify(name)} (${id}) was reclaimed and archived. Its final status:`,
    goal: (goal) => `Goal: ${goal}`,
    counts: (done, dropped, unfinished) => `Tasks: ${done} done, ${dropped} dropped${unfinished === 0 ? '' : `, ${unfinished} unfinished (stopped; they go on when the owner restores the Project)`}.`,
    task: (title, report) => (report === undefined ? `- ${title}` : `- ${title}: ${report}`),
    /** How long a restore waits for the archive's stops that are still on their way (ms). */
    stopWaitMs: 5_000,
    /** How often to look whether a session DSH said it would restore has left the archive. */
    unarchiveCheck: Object.freeze({ ms: 250, times: 40 }),
    running: Object.freeze({ reason: 'running', hint: 'Its Project session, or one of a sub-Project, is still working. Try again once it is idle.' }),
    open: Object.freeze({ reason: 'open-tasks', hint: 'A Project is archived only when no task is open in it or in a Project below it, watching tasks too. Have them finished or dropped first, or take them into your own Project with takeTasks true.' }),
    above: ({ name }) => `A sub-Project is restored only once no Project above it is archived. Restore ${JSON.stringify(name)} first.`,
    /** How many of the open tasks a refusal names. */
    shown: 20,
    /** `lifted`: how the constraint it had set was resolved meanwhile, if it was. */
    taskGoOn: (lifted) => 'Your Project was archived, which stopped your turn and your work sessions. The owner has restored it.'
      + (lifted === undefined ? '' : ` Meanwhile the constraint you had set was lifted: ${lifted}.`)
      + ' Check the state of your work and of your work sessions, then continue.',
    projectGoOn: 'Your Project was archived in the middle of your turn. The owner has restored it, and its tasks go on. Check what is already done, then continue.',
    /** Said once to a session that asked the owner for an archive on a board of 1.5.0. */
    requestOver: ({ id, name }) => `You asked the owner whether Project ${JSON.stringify(name)} (${id}) may be archived with unfinished tasks. That question is gone: a Project is archived only when no task is open in it or below it. It goes on as before.`,
  }),
  run: Object.freeze({
    /** A Project session start failure without a core typed code. */
    failedCode: 'handoff-failed',
    running: 'running',
  }),
})
