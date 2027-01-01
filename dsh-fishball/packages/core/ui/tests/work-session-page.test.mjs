/**
 * A relayed work session on Fishball's page (DESIGN §45.2, §45.3): DSH draws the session; fishball-page approves it, tells when it
 * is left, leads back to its task, shuts DSH's menus of the copy, and says over the composer where the session runs and what
 * waits there, and for whom a waiting session waits; what the owner sends goes to core and never to DSH. The page at the component level (support/session-page.mjs);
 * fishball-ui's half, which has core make the session, is work-session-open.test.mjs. Expected values are the requirements'.
 * Techniques: UC (open, crumb, send), DT (way out; why the session ended × where the page goes; state × line; whose card × word; where a card
 * stands × what is shown; key × send; refused act × words), EP
 * (languages, texts), ST (a card that comes and goes; the task's work submitted and accepted, several tasks closed at once; a send: in flight, accepted, refused,
 * unanswered), BVA (a blank draft).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/react-shim'
import {
  LANGS, MAIN, ROW, SLOT, STATUS, TOPIC, VIEW, askOf, asksFrame, below, boardFrame, cardOf, closedCards, projectOf, relayId, relayOf, sessionPage, textOf, workOf,
} from './support/session-page.mjs'
import { ASK } from './support/ask-card.mjs'
import { NAV_PAGE } from './support/nav-page.mjs'
import { SEAM_WORK_SESSION } from './support/seam.mjs'

const { action: ACTION, state: STATE } = SEAM_WORK_SESSION
const WORDS = Object.freeze({
  en: Object.freeze({ main: 'Everything', running: 'Running', waiting: 'Waits for its task', answer: 'Waits for your answer', card: 'Go to the card', idle: 'Idle', stop: 'Stop this turn', queued: 'Queued', lost: 'Not delivered', again: 'Send again', forget: 'Remove', textOnly: 'Remove the attachment, a working session takes only text', unsent: 'Not sent, send it once the device is connected', placeholder: 'Message this working session' }),
  zh: Object.freeze({ main: 'Everything', running: '运行中', waiting: '等任务会话处理', answer: '等你答复', card: '去看卡片', idle: '空闲', stop: '停止这一轮', queued: '排队中', lost: '没送到', again: '再发一次', forget: '移除', textOnly: '工作会话只能收文字，请先移除附件', unsent: '没有发出，等设备连上再发', placeholder: '给这个工作会话发消息' }),
})
const alpha = projectOf('alpha', 'Alpha')
const work = workOf('build', 'Fix the build', { state: STATE.running })
const other = workOf('logs', 'Read the logs')
const free = workOf('free', 'Unassigned')
const inAlpha = cardOf('alpha', 'Task of Alpha', { project: alpha, sessions: [work, other] })
const inDefault = cardOf('own', 'Task of Default', { sessions: [work] })
const second = cardOf('second', 'Second task', { project: alpha })
const ID = relayId(work)
const DRAFT = 'Use the other branch'
const REFUSED = 'not-managed'
/** Core's code of a device that is not connected, of a relayed session and of a refused request alike. */
const DISCONNECTED = 'disconnected'

/**
 * A page that shows the relayed session of `source`, which `card` holds (null: no task): `shown` what openWorkSession answered, `left`
 * how often its onLeave was called. `relay` changes what core's topic says of it.
 */
async function working(t, { card = inAlpha, source = work, relay = {}, cards = [card, second], ...options } = {}) {
  const id = relayId(source)
  const board = boardFrame({ projects: [alpha], cards: cards.filter(Boolean) })
  const p = await sessionPage(t, { board, relays: { [id]: relayOf(source, card, relay), [relayId(other)]: relayOf(other, inAlpha) }, ...options })
  const left = []
  const open = (one = source, taskId = card?.id ?? null) => p.view().openWorkSession({ sessionId: relayId(one), taskId, onLeave: () => left.push(relayId(one)) })
  const shown = await open()
  await p.settle()
  return Object.assign(p, { id, shown, left, open, says: (next) => p.frame(TOPIC.workSession, { [id]: relayOf(source, card, { ...relay, ...next }) }) })
}
/** The composer of the relayed session on a page that shows it, with its line and what that says. */
async function writing(t, options = {}) {
  const p = await working(t, options)
  const composer = await p.composer(p.id)
  const buttons = () => composer.dock().filter((n) => n.tag === 'button')
  return Object.assign(p, {
    composer, buttons,
    lines: () => composer.dock().filter((n) => n.tag === 'li').map((n) => textOf(n)),
    /** The first line: what it says after the target, and its buttons, in the words' order. */
    line() {
      const first = composer.dock().find((n) => n.tag === 'li')
      const labels = below(first).filter((n) => n.tag === 'button').map((n) => textOf(n))
      return [labels.reduce((text, label) => text.replace(label, ''), textOf(first)).replace(relayOf(work, null).target, ''), labels.toSorted()]
    },
    alerts: () => composer.dock().filter((n) => n.props.role === 'alert').map((n) => textOf(n)),
    button: (label) => buttons().find((n) => textOf(n) === label),
    async type(draft) { composer.change({ draft }); await p.settle() },
    async enter(props) { const event = composer.key('Enter', props); await p.settle(); return event },
    /** What the page has asked of this DSH, but for which session is main. */
    fetches: () => p.page.log.fetches.filter((route) => route !== NAV_PAGE.sessionRoute),
    sends: () => p.state.requests.filter(({ action }) => action === ACTION.send),
  })
}

