/**
 * DSH's Session panel on Fishball's page (DESIGN §45.1): the task sessions of Everything or of a Project and of every Project below it
 * (the owner, 2027-01-02), the work sessions of a task, and no Environment. The page at the component level (support/session-page.mjs); DSH draws the rows, so what a row says is
 * what the page hands DSH's `sessionPanelActivities`. Expected values are the requirements'.
 * Techniques: DT (conversation × list; conversation × where a Project stands; depth × time; status × row; what a report has × hover text; whose
 * card × hover word), EP (languages, names, order, style), ST (frames, a card that comes and goes, a task's work submitted and accepted, several
 * closed at once, a Project below that changes, services), UC (a press).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { ASK } from './support/ask-card.mjs'
import {
  ARRIVALS, DEFAULT, LANGS, MAIN, MINUTE, NOW, SERVICE, STATUS, TARGETS, TOPIC, askOf, asksFrame, boardFrame, cardOf, closedCards, projectOf, relayId, relayOf, sessionPage, workOf,
} from './support/session-page.mjs'

const LIST = Object.freeze({ tasks: 'fishball-tasks', work: 'fishball-work' })
/** DSH's own section of the panel, registered at priority 0 (dsh-client-ui-session-panel). */
const ENVIRONMENT = Object.freeze({ id: 'environment', priority: 0 })
const WORDS = Object.freeze({
  en: Object.freeze({ tasks: 'Task Sessions', work: 'Work Sessions', noTasks: 'No Task Sessions', noWork: 'No Work Sessions', here: 'Shown Here', untitled: 'Untitled Session', running: 'Running', waiting: 'Waits for Its Task', answer: 'Waiting for You', idle: 'Idle', unknown: 'Unknown', yesterday: 'Yesterday' }),
  zh: Object.freeze({ tasks: '任务会话', work: '工作会话', noTasks: '暂无任务会话', noWork: '暂无工作会话', here: '正在看', untitled: '未命名会话', running: '运行中', waiting: '等任务会话处理', answer: '等你处理', idle: '空闲', unknown: '未知', yesterday: '昨天' }),
})
const DAY = 24 * 60 * MINUTE
const RELAY_OTHER = 'fbtest-other-session'

const alpha = projectOf('alpha', 'Alpha')
const beta = projectOf('beta', 'Beta', { parent: alpha })
const empty = projectOf('empty', 'Empty')
const running = workOf('running', 'Fix the build', { state: 'running' })
const kept = workOf('kept', 'Read the logs', { kept: true })
const ofAlpha = cardOf('alpha', 'Task of Alpha', { project: alpha, sessions: [running, kept] })
const CARDS = Object.freeze([
  cardOf('own', 'Task of Default'), ofAlpha, cardOf('beta', 'Task of Beta', { project: beta }), cardOf('bare', 'Task without work', { project: beta }),
  cardOf('done', 'Done task', { status: STATUS.done }), cardOf('dropped', 'Dropped task', { project: alpha, status: STATUS.dropped }),
])
const BOARD = boardFrame({ projects: [alpha, beta, empty], cards: CARDS })
const [ownTask, , betaTask, bareTask] = CARDS
const RELAYS = Object.freeze({ [relayId(running)]: relayOf(running, ofAlpha), [relayId(workOf('free', 'Unassigned'))]: relayOf(workOf('free', 'Unassigned'), null) })
const texts = (p, sessionId, list) => p.follow(sessionId, list).rows().map((row) => row.text)
const rowOf = (p, sessionId, list, id) => p.follow(sessionId, list).rows().find((row) => row.id === id)
/** A page whose one task of Default has these work sessions. */
const withWork = (t, sessions, options = {}) => {
  const card = cardOf('one', 'One', { sessions, ...options.card })
  return sessionPage(t, { board: boardFrame({ cards: [card] }), ...options }).then((p) => ({ p, card, rows: () => p.follow(card.taskSessionId, LIST.work).rows() }))
}

/**
 * The tree of the branch cases: North / Deep / Leaf, with South beside North, and Shut, archived in North, with Inner, not archived itself,
 * under it. Each holds an open task named for it and a closed one. Without a message a task is dated from its creation; these have neither.
 */