// ------------------------------------------------------------------------------------------------ shown
caseTest('WORK-SHOW-UC-01', 'shown and kept', 'a relayed session core has made is shown by DSH as the page\'s one approved conversation and stays while the board and the session go on; it is not left meanwhile', async (t) => {
  const p = await working(t)
  assert.equal(p.shown, true)
  assert.deepEqual([p.state.opens, p.current(), p.kind()], [[MAIN, ID], ID, 'work'])
  assert.deepEqual([VIEW.main, VIEW.project].filter((mark) => p.page.html.hasAttribute(mark)), [])
  await p.says({ state: STATE.idle })
  await p.setBoard(boardFrame({ projects: [alpha], cards: [inAlpha, { ...second, status: STATUS.done }] }))
  assert.deepEqual([p.current(), p.kind(), p.left], [ID, 'work', []])
})
caseTest('WORK-SHOW-DT-01', 'DSH does not list it', 'a session that DSH does not list is not opened: the answer is no, and what was shown stays', async (t) => {
  const p = await sessionPage(t, { board: boardFrame({ cards: [inDefault] }) })
  const left = []
  assert.equal(await p.view().openWorkSession({ sessionId: ID, taskId: inDefault.id, onLeave: () => left.push(ID) }), false)
  assert.deepEqual([p.state.opens, p.kind(), left], [[MAIN], 'main', []])
})
caseTest('WORK-SHOW-DT-01', 'DSH refuses it', 'DSH does not open it → no, and the Project that was shown is the approved one again', async (t) => {
  const p = await sessionPage(t, { board: boardFrame({ projects: [alpha], cards: [inAlpha] }), relays: { [ID]: relayOf(work, inAlpha) } })
  await p.openRow(alpha.id)
  assert.equal(p.kind(), 'project', 'precondition')
  p.refuse(ID)
  const left = []
  assert.equal(await p.view().openWorkSession({ sessionId: ID, taskId: inAlpha.id, onLeave: () => left.push(ID) }), false)
  await p.settle()
  assert.deepEqual([p.current(), p.kind(), p.view().viewTarget().projectId, left], [alpha.projectSessionId, 'project', alpha.id, []])
})

// ------------------------------------------------------------------------------------------------ left
/** The owner's (or DSH's) way out → the session that shows then. */
for (const [row, go, then, kind] of [
  ['Everything in the sidebar', (p) => p.openRow(ROW.main), MAIN, 'main'],
  ['a Project in the sidebar', (p) => p.openRow(alpha.id), alpha.projectSessionId, 'project'],
  ['another task', (p) => p.openRow(second.id), second.taskSessionId, 'task'],
  ['another work session', async (p) => { await p.open(other, inAlpha.id); await p.settle() }, relayId(other), 'work'],
  ['DSH shows main by itself', (p) => p.drift(MAIN), MAIN, 'main'],
  ['DSH\'s own way to the parent session', (p) => p.drift(inAlpha.taskSessionId), inAlpha.taskSessionId, 'task'],
]) {
  caseTest('WORK-LEAVE-DT-01', row, `${row} → the page shows that, and the work session is told once that it is left`, async (t) => {
    const p = await working(t)
    await go(p)
    assert.deepEqual([p.current(), p.kind(), p.left], [then, kind, [ID]])
    if (kind !== 'main') await p.openRow(ROW.main)
    assert.equal(p.left.filter((id) => id === ID).length, 1, 'told again')
  })
}
caseTest('WORK-LEAVE-DT-01', 'the page leaves', 'DSH takes the page down → told once', async (t) => {
  const p = await working(t)
  await p.page.unmount()
  assert.deepEqual(p.left, [ID])
})
caseTest('WORK-LEAVE-ST-01', 'not left after all', 'going to a session that DSH then refuses leaves the work session on screen: it is not told', async (t) => {
  const p = await working(t)
  p.refuse(second.taskSessionId)
  await p.openRow(second.id)
  assert.deepEqual([p.current(), p.kind(), p.left], [ID, 'work', []])
})