const north = projectOf('north', 'North')
const deep = projectOf('deep', 'Deep', { parent: north })
const leaf = projectOf('leaf', 'Leaf', { parent: deep })
const shut = projectOf('shut', 'Shut', { parent: north, archived: true })
const inner = projectOf('inner', 'Inner', { parent: shut })
const south = projectOf('south', 'South')
const TREE = Object.freeze([north, deep, leaf, shut, inner, south])
const taskOf = (project, more = {}) => cardOf((project?.id ?? 'default') + (more.key ?? ''), 'Task of ' + (project?.name ?? 'Default') + (more.key ?? ''), { project, createdAt: null, ...more.card })
const OPEN = new Map([null, ...TREE].map((project) => [project, taskOf(project)]))
const DONE = [null, ...TREE].map((project) => taskOf(project, { key: ' done', card: { status: STATUS.done } }))
const BRANCH = boardFrame({ projects: TREE, cards: [...DONE, ...OPEN.values()] })
/** Open tasks that no one of Everything, North and Deep may see, beside South's closed one. */
const HIDDEN = boardFrame({ projects: TREE.filter((project) => project !== south), cards: [OPEN.get(shut), OPEN.get(inner), ...DONE] })

// ------------------------------------------------------------------------------------------------ what each conversation lists
const NOTHING = Object.freeze([])
for (const [row, sessionId, tasks, work] of [
  ['Everything', MAIN, [ownTask, ofAlpha, betaTask, bareTask].map(({ title }) => title), NOTHING],
  ['a Project with a child Project', alpha.projectSessionId, [ofAlpha, betaTask, bareTask].map(({ title }) => title), NOTHING],
  ['the child Project', beta.projectSessionId, [betaTask.title, bareTask.title], NOTHING],
  ['a task session', ofAlpha.taskSessionId, NOTHING, [running.title, kept.title]],
  ['a relayed work session of the task', relayId(running), NOTHING, [running.title, kept.title]],
  ['a relayed work session that no task holds', relayId(workOf('free', '')), NOTHING, NOTHING],
  ['a closed task\'s session', 'session-task-done', NOTHING, NOTHING],
  ['any other session', RELAY_OTHER, NOTHING, NOTHING],
]) {
  caseTest('PANEL-LIST-DT-01', row, `${row} → ${tasks.length} task session(s) and ${work.length} work session(s): the open tasks of its level and below, or its task's work sessions, kept ones included`, async (t) => {
    const p = await sessionPage(t, { board: BOARD, relays: RELAYS })
    assert.deepEqual(texts(p, sessionId, LIST.tasks).toSorted(), [...tasks].toSorted(), 'task sessions')
    assert.deepEqual(texts(p, sessionId, LIST.work), work, 'work sessions')
    const said = Object.entries(await p.sections(sessionId)).filter(([, { text }]) => text !== '').map(([id]) => id)
    assert.deepEqual(said, [], 'a list with rows, or none at all, needs no line of its own')
  })
}

/** [the conversation, the task it lists] */
for (const [row, sessionId, card] of [['Everything', MAIN, ownTask], ['a Project', alpha.projectSessionId, ofAlpha]]) {
  caseTest('PANEL-LIST-ST-01', row, `in ${row} a task whose work is submitted stays listed, and so do its work sessions: it waits for the owner and is not closed; accepted, it is listed no more`, async (t) => {
    const others = CARDS.filter(({ id }) => id !== card.id)
    const boardWith = (next) => boardFrame({ projects: [alpha, beta, empty], cards: [next, ...others] })
    const p = await sessionPage(t, { board: BOARD })
    // The tree has a Project's tasks while the owner is in it.
    if (card.project_id !== DEFAULT) await p.openRow(alpha.id)
    const work = card.sessions.map(({ title }) => title)
    const before = texts(p, sessionId, LIST.tasks).toSorted()
    assert.ok(before.includes(card.title), 'precondition: listed')
    await p.setBoard(boardWith({ ...card, status: STATUS.submitted }))
    assert.deepEqual([texts(p, sessionId, LIST.tasks).toSorted(), texts(p, card.taskSessionId, LIST.work)], [before, work])
    assert.ok(p.row(card.id), 'its sidebar row')
    rowOf(p, sessionId, LIST.tasks, card.id).action.onClick()
    await p.settle()
    assert.deepEqual([p.current(), p.kind()], [card.taskSessionId, 'task'], 'its session opens')
    await p.setBoard(boardWith(closedCards([card])[0]))
    assert.deepEqual([texts(p, sessionId, LIST.tasks).toSorted(), p.row(card.id)], [before.filter((title) => title !== card.title), undefined])
  })
}
/** Three tasks of one Project that the owner accepts together, and one more that is not among them. */
const together = Object.freeze(['Draw', 'Build', 'Test'].map((title) => cardOf(title.toLowerCase(), title, { project: alpha, status: STATUS.submitted, sessions: [workOf(title, title + ' work')] })))
const beside = cardOf('beside', 'Beside', { project: alpha })
for (const [order, arrival] of ARRIVALS) {
  for (const [row, staying, line] of [['one more stays open', [beside], ''], ['none stays open', [], WORDS.en.noTasks]]) {
    caseTest('PANEL-LIST-ST-02', `${row}, ${order}`, `one board frame closes three tasks of a Project, ${row} (${order}) → all three leave the Project's panel, Everything's above it and the tree at once, ${staying.length} left; Default's own stays`, async (t) => {
      const frame = (cards) => boardFrame({ projects: [alpha], cards: [...cards, ...staying, ownTask] })
      const p = await sessionPage(t, { board: frame(together) })
      await p.openRow(alpha.id)
      const list = p.follow(alpha.projectSessionId, LIST.tasks)
      const listed = () => list.rows().map(({ text }) => text).toSorted()
      const inTree = () => [...together, ...staying].filter(({ id }) => p.row(id) !== undefined).map(({ title }) => title).toSorted()
      const all = [...together, ...staying].map(({ title }) => title).toSorted()
      assert.deepEqual([listed(), inTree()], [all, all], 'precondition')
      await p.setBoard(frame(closedCards(together)), arrival)
      const left = staying.map(({ title }) => title)
      assert.deepEqual([listed(), inTree(), texts(p, MAIN, LIST.tasks)], [left, left, [ownTask.title, ...left]])
      assert.equal(Object.values(await p.sections(alpha.projectSessionId)).map(({ text }) => text).join(''), line)
      for (const { taskSessionId } of together) assert.deepEqual(texts(p, taskSessionId, LIST.work), [], 'a closed task\'s session lists nothing')
    })
  }
}