// ------------------------------------------------------------------------------------------------ the session ends
/** The board after its task closed, and what core and DSH then still have. */
const closedBoard = (card, { projects = [alpha], status = STATUS.done } = {}) => boardFrame({ projects, cards: [{ ...card, status }, second] })
const board = (next) => (p) => p.frame(TOPIC.board, next)
const gone = (...ids) => (p) => p.setListed((listed) => listed.filter((id) => !ids.includes(id)))
/** On closing the board's frame says so and DSH lists neither the copy nor the task's session any more; either may reach a page first. */
for (const [row, card, steps, then, kind] of [
  ['closed, the board first', inAlpha, [board(closedBoard(inAlpha)), gone(ID, inAlpha.taskSessionId)], alpha.projectSessionId, 'project'],
  ['closed, DSH first', inAlpha, [gone(ID, inAlpha.taskSessionId), board(closedBoard(inAlpha))], alpha.projectSessionId, 'project'],
  ['dropped', inAlpha, [board(closedBoard(inAlpha, { status: STATUS.dropped })), gone(ID, inAlpha.taskSessionId)], alpha.projectSessionId, 'project'],
  ['closed in Default', inDefault, [board(closedBoard(inDefault)), gone(ID, inDefault.taskSessionId)], MAIN, 'main'],
  ['closed with its Project archived', inAlpha, [board(closedBoard(inAlpha, { projects: [{ ...alpha, archived: true }] })), gone(ID, inAlpha.taskSessionId)], MAIN, 'main'],
  ['DSH started again', inAlpha, [gone(ID)], inAlpha.taskSessionId, 'task'],
  ['DSH started again, no task', null, [gone(relayId(free))], MAIN, 'main'],
]) {
  caseTest('WORK-END-DT-01', row, `the session ends (${row}) → the page goes to ${kind === 'project' ? 'its task\'s Project' : kind === 'task' ? 'its task\'s session' : 'main'}, and it is told once that it is left`, async (t) => {
    const p = await working(t, card === null ? { card, source: free } : { card })
    assert.equal(p.kind(), 'work', 'precondition')
    for (const step of steps) await step(p)
    assert.deepEqual([p.current(), p.kind(), p.left], [then, kind, [p.id]])
  })
}

caseTest('WORK-END-ST-01', 'submitted, then accepted', 'the task\'s work is submitted and waits for the owner: its relayed session stays on the page, is not left and can still be written to; accepted, the page goes to the Project, once', async (t) => {
  const p = await writing(t)
  await p.setBoard(boardFrame({ projects: [alpha], cards: [{ ...inAlpha, status: STATUS.submitted }, second] }))
  assert.deepEqual([p.current(), p.kind(), p.left], [ID, 'work', []])
  await p.type(DRAFT)
  await p.enter()
  assert.deepEqual([p.sends().map(({ relayId: to, text }) => [to, text]), p.left], [[[ID, DRAFT]], []])
  await p.setBoard(boardFrame({ projects: [alpha], cards: [...closedCards([inAlpha]), second] }))
  assert.deepEqual([p.state.opens, p.current(), p.kind(), p.left], [[MAIN, ID, alpha.projectSessionId], alpha.projectSessionId, 'project', [ID]])
})
/** The other two of the three that are closed together: in the same Project, or one of them elsewhere. */
for (const [row, others] of [
  ['all of one Project', [second, cardOf('third', 'Third task', { project: alpha })]],
  ['of a Project and Default', [second, cardOf('elsewhere', 'Task of Default')]],
]) {
  const closing = [inAlpha, ...others]
  const frame = boardFrame({ projects: [alpha], cards: closedCards(closing) })
  const over = gone(ID, ...closing.map(({ taskSessionId }) => taskSessionId))
  for (const [order, steps] of [['the board first', [board(frame), over]], ['DSH first', [over, board(frame)]]]) {
    caseTest('WORK-END-ST-02', `${row}, ${order}`, `one board frame closes three tasks, ${row}, one of them the shown session's (${order}) → the page goes to that task's Project, once, and is told once that the session is left`, async (t) => {
      const p = await working(t, { cards: closing })
      for (const step of steps) await step(p)
      assert.deepEqual([p.state.opens, p.current(), p.kind(), p.left], [[MAIN, ID, alpha.projectSessionId], alpha.projectSessionId, 'project', [ID]])
    })
  }
}

// ------------------------------------------------------------------------------------------------ the crumb
for (const lang of LANGS) {
  caseTest('WORK-CRUMB-EP-01', lang, 'the header names the task by its own title, also after it is renamed; without a task it says Everything', async (t) => {
    const p = await working(t, { lang })
    const crumb = await p.draw('crumb', SLOT.crumb, { lineageSessionId: ID })
    const words = () => crumb().filter((n) => n.tag === 'button').map((n) => textOf(n))
    assert.deepEqual(words(), [inAlpha.title])
    await p.setBoard(boardFrame({ projects: [alpha], cards: [{ ...inAlpha, title: 'Renamed' }, second] }))
    assert.deepEqual(words(), ['Renamed'])
    await p.frame(TOPIC.workSession, { [ID]: relayOf(work, null) })
    assert.deepEqual(words(), [WORDS[lang].main])
  })
}
for (const [row, options, then, kind] of [
  ['a task\'s', {}, inAlpha.taskSessionId, 'task'],
  ['no task\'s', { card: null, source: free }, MAIN, 'main'],
]) {
  caseTest('WORK-CRUMB-UC-01', row, `a press on the crumb of ${row} session goes back to ${kind === 'task' ? 'the task\'s session' : 'main'}`, async (t) => {
    const p = await working(t, options)
    const crumb = await p.draw('crumb', SLOT.crumb, { lineageSessionId: p.id })
    await p.press(crumb().find((n) => n.tag === 'button'))
    assert.deepEqual([p.current(), p.kind(), p.left], [then, kind, [p.id]])
  })
}
caseTest('WORK-CRUMB-EP-02', 'another session', 'the header of a session that is not relayed gets no such crumb', async (t) => {
  const p = await working(t)
  assert.deepEqual((await p.draw('crumb', SLOT.crumb, { lineageSessionId: inAlpha.taskSessionId }))(), [])
})