// ------------------------------------------------------------------------------------------------ a whole branch (the owner, 2027-01-02)
for (const [row, sessionId, projects] of [
  ['Everything', MAIN, [null, north, deep, leaf, south]],
  ['a Project with two levels below it', north.projectSessionId, [north, deep, leaf]],
  ['a Project between two', deep.projectSessionId, [deep, leaf]],
  ['the lowest Project', leaf.projectSessionId, [leaf]],
  ['a Project beside them', south.projectSessionId, [south]],
]) {
  caseTest('PANEL-BRANCH-DT-01', row, `${row} → the open tasks of ${projects.length} Project(s): its own and all below at any depth, none above or beside, none of an archived one or of a Project under that, no closed task`, async (t) => {
    const p = await sessionPage(t, { board: BRANCH })
    assert.deepEqual(texts(p, sessionId, LIST.tasks), projects.map((project) => OPEN.get(project).title))
  })
}
/** [what the board's list of Projects is, the Projects in it, the Projects in the order that the panel has them] */
const ownDefault = Object.freeze({ ...projectOf('default', 'Default'), projectSessionId: null })
for (const [row, projects, groups] of [
  ['the tree\'s order', [north, deep, leaf, south], [null, north, deep, leaf, south]],
  ['another order, Default among them', [south, north, ownDefault, deep, leaf], [null, south, north, deep, leaf]],
]) {
  caseTest('PANEL-BRANCH-EP-01', row, `the rows that DSH gets, with the board's Projects in ${row}: Default's own first, then each Project's together as the board lists the Projects; in each the newest message first and a task without a time last, whatever the board's order of tasks and however new another Project's`, async (t) => {
    const three = (project) => ['old', 'none', 'new'].map((key) => taskOf(project, { key: ' ' + key }))
    const cards = groups.toReversed().flatMap(three)
    // The further down the list, the newer.
    const last = Object.fromEntries(groups.flatMap((project, at) => {
      const [old, , recent] = three(project)
      return [[old.taskSessionId, NOW - DAY + at * MINUTE], [recent.taskSessionId, NOW - 60 * MINUTE + at * MINUTE]]
    }))
    const p = await sessionPage(t, { board: boardFrame({ projects, cards }), last })
    assert.deepEqual(texts(p, MAIN, LIST.tasks), groups.flatMap((project) => ['new', 'old', 'none'].map((key) => 'Task of ' + (project?.name ?? 'Default') + ' ' + key)))
  })
}
/** [the conversation, whose task, the Project's name after the time, the path on the hover card] */
for (const lang of LANGS) {
  for (const [row, sessionId, project, name, path] of [
    ['Everything\'s own', MAIN, null, null, undefined],
    ['a Project\'s own', north.projectSessionId, north, null, undefined],
    ['one level below Everything', MAIN, north, 'North', ['North']],
    ['three levels below Everything', MAIN, leaf, 'Leaf', ['North / Deep / Leaf']],
    ['one level below a Project', north.projectSessionId, deep, 'Deep', ['Deep']],
    ['two levels below a Project', north.projectSessionId, leaf, 'Leaf', ['Deep / Leaf']],
  ]) {
    for (const [when, last, label] of [['a message yesterday', NOW - DAY, WORDS[lang].yesterday], ['no message', undefined, null]]) {
      caseTest('PANEL-BRANCH-DT-02', `${row}, ${when}, ${lang}`, `a task ${row}, ${when}: its row ends in ${[label, name].filter(Boolean).join(' · ') || 'nothing'}; ${path ? 'its hover card has the path from here, ' + path : 'no path on its hover card'}`, async (t) => {
        const card = OPEN.get(project)
        const p = await sessionPage(t, { board: BRANCH, lang, last: last === undefined ? {} : { [card.taskSessionId]: last } })
        const { text, time, details } = rowOf(p, sessionId, LIST.tasks, card.id)
        assert.deepEqual([text, time, details.description], [card.title, [label, name].filter(Boolean).join(' · ') || null, path])
        assert.equal(details.statusText, WORDS[lang].idle, 'the hover card keeps the state')
      })
    }
  }
}
for (const [row, sessionId, own] of [['Everything', MAIN, null], ['a Project', north.projectSessionId, north]]) {
  caseTest('PANEL-BRANCH-ST-01', row, `the list of ${row} follows the Projects below it with each frame: a task added, moved to another one, closed; a Project renamed, moved out of the branch, archived with what is under it, restored`, async (t) => {
    const mine = OPEN.get(own)
    const [first, second] = ['a', 'b'].map((key) => taskOf(deep, { key: ' ' + key }))
    const under = (card, project) => ({ ...card, project_id: project.id, project_path: project.project_path })
    const p = await sessionPage(t, { board: boardFrame({ projects: TREE, cards: [mine, first] }) })
    const list = p.follow(sessionId, LIST.tasks)
    const seen = () => list.rows().map(({ text, time }) => [text, time])
    const head = [mine.title, null]
    assert.deepEqual(seen(), [head, [first.title, 'Deep']])
    const step = async (what, projects, cards, rows) => {
      await p.setBoard(boardFrame({ projects, cards: [mine, ...cards] }))
      assert.deepEqual(seen(), [head, ...rows], what)
    }
    await step('added', TREE, [first, second], [[first.title, 'Deep'], [second.title, 'Deep']])
    await step('moved', TREE, [first, under(second, leaf)], [[first.title, 'Deep'], [second.title, 'Leaf']])
    await step('moved under an archived Project', TREE, [first, under(second, inner)], [[first.title, 'Deep']])
    await step('closed', TREE, [...closedCards([first]), under(second, leaf)], [[second.title, 'Leaf']])
    const withDeep = (change) => TREE.map((project) => (project === deep ? { ...deep, ...change } : project))
    const cards = [first, under(second, leaf)]
    await step('renamed', withDeep({ name: 'Deeper' }), cards, [[first.title, 'Deeper'], [second.title, 'Leaf']])
    assert.deepEqual(list.rows().at(-1).details.description, [own === null ? 'North / Deeper / Leaf' : 'Deeper / Leaf'], 'the path has the new name')
    await step('archived', withDeep({ archived: true }), cards, [])
    await step('restored', TREE, cards, [[first.title, 'Deep'], [second.title, 'Leaf']])
    await step('the Project moved under South', withDeep({ parent_project_id: south.id }), cards, own === null ? [[first.title, 'Deep'], [second.title, 'Leaf']] : [])
  })
  caseTest('PANEL-BRANCH-ST-02', row, `a session two levels or more below ${row} starts to run and has a message: its row in the list above says so without a frame of the board`, async (t) => {
    const card = OPEN.get(leaf)
    const p = await sessionPage(t, { board: BRANCH })
    const list = p.follow(sessionId, LIST.tasks)
    const seen = () => { const { status, time, details } = list.rows().find(({ id }) => id === card.id); return [status, time, details.statusText] }
    assert.deepEqual(seen(), ['inactive', 'Leaf', WORDS.en.idle])
    await p.setStatus(card.taskSessionId, { running: true })
    assert.deepEqual([seen()[0], seen()[1]], ['running', 'Leaf'])
    await p.setLast(card.taskSessionId, NOW - MINUTE)
    assert.deepEqual(seen()[1], '15:29 · Leaf')
  })
  caseTest('PANEL-BRANCH-UC-01', row, `a press on the row of a task from a Project below ${row} opens that task's session`, async (t) => {
    const card = OPEN.get(leaf)
    const p = await sessionPage(t, { board: BRANCH })
    const { action } = rowOf(p, sessionId, LIST.tasks, card.id)
    assert.equal(action.kind, 'goto')
    action.onClick()
    await p.settle()
    assert.deepEqual([p.state.opens, p.current(), p.kind()], [[MAIN, card.taskSessionId], card.taskSessionId, 'task'])
  })
}
/** One date formatter a kind of label (time, weekday, date, full date): making them a row at every change stopped the page (2027-01-03). */
caseTest('PANEL-BRANCH-BVA-01', 'many tasks', '200 open tasks, their last messages today, within the week, this year and last year, and 20 changes after that: the rows say so, and the page has made no more than 4 date formatters', async (t) => {
  const ages = [[MINUTE, '15:29'], [3 * DAY, 'Mon'], [60 * DAY, '11/1'], [400 * DAY, '11/26/2025']]
  const cards = Array.from({ length: 200 }, (_, at) => taskOf(null, { key: ' ' + at }))
  const last = Object.fromEntries(cards.map(({ taskSessionId }, at) => [taskSessionId, NOW - ages[at % ages.length][0]]))
  const made = t.mock.fn(Intl.DateTimeFormat)
  const p = await sessionPage(t, { board: boardFrame({ cards }), last, intl: { DateTimeFormat: made } })
  const list = p.follow(MAIN, LIST.tasks)
  for (let at = 0; at < 20; at += 1) await p.setStatus(cards[at].taskSessionId, { running: true })
  const said = new Map(list.rows().map(({ id, time }) => [id, time]))
  assert.deepEqual(cards.map(({ id }) => said.get(id)), cards.map((_, at) => ages[at % ages.length][1]))
  assert.ok(made.mock.callCount() <= ages.length, `${made.mock.callCount()} formatters`)
})
for (const zone of ['Asia/Kolkata', 'America/New_York']) caseTest('PANEL-BRANCH-ST-03', zone, 'the computer moves to ' + zone + ' while the page is open: the next change of the list says the times of the new zone', async (t) => {
  const before = process.env.TZ
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before })
  const at = NOW - MINUTE
  const card = taskOf(null)
  const p = await sessionPage(t, { board: boardFrame({ cards: [card] }), last: { [card.taskSessionId]: at } })
  const list = p.follow(MAIN, LIST.tasks)
  assert.equal(list.rows()[0].time, '15:29')
  process.env.TZ = zone
  const there = new Date(at)
  await p.setStatus(card.taskSessionId, { running: true })
  assert.equal(list.rows()[0].time, [there.getHours(), there.getMinutes()].map((part) => String(part).padStart(2, '0')).join(':'))
})
caseTest('PANEL-BRANCH-EP-02', 'style', 'in the list of task sessions DSH\'s trailing text of a row takes at most half of the row and ends in an ellipsis; the list of work sessions keeps DSH\'s own', async (t) => {
  const p = await sessionPage(t, { board: BRANCH })
  const rules = p.page.styles().join('\n').matchAll(/([^{}]+)\{([^{}]*)\}/g)
  const trailing = Array.from(rules, ([, selector, body]) => [selector.trim(), body]).filter(([selector]) => selector.includes('[data-activity-time]'))
  assert.deepEqual(trailing.map(([selector]) => selector), [`[data-session-panel-activities="${LIST.tasks}"] [data-activity-time]`])
  const declared = new Map(trailing[0][1].split(';').filter(Boolean).map((line) => line.split(':').map((part) => part.trim())))
  assert.deepEqual(['max-width', 'overflow', 'text-overflow'].map((name) => declared.get(name)), ['50%', 'hidden', 'ellipsis'])
})

// ------------------------------------------------------------------------------------------------ an empty list
for (const lang of LANGS) {
  const words = WORDS[lang]
  for (const [row, sessionId, board, title, line] of [
    ['Everything', MAIN, boardFrame({ projects: [alpha], cards: closedCards([ofAlpha]) }), words.tasks, words.noTasks],
    ['Everything, open tasks only under an archived Project', MAIN, HIDDEN, words.tasks, words.noTasks],
    ['a Project, open tasks only beside it and under an archived one', north.projectSessionId, HIDDEN, words.tasks, words.noTasks],
    ['a Project', empty.projectSessionId, BOARD, words.tasks, words.noTasks],
    ['a task session', bareTask.taskSessionId, BOARD, words.work, words.noWork],
  ]) {
    caseTest('PANEL-EMPTY-EP-01', `${row}, ${lang}`, `${row} without a row: one section, "${title}", which says "${line}"`, async (t) => {
      const p = await sessionPage(t, { board, lang })
      assert.deepEqual([texts(p, sessionId, LIST.tasks), texts(p, sessionId, LIST.work)], [[], []], 'precondition: no row')
      const said = Object.values(await p.sections(sessionId)).filter(({ text }) => text !== '')
      assert.deepEqual(said.map(({ label, text }) => [label, text]), [[title, line]])
    })
  }
}
caseTest('PANEL-EMPTY-ST-01', 'a task comes and closes', 'Everything without a task says so; a task added → its row and no line; the task closed → no row, and the line again', async (t) => {
  const p = await sessionPage(t)
  const list = p.follow(MAIN, LIST.tasks)
  const line = async () => Object.values(await p.sections(MAIN)).map(({ text }) => text).join('')
  assert.deepEqual([list.rows().length, await line()], [0, WORDS.en.noTasks])
  await p.setBoard(boardFrame({ cards: [ownTask] }))
  assert.deepEqual([list.rows().map((row) => row.text), await line()], [[ownTask.title], ''])
  await p.setBoard(boardFrame({ cards: [{ ...ownTask, status: STATUS.done }] }))
  assert.deepEqual([list.rows().length, await line()], [0, WORDS.en.noTasks])
})