// ------------------------------------------------------------------------------------------------ what would act on the copy
const MENU = Object.freeze({ open: 'contextmenu', key: 'keydown', named: 'ContextMenu', f10: Object.freeze({ key: 'F10', shiftKey: true }) })
/** Where the pointer or the focus is, as `closest` sees it: on a crumb of the conversation's header, or not. */
const at = (onCrumb) => ({ target: { closest: (selector) => (onCrumb && selector.includes('nav[aria-label]') ? {} : null) } })
for (const [row, view, props, type, shut] of [
  ['a right-click on a crumb', 'work', at(true), MENU.open, true],
  ['the menu key on a crumb', 'work', { ...at(true), key: MENU.named }, MENU.key, true],
  ['Shift+F10 on a crumb', 'work', { ...at(true), ...MENU.f10 }, MENU.key, true],
  ['Enter on a crumb', 'work', { ...at(true), key: 'Enter' }, MENU.key, false],
  ['a right-click elsewhere', 'work', at(false), MENU.open, false],
  ['a right-click in a task\'s session', 'task', at(true), MENU.open, false],
]) {
  caseTest('WORK-MENU-DT-01', row, `${row} ${shut ? 'opens no menu: DSH never hears it' : 'is left to DSH'}`, async (t) => {
    const p = await working(t)
    if (view === 'task') await p.openRow(second.id)
    assert.equal(p.kind(), view, 'precondition')
    const event = p.fireDocument(type, props)
    assert.deepEqual([event.defaultPrevented, event.stopped], [shut, shut])
  })
}
/** DSH's own hooks of what acts on this DSH: the composer's tool row (plus, access mode, plan), model and `/` menu, and the header's menu of the session. */
const HIDDEN = Object.freeze(['[data-composer-card]>:last-child>:first-child', '[data-slot="conversation.input.right"]', '[data-slot="conversation.input.model"]', '[data-trigger-menu]', 'header [data-context-menu-trigger]'])
caseTest('WORK-HIDE-EP-01', 'the composer\'s tools and the session\'s menu', 'each has a rule that hides it while a relayed session shows, and only then', async (t) => {
  const p = await working(t)
  const rules = p.page.styles().flatMap((text) => text.split('}')).filter((rule) => /\{\s*display\s*:\s*none/.test(rule)).map((rule) => rule.slice(0, rule.indexOf('{')))
  for (const hook of HIDDEN) {
    const found = rules.filter((selector) => selector.includes(hook))
    assert.ok(found.length > 0, hook + ' is not hidden')
    for (const selector of found) assert.ok(selector.includes(`[${VIEW.work}]`), hook + ' is hidden on every page: ' + selector)
  }
})
caseTest('WORK-HIDE-ST-01', 'the header\'s way back', 'the header\'s navigation, hidden in every other conversation, shows in a relayed session and is hidden again after it', async (t) => {
  const p = await sessionPage(t, { board: boardFrame({ projects: [alpha], cards: [inAlpha] }), relays: { [ID]: relayOf(work, inAlpha) } })
  const nav = p.dom.createElement('nav')
  p.dom.body.append(nav)
  /** The page's stand-in <html> tells no observer of its marks: DSH writing the label again does. */
  const hidden = async () => { nav.setAttribute('aria-label', 'session.hierarchy'); await p.settle(); return nav.hasAttribute('data-fishball-hidden') }
  assert.equal(await hidden(), true, 'main')
  await p.view().openWorkSession({ sessionId: ID, taskId: inAlpha.id, onLeave() {} })
  assert.equal(await hidden(), false, 'a relayed session')
  await p.openRow(ROW.main)
  assert.equal(await hidden(), true, 'main again')
})

// ------------------------------------------------------------------------------------------------ the line over the composer
for (const lang of LANGS) {
  const words = WORDS[lang]
  for (const [row, relay, says, stops] of [
    ['running', { state: STATE.running }, words.running, true],
    ['waiting', { state: STATE.waiting }, words.waiting, true],
    ['idle', { state: STATE.idle }, words.idle, false],
    ['cannot be read', { state: STATE.running, code: DISCONNECTED }, 'refused: ' + DISCONNECTED, false],
  ]) {
    caseTest('WORK-LINE-DT-01', `${row}, ${lang}`, `${row} → the line names the target, says "${says}" and ${stops ? 'can stop the turn' : 'has no Stop'}`, async (t) => {
      const p = await writing(t, { relay, lang })
      assert.deepEqual(p.lines(), ['Office DSH' + says + (stops ? words.stop : '')])
      assert.equal(p.buttons().length, stops ? 1 : 0)
    })
  }
  caseTest('WORK-LINE-EP-02', lang, `a text that has not arrived says "${words.queued}" and can only wait; one that was lost says "${words.lost}" and can be sent again or removed`, async (t) => {
    const pending = [{ submissionId: 's-1', text: 'first', lost: false }, { submissionId: 's-2', text: 'second', lost: true }]
    const p = await writing(t, { relay: { state: STATE.idle, pending }, lang })
    assert.deepEqual(p.lines().slice(1), ['first' + words.queued, 'second' + words.lost + words.again + words.forget])
    await p.says({ pending: [] })
    assert.equal(p.lines().length, 1, 'arrived: ' + JSON.stringify(p.lines()))
  })
  caseTest('WORK-LINE-EP-03', lang, 'the empty composer of a relayed session asks for a message to it, any other keeps DSH\'s own words', async (t) => {
    const p = await working(t, { lang })
    const { options } = p.entry(SLOT.placeholder)
    assert.equal(options.select({ sessionId: MAIN }), null)
    assert.notEqual(options.select({ sessionId: ID }), null)
    assert.equal((await p.draw('placeholder', SLOT.placeholder, { sessionId: ID }), p.page.shim.treeOf('placeholder').join('')), WORDS[lang].placeholder)
  })
}
caseTest('WORK-LINE-EP-01', 'an agent on this computer', 'a session of an agent on this computer names the agent beside where it runs', async (t) => {
  const p = await writing(t, { relay: { state: STATE.idle, target: 'This computer', agent: 'Agent A' } })
  assert.deepEqual(p.lines(), ['This computer · Agent A' + WORDS.en.idle])
})
caseTest('WORK-LINE-EP-04', 'elsewhere', 'over the composer of main, and of a relayed session that is not the one shown, nothing stands', async (t) => {
  const p = await working(t)
  for (const sessionId of [MAIN, relayId(other)]) assert.deepEqual(below({ children: (await p.composer(sessionId)).dock() }).filter((n) => n.tag === 'li'), [], sessionId)
})
// ------------------------------------------------------------------------------------------------ for whom it waits
const QUESTION = Object.freeze({ id: 'q-which', question: 'Which branch?' })
const NOTICE = Object.freeze({ id: 'q-told', question: 'The build is done.', notice: true })
const NO_TASK = Object.freeze({ card: null, source: free })
/** [the owner's cards (null: core has sent none yet), whether one of them is for the shown session, the shown session when it is not Alpha's] */
for (const [row, cards, forIt, shown = {}] of [
  ['an approval of this very session', [askOf(inAlpha, { approval: work })], true],
  ['an approval of it that main filed', [askOf(null, { approval: work })], true],
  ['a question of its task', [askOf(inAlpha)], true],
  ['a card of its task with a notice and a question', [askOf(inAlpha, { questions: [NOTICE, QUESTION] })], true],
  ['another task\'s card and then its own', [askOf(second), askOf(inAlpha)], true],
  ['held by no task, an approval of it', [askOf(null, { approval: free })], true, NO_TASK],
  ['no card', [], false],
  ['no frame of cards yet', null, false],
  ['an approval of another session of its task', [askOf(inAlpha, { approval: other })], false],
  ['an approval of its id on another epoch', [askOf(inAlpha, { approval: { ...work, endpointEpoch: 'epoch-before' } })], false],
  ['a question of another task', [askOf(second)], false],
  ['a question of main', [askOf(null)], false],
  ['a card of its task with notices alone', [askOf(inAlpha, { questions: [NOTICE, { ...NOTICE, id: 'q-told-too' }] })], false],
  ['a card of its task with no question left', [askOf(inAlpha, { questions: [] })], false],
  ['an answered question of its task', [askOf(inAlpha, { state: ASK.state.answered })], false],
  ['a closed approval of this very session', [askOf(inAlpha, { approval: work, state: ASK.state.closed })], false],
  ['held by no task, a question of main', [askOf(null)], false, NO_TASK],
  ['held by no task, a question of a task', [askOf(inAlpha)], false, NO_TASK],
]) {
  caseTest('WORK-WAITS-DT-01', row, `a waiting session and ${row} → ${forIt ? 'it waits for the owner, and the card is a press away' : 'it waits for its task, and no card is named'}`, async (t) => {
    const p = await writing(t, { ...shown, relay: { state: STATE.waiting } })
    if (cards !== null) await p.frame(TOPIC.asks, asksFrame(...cards))
    const { answer, waiting, card, stop } = WORDS.en
    assert.deepEqual(p.line(), forIt ? [answer, [card, stop]] : [waiting, [stop]])
  })
}
for (const lang of LANGS) {
  const words = WORDS[lang]
  caseTest('WORK-WAITS-EP-01', lang, `a card for a waiting session: the line says "${words.answer}" and has "${words.card}" beside Stop`, async (t) => {
    const p = await writing(t, { lang, relay: { state: STATE.waiting } })
    await p.frame(TOPIC.asks, asksFrame(askOf(inAlpha, { approval: work })))
    assert.deepEqual(p.line(), [words.answer, [words.card, words.stop].toSorted()])
  })
}
for (const [row, relay, says, buttons] of [
  ['running', { state: STATE.running }, WORDS.en.running, [WORDS.en.stop]],
  ['idle', { state: STATE.idle }, WORDS.en.idle, []],
  ['waiting on a device that cannot be read', { state: STATE.waiting, code: DISCONNECTED }, 'refused: ' + DISCONNECTED, []],
]) {
  caseTest('WORK-WAITS-DT-02', row, `${row}, with an approval of it and a question of its task open → the line says "${says}" all the same, and names no card`, async (t) => {
    const p = await writing(t, { relay })
    await p.frame(TOPIC.asks, asksFrame(askOf(inAlpha, { approval: work }), askOf(inAlpha)))
    assert.deepEqual(p.line(), [says, buttons])
  })
}
caseTest('WORK-WAITS-ST-01', 'live', 'the word follows the cards and the state: none, one for it, answered, another session\'s, its task\'s, the device lost and back, running, waiting again', async (t) => {
  const p = await writing(t, { relay: { state: STATE.waiting } })
  const { answer, waiting, running, card, stop } = WORDS.en
  const [forOwner, forTask] = [[answer, [card, stop]], [waiting, [stop]]]
  const asks = (...cards) => p.frame(TOPIC.asks, asksFrame(...cards))
  for (const [step, go, line] of [
    ['no card', () => asks(), forTask],
    ['an approval of it', () => asks(askOf(inAlpha, { approval: work })), forOwner],
    ['answered', () => asks(), forTask],
    ['another session\'s', () => asks(askOf(inAlpha, { approval: other })), forTask],
    ['its task asks too', () => asks(askOf(inAlpha, { approval: other }), askOf(inAlpha)), forOwner],
    ['the device is lost', () => p.says({ code: DISCONNECTED }), ['refused: ' + DISCONNECTED, []]],
    ['and is back', () => p.says({ code: null }), forOwner],
    ['it runs', () => p.says({ state: STATE.running }), [running, [stop]]],
    ['it waits again', () => p.says({ state: STATE.waiting }), forOwner],
  ]) {
    await go()
    assert.deepEqual(p.line(), line, step)
  }
})
const beta = projectOf('beta', 'Beta', { parent: alpha })
const old = projectOf('old', 'Old', { archived: true })
const bare = Object.freeze({ ...projectOf('bare', 'Bare'), projectSessionId: null, projectSessionStatus: null })
/** Its session's id is known before DSH has the session. */
const starting = Object.freeze({ ...projectOf('starting', 'Starting'), projectSessionStatus: 'starting' })
/** Where the card stands → the conversation that shows. */
for (const [row, holder, ask, project] of [
  ['its task\'s Project', inAlpha, askOf(inAlpha), alpha],
  ['a child Project', inAlpha, askOf(inAlpha, { approval: work, projectId: beta.id }), beta],
  ['Default', inDefault, askOf(inDefault), null],
  ['no Project (main filed it)', inAlpha, askOf(null, { approval: work }), null],
  ['an archived Project', inAlpha, askOf(inAlpha, { approval: work, projectId: old.id }), null],
  ['a Project without a session', inAlpha, askOf(inAlpha, { approval: work, projectId: bare.id }), null],
  ['a Project whose session is not open yet', inAlpha, askOf(inAlpha, { approval: work, projectId: starting.id }), null],
  ['a Project the page does not know', inAlpha, askOf(inAlpha, { approval: work, projectId: 'p_gone' }), null],
]) {
  caseTest('WORK-CARD-DT-01', row, `the card stands in ${row} → a press on "${WORDS.en.card}" shows ${project ? 'that Project\'s conversation' : 'Everything'}; nothing is posted or answered, and the work session is told once that it is left`, async (t) => {
    const p = await writing(t, { card: holder, relay: { state: STATE.waiting }, board: boardFrame({ projects: [alpha, beta, old, bare, starting], cards: [holder, second] }) })
    await p.setListed((ids) => ids.filter((id) => id !== starting.projectSessionId))
    await p.frame(TOPIC.asks, asksFrame(ask))
    const before = p.fetches()
    await p.press(p.button(WORDS.en.card))
    assert.deepEqual([p.current(), p.kind(), p.left], project ? [project.projectSessionId, 'project', [ID]] : [MAIN, 'main', [ID]])
    assert.deepEqual([p.state.requests, p.fetches()], [[], before])
  })
}
caseTest('WORK-STOP-UC-01', 'stopped, refused', 'Stop asks core once to end that session\'s turn; a refusal is said over the composer', async (t) => {
  const p = await writing(t, { answer: (_body, nth) => (nth === 1 ? { ok: true } : { ok: false, code: REFUSED }) })
  await p.press(p.button(WORDS.en.stop))
  assert.deepEqual([p.state.requests, p.alerts()], [[{ relayId: ID, action: ACTION.stop }], []])
  await p.press(p.button(WORDS.en.stop))
  assert.deepEqual(p.alerts(), ['refused: ' + REFUSED])
})
const LOST = Object.freeze({ submissionId: 's-lost', text: 'not there yet', lost: true })
caseTest('WORK-LOST-UC-01', 'removed', 'Remove has core drop that text', async (t) => {
  const p = await writing(t, { relay: { pending: [LOST] } })
  await p.press(p.button(WORDS.en.forget))
  assert.deepEqual(p.state.requests, [{ relayId: ID, action: ACTION.forget, submissionId: LOST.submissionId }])
})
for (const [row, accepted] of [['accepted', true], ['refused', false]]) {
  caseTest('WORK-LOST-DT-01', 'sent again, ' + row, `Send again sends the same words as a new text; ${accepted ? 'taken, the lost one is dropped' : 'refused, the lost one stays and the reason is said'}`, async (t) => {
    const p = await writing(t, { relay: { pending: [LOST] }, answer: ({ action }) => (action === ACTION.send && !accepted ? { ok: false, code: REFUSED } : { ok: true }) })
    await p.press(p.button(WORDS.en.again))
    const [sent, ...rest] = p.state.requests
    assert.deepEqual([sent.action, sent.relayId, sent.text], [ACTION.send, ID, LOST.text])
    assert.notEqual(sent.submissionId, LOST.submissionId)
    assert.deepEqual(rest, accepted ? [{ relayId: ID, action: ACTION.forget, submissionId: LOST.submissionId }] : [])
    assert.deepEqual(p.alerts(), accepted ? [] : ['refused: ' + REFUSED])
  })
}

// ------------------------------------------------------------------------------------------------ the owner writes to it
const press = Object.freeze({ enter: (p) => p.enter(), control: (p) => p.enter({ ctrlKey: true }), meta: (p) => p.enter({ metaKey: true }), button: async (p) => { p.composer.click(); await p.settle() } })
for (const [row, send] of [['Enter', press.enter], ['Ctrl+Enter', press.control], ['Cmd+Enter', press.meta], ['the Send button', press.button]]) {
  caseTest('WORK-SEND-UC-01', row, `${row} posts the text once, as typed, and empties the composer; DSH itself sends nothing`, async (t) => {
    const p = await writing(t)
    const text = '  first line\n\nsecond line  '
    await p.type(text)
    await send(p)
    const [sent, ...more] = p.state.requests
    assert.deepEqual([sent.action, sent.relayId, sent.text, more], [ACTION.send, ID, text, []])
    assert.ok(typeof sent.submissionId === 'string' && sent.submissionId !== '')
    assert.deepEqual([p.composer.state().draft, p.alerts(), p.composer.sent], ['', [], []])
  })
}
for (const [row, prepare, props, taken] of [
  ['a new line (Shift+Enter)', () => {}, { shiftKey: true }, false],
  ['an input method picks a word', () => {}, { isComposing: true }, false],
  ['a held Enter', () => {}, { repeat: true }, true],
  ['a locked editor', (p) => p.composer.lock(true), {}, true],
  ['the composer sends already', (p) => p.composer.change({ phase: 'sending' }), {}, true],
]) {
  caseTest('WORK-SEND-DT-01', row, `${row}: nothing is posted, the draft stays, and the key is ${taken ? 'kept from DSH' : 'the editor\'s own'}`, async (t) => {
    const p = await writing(t)
    await p.type(DRAFT)
    prepare(p)
    await p.settle()
    const event = await p.enter(props)
    assert.deepEqual([p.state.requests, p.composer.state().draft, event.defaultPrevented], [[], DRAFT, taken])
  })
}
for (const [row, draft] of [['empty', ''], ['only spaces', ' \n ']]) {
  caseTest('WORK-SEND-BVA-01', row, `a draft that is ${row} is not posted, and DSH gets no send of it`, async (t) => {
    const p = await writing(t)
    await p.type(draft)
    await p.enter()
    assert.deepEqual([p.state.requests, p.composer.sent, p.composer.state().draft], [[], [], draft])
  })
}
for (const lang of LANGS) {
  caseTest('WORK-SEND-EP-01', lang, 'a draft with an attachment is not posted: the page says that only text can be sent, and draft and attachment stay; without it the text goes', async (t) => {
    const p = await writing(t, { lang })
    p.composer.change({ draft: DRAFT, attachmentIds: ['image-1'] })
    await p.settle()
    await p.enter()
    assert.deepEqual([p.state.requests, p.alerts(), p.composer.sent], [[], [WORDS[lang].textOnly], []])
    assert.deepEqual([p.composer.state().draft, p.composer.state().attachmentIds], [DRAFT, ['image-1']])
    p.composer.change({ attachmentIds: [] })
    await p.settle()
    await p.enter()
    assert.deepEqual([p.sends().map(({ text }) => text), p.alerts()], [[DRAFT], []])
  })
}
caseTest('WORK-SEND-ST-01', 'refused, then taken', 'refused → the draft stays and the reason is said; the owner types on → the reason goes; sent again and taken → posted as a new text, and the composer is empty', async (t) => {
  const p = await writing(t, { answer: (_body, nth) => (nth === 1 ? { ok: false, code: REFUSED } : { ok: true }) })
  await p.type(DRAFT)
  await p.enter()
  assert.deepEqual([p.composer.state().draft, p.alerts(), p.composer.sent], [DRAFT, ['refused: ' + REFUSED], []])
  await p.type(DRAFT + '!')
  assert.deepEqual(p.alerts(), [])
  await p.enter()
  assert.deepEqual([p.sends().map(({ text }) => text), p.composer.state().draft], [[DRAFT, DRAFT + '!'], ''])
  const [first, next] = p.sends()
  assert.notEqual(first.submissionId, next.submissionId)
})
for (const lang of LANGS) {
  caseTest('WORK-SEND-EP-04', lang, `a send refused because the device is not connected: the state's line says that already, so the red line says "${WORDS[lang].unsent}"; the draft stays, and once the device is back it goes`, async (t) => {
    let connected = false
    const p = await writing(t, { lang, relay: { state: STATE.idle, code: DISCONNECTED }, answer: () => (connected ? { ok: true } : { ok: false, code: DISCONNECTED }) })
    await p.type(DRAFT)
    await p.enter()
    assert.deepEqual([p.line(), p.alerts()], [['refused: ' + DISCONNECTED, []], [WORDS[lang].unsent]])
    assert.deepEqual([p.composer.state().draft, p.composer.sent], [DRAFT, []])
    connected = true
    await p.says({ code: null })
    await p.enter()
    assert.deepEqual([p.sends().at(-1).text, p.composer.state().draft, p.alerts()], [DRAFT, '', []])
  })
}
for (const [row, label, says] of [
  ['Stop', WORDS.en.stop, 'refused: ' + DISCONNECTED],
  ['Remove', WORDS.en.forget, 'refused: ' + DISCONNECTED],
  ['Send again', WORDS.en.again, WORDS.en.unsent],
]) {
  caseTest('WORK-SEND-DT-02', row, `${row} refused because the device is not connected → "${says}", and the lost text stays`, async (t) => {
    const p = await writing(t, { relay: { state: STATE.running, pending: [LOST] }, answer: () => ({ ok: false, code: DISCONNECTED }) })
    await p.press(p.button(label))
    assert.deepEqual([p.alerts(), p.lines().filter((line) => line.startsWith(LOST.text)).length], [[says], 1])
  })
}
caseTest('WORK-SEND-ST-02', 'unanswered', 'no answer came (nobody knows whether the text arrived) → the draft stays; the same words sent again carry the same id, so that core gives them once; other words get their own', async (t) => {
  const p = await writing(t, { answer: () => ({ ok: false }) })
  await p.type(DRAFT)
  await p.enter()
  assert.equal(p.composer.state().draft, DRAFT)
  assert.equal(p.alerts().length, 1)
  await p.enter()
  await p.type(DRAFT + '!')
  await p.enter()
  const [first, again, changed] = p.sends().map(({ submissionId }) => submissionId)
  assert.equal(again, first)
  assert.notEqual(changed, first)
})
caseTest('WORK-SEND-ST-03', 'in flight', 'while a send is on its way another Enter posts nothing; words typed meanwhile stay when it is taken', async (t) => {
  const answer = deferred()
  const p = await writing(t, { answer: () => answer.promise })
  await p.type(DRAFT)
  await p.enter()
  await p.enter()
  assert.deepEqual([p.sends().length, p.composer.state().draft], [1, DRAFT], 'not cleared before it is taken')
  await p.type(DRAFT + ' and more')
  answer.resolve({ ok: true })
  await p.settle()
  assert.deepEqual([p.composer.state().draft, p.composer.sent], [DRAFT + ' and more', []])
})
caseTest('WORK-SEND-EP-03', 'core says nothing of the session', 'the session shows but core\'s topic does not hold it (its first frame is on its way, or it has just ended) → DSH gets no send all the same: the text goes to core', async (t) => {
  const p = await writing(t)
  await p.frame(TOPIC.workSession, {})
  assert.deepEqual(p.lines(), [], 'nothing is claimed of it')
  await p.type(DRAFT)
  await p.enter()
  assert.deepEqual([p.sends().map(({ text }) => text), p.composer.sent], [[DRAFT], []])
})
caseTest('WORK-SEND-EP-02', 'another session\'s composer', 'in main\'s composer the page takes nothing: DSH sends, and core gets no text', async (t) => {
  const p = await working(t)
  await p.openRow(ROW.main)
  const composer = await p.composer(MAIN)
  composer.change({ draft: DRAFT })
  await p.settle()
  composer.key()
  await p.settle()
  assert.deepEqual([composer.sent, p.state.requests], [[DRAFT], []])
})