// ------------------------------------------------------------------------------------------------ Environment
caseTest('PANEL-ENV-EP-01', 'replaced by nothing', 'DSH\'s Environment section has a stronger entry of the same id that draws nothing, in every kind of conversation', async (t) => {
  const p = await sessionPage(t, { board: BOARD, relays: RELAYS })
  for (const sessionId of [MAIN, alpha.projectSessionId, ofAlpha.taskSessionId, relayId(running)]) {
    const { [ENVIRONMENT.id]: own } = await p.sections(sessionId)
    assert.ok(own.priority < ENVIRONMENT.priority, 'the lower priority is drawn: ' + own.priority)
    assert.equal(own.text, '')
  }
})

// ------------------------------------------------------------------------------------------------ a task's row
/** How the task's session stands → DSH's status word; the order is the sidebar light's: running, failed, waiting. */
for (const [row, options, status] of [
  ['idle', {}, 'inactive'],
  ['running', { status: { running: true } }, 'running'],
  ['its reply failed', { failed: true }, 'failed'],
  ['waits for an approval', { status: { running: true, pendingInteraction: { kind: 'approval' } } }, 'attention'],
  ['waits for a plan review', { status: { pendingInteraction: { kind: 'plan-review' } } }, 'attention'],
  ['waits for an answer', { status: { pendingInteraction: { kind: 'question' } } }, 'attention'],
  ['a card of it waits', { asked: true }, 'attention'],
  ['only unread', { status: { completionUnread: true } }, 'inactive'],
  ['runs while a card of it waits', { status: { running: true }, asked: true }, 'running'],
  ['runs again after a failed reply', { status: { running: true }, failed: true }, 'running'],
  ['failed and a card waits', { failed: true, asked: true }, 'failed'],
]) {
  caseTest('PANEL-TASK-DT-01', row, `a task whose session ${row} → status ${status}`, async (t) => {
    const id = ownTask.taskSessionId
    const p = await sessionPage(t, { board: BOARD, statuses: options.status ? { [id]: options.status } : {}, failed: options.failed ? { [id]: true } : {} })
    await p.frame(TOPIC.asks, asksFrame(...(options.asked ? [askOf(ownTask)] : [])))
    assert.equal(rowOf(p, MAIN, LIST.tasks, ownTask.id).status, status)
  })
}
for (const lang of LANGS) {
  for (const [row, last, label] of [['a minute ago', NOW - MINUTE, '15:29'], ['yesterday', NOW - DAY, WORDS[lang].yesterday]]) {
    caseTest('PANEL-TASK-EP-01', `${row}, ${lang}`, `a task's row has its title and its last message's time as the sidebar writes it: ${label}`, async (t) => {
      const p = await sessionPage(t, { board: BOARD, lang, last: { [ownTask.taskSessionId]: last } })
      const { text, time } = rowOf(p, MAIN, LIST.tasks, ownTask.id)
      assert.deepEqual([text, time], [ownTask.title, label])
    })
  }
}
caseTest('PANEL-TASK-ST-01', 'live', 'a followed list changes with the task\'s session: it runs, a message comes, it is renamed; released, it hears nothing more', async (t) => {
  const p = await sessionPage(t, { board: boardFrame({ cards: [ownTask] }), last: { [ownTask.taskSessionId]: NOW - DAY } })
  const list = p.follow(MAIN, LIST.tasks)
  const seen = () => list.rows().map(({ text, status, time }) => [text, status, time])
  assert.deepEqual(seen(), [[ownTask.title, 'inactive', WORDS.en.yesterday]])
  await p.setStatus(ownTask.taskSessionId, { running: true })
  await p.setLast(ownTask.taskSessionId, NOW - MINUTE)
  await p.setBoard(boardFrame({ projects: [alpha, beta], cards: [{ ...ownTask, title: 'Renamed' }] }))
  assert.deepEqual(seen(), [['Renamed', 'running', '15:29']])
  list.stop()
  await p.setBoard(BOARD)
  assert.deepEqual(seen(), [['Renamed', 'running', '15:29']])
})

// ------------------------------------------------------------------------------------------------ a work session's row
for (const lang of LANGS) {
  for (const [state, status] of [['running', 'running'], ['waiting', 'attention'], ['idle', 'inactive'], ['unknown', 'inactive']]) {
    caseTest('PANEL-WORK-DT-01', `${state}, ${lang}`, `a work session the board calls ${state} → status ${status}, "${WORDS[lang][state]}" on its hover card`, async (t) => {
      const { rows } = await withWork(t, [workOf('w', 'Work', { state })], { lang })
      const [row] = rows()
      assert.deepEqual([row.text, row.status, row.details.statusText], ['Work', status, WORDS[lang][state]])
    })
  }
}
/** One task's two work sessions, both waiting. */
const [waitsA, waitsB] = ['a', 'b'].map((key) => workOf(key, 'Work ' + key, { state: 'waiting' }))
const holder = cardOf('one', 'One', { sessions: [waitsA, waitsB] })
const WAITS = Object.freeze({ task: WORDS.en.waiting, owner: WORDS.en.answer })
const hoverWords = (rows) => rows().map(({ details }) => details.statusText)
/** [the owner's cards, whom either session waits for] */
for (const [row, cards, first, next] of [
  ['no card', [], WAITS.task, WAITS.task],
  ['an approval of the first', [askOf(holder, { approval: waitsA })], WAITS.owner, WAITS.task],
  ['an approval of the first that main filed', [askOf(null, { approval: waitsA })], WAITS.owner, WAITS.task],
  ['an approval of the first\'s id on another epoch', [askOf(holder, { approval: { ...waitsA, endpointEpoch: 'epoch-before' } })], WAITS.task, WAITS.task],
  ['an approval of each', [askOf(holder, { approval: waitsA }), askOf(holder, { approval: waitsB })], WAITS.owner, WAITS.owner],
  ['a question of their task', [askOf(holder)], WAITS.owner, WAITS.owner],
  ['a card of their task with notices alone', [askOf(holder, { questions: [{ id: 'q-told', question: 'Done.', notice: true }] })], WAITS.task, WAITS.task],
  ['an answered question of their task', [askOf(holder, { state: ASK.state.answered })], WAITS.task, WAITS.task],
  ['a question of another task', [askOf(ownTask)], WAITS.task, WAITS.task],
  ['a question of main', [askOf(null)], WAITS.task, WAITS.task],
]) {
  caseTest('PANEL-WORK-DT-03', row, `two waiting work sessions of a task and ${row} → "${first}" and "${next}" on their hover cards; both rows ask for attention`, async (t) => {
    const { p, rows } = await withWork(t, holder.sessions)
    await p.frame(TOPIC.asks, asksFrame(...cards))
    assert.deepEqual(hoverWords(rows), [first, next])
    assert.deepEqual(rows().map(({ status }) => status), ['attention', 'attention'])
  })
}
for (const lang of LANGS) {
  caseTest('PANEL-WORK-EP-02', lang, 'with a question of their task open only the work session that waits says that it waits for the owner', async (t) => {
    const states = ['waiting', 'running', 'idle', 'unknown']
    const { p, rows } = await withWork(t, states.map((state) => workOf(state, state, { state })), { lang })
    await p.frame(TOPIC.asks, asksFrame(askOf(holder)))
    assert.deepEqual(hoverWords(rows), ['answer', 'running', 'idle', 'unknown'].map((key) => WORDS[lang][key]))
  })
}
caseTest('PANEL-WORK-ST-01', 'live', 'the hover card of a followed row changes with the cards: none, an approval of it, answered', async (t) => {
  const { p, card } = await withWork(t, [waitsA])
  const list = p.follow(card.taskSessionId, LIST.work)
  const seen = [hoverWords(list.rows)]
  for (const cards of [[askOf(card, { approval: waitsA })], []]) {
    await p.frame(TOPIC.asks, asksFrame(...cards))
    seen.push(hoverWords(list.rows))
  }
  assert.deepEqual(seen, [[WAITS.task], [WAITS.owner], [WAITS.task]])
})
const STEP = Object.freeze({ id: 'step-build', name: 'Build it' })
const procedure = { stages: [{ id: 'stage-1', steps: [{ id: 'step-first', name: 'First' }] }, { id: 'stage-2', steps: [STEP] }] }
const report = Object.freeze({ at: NOW - MINUTE, text: 'All tests pass' })
const [office, unnamed] = TARGETS
for (const [row, work, card, time, description] of [
  ['target, step and report', { stepId: STEP.id, lastReport: report }, { procedure }, '15:29', [office.name, STEP.name, report.text]],
  ['no procedure', { lastReport: report }, {}, '15:29', [office.name, report.text]],
  ['no report yet', { stepId: STEP.id }, { procedure }, null, [office.name, STEP.name]],
  ['a target without a name', { targetId: unnamed.targetId, lastReport: report }, {}, '15:29', [report.text]],
  ['nothing known', { targetId: 'target-removed' }, {}, null, []],
]) {
  caseTest('PANEL-WORK-DT-02', row, `${row}: the row's time is the last report's (none without one), and the hover card names ${description.length} thing(s)`, async (t) => {
    const { rows } = await withWork(t, [workOf('w', 'Work', work)], { card })
    const [{ time: shown, details }] = rows()
    // `undefined` would have DSH count from when it first saw the row.
    assert.deepEqual([shown, details.description], [time, description])
  })
}
for (const lang of LANGS) {
  caseTest('PANEL-WORK-EP-01', lang, 'a work session without a title has a word for one', async (t) => {
    const { rows } = await withWork(t, [workOf('w', '')], { lang })
    assert.equal(rows()[0].text, WORDS[lang].untitled)
  })
  caseTest('PANEL-SHOWN-UC-01', lang, `in a relayed session its own row says "${WORDS[lang].here}" and cannot be pressed; the other one can`, async (t) => {
    const p = await sessionPage(t, { board: BOARD, relays: RELAYS, lang })
    const [own, other] = p.follow(relayId(running), LIST.work).rows()
    assert.deepEqual([own.text, own.time, own.action], [running.title, WORDS[lang].here, undefined])
    assert.notEqual(other.time, WORDS[lang].here)
    assert.equal(other.action.kind, 'goto')
    const [fromTask] = p.follow(ofAlpha.taskSessionId, LIST.work).rows()
    assert.equal(fromTask.action.kind, 'goto', 'in its task\'s session it is a row like the others')
  })
}
caseTest('PANEL-SHOWN-EP-01', 'same id, another target', 'a session of another target with the same id is not the one shown', async (t) => {
  const twin = workOf('running', 'Twin', { targetId: unnamed.targetId })
  const card = cardOf('twins', 'Twins', { sessions: [running, { ...twin, bindingId: 'b_twin' }] })
  const p = await sessionPage(t, { board: boardFrame({ cards: [card] }), relays: { [relayId(running)]: relayOf(running, card) } })
  assert.deepEqual(p.follow(relayId(running), LIST.work).rows().map(({ text, time }) => [text, time]), [[running.title, WORDS.en.here], [twin.title, null]])
})

// ------------------------------------------------------------------------------------------------ a press
caseTest('PANEL-OPEN-UC-01', 'a task', 'a press on a task\'s row opens its session through the page\'s approval, as the sidebar does: it is shown, and it is the page\'s target', async (t) => {
  const p = await sessionPage(t, { board: BOARD })
  rowOf(p, MAIN, LIST.tasks, ownTask.id).action.onClick()
  await p.settle()
  assert.deepEqual([p.state.opens, p.current(), p.kind()], [[MAIN, ownTask.taskSessionId], ownTask.taskSessionId, 'task'])
  assert.equal(p.view().viewTarget().taskId, ownTask.id)
  assert.equal(p.row(ownTask.id).props['aria-current'], 'true', 'its sidebar row is the current one')
})
caseTest('PANEL-OPEN-UC-01', 'a task DSH does not list', 'a press whose session DSH does not know changes nothing on screen', async (t) => {
  const p = await sessionPage(t, { board: BOARD })
  await p.setListed((ids) => ids.filter((id) => id !== ownTask.taskSessionId))
  rowOf(p, MAIN, LIST.tasks, ownTask.id).action.onClick()
  await p.settle()
  assert.deepEqual([p.state.opens, p.current(), p.kind()], [[MAIN], MAIN, 'main'])
})
caseTest('PANEL-OPEN-UC-02', 'a work session', 'a press on a work session\'s row asks fishball-ui once to open that session, by its target, its epoch, its id and its title', async (t) => {
  const p = await sessionPage(t, { board: BOARD })
  rowOf(p, ofAlpha.taskSessionId, LIST.work, kept.bindingId).action.onClick()
  await p.settle()
  const { targetId, endpointEpoch, sessionId, title } = kept
  assert.deepEqual(p.state.opened, [{ targetId, endpointEpoch, sessionId, title }])
  assert.deepEqual(p.state.opens, [MAIN], 'the page itself opened nothing')
})

// ------------------------------------------------------------------------------------------------ DSH's panel comes and goes
caseTest('PANEL-SERVICE-ST-01', 'comes, goes, comes', 'without DSH\'s panel the page works and lists nothing; the panel comes → both lists, each once; it goes → the page holds none; it comes again → both lists; the page leaves → none', async (t) => {
  const p = await sessionPage(t, { board: BOARD, without: [SERVICE.panel] })
  assert.deepEqual([p.kind(), p.activities()], ['main', []])
  const names = () => p.activities().map(({ title }) => title())
  await p.serve(SERVICE.panel)
  assert.deepEqual(names(), [WORDS.en.tasks, WORDS.en.work])
  await p.serve(SERVICE.panel, null)
  assert.deepEqual([names(), p.entry('conversation.session.panel.section')], [[], undefined])
  await p.serve(SERVICE.panel)
  assert.deepEqual(names(), [WORDS.en.tasks, WORDS.en.work])
  await p.page.unmount()
  assert.deepEqual(names(), [])
})
