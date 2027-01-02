/**
 * B-R4 (review of f08cff6b0, 2026-12-23), the first message in a closed task's view: a reopen the board refuses because the
 * task's session has not ended what it was doing before the close (reason task-reopen-still-running) says so in one sentence, in
 * English and Chinese, and to send it again later (its words: 2027-01-02); any other failure keeps its own text. The draft is
 * kept either way. Written from that rule
 * over the page's component harness (./support/nav-page.mjs), with DSH's composer as a stand-in card that sends by Enter.
 * Techniques: decision table (language x answer).
 *
 * Final review of 1.4.0, Medium 4: the board can open the task while the page still waits for the answer. When that answer is
 * then lost, the page asks once more by itself under the same submission id (the board's receipt answers it, nothing is
 * delivered twice) and says "failed" only when that check fails too; it never asks again without the owner.
 * Techniques: decision table (the answer x the check's answer), state transition (the owner's own Enter after a failed check).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { findAll, textOf } from 'fishball-test-helpers/react-shim'
import { NAV_PAGE, navPage } from './support/nav-page.mjs'

const DOCK = 'conversation.input.dock'
const ROUTE = '/api/fishball-taskboard/reopen-message'
const TASK = Object.freeze({ taskId: 't_fbtest_closed', sessionId: NAV_PAGE.other, closed: true, version: 3, status: 'done' })
const DRAFT = 'fbtest please go on'
const refusal = (reason) => ({ status: 503, body: { ok: false, code: 'TASK_REOPEN_FAILED', sessionId: TASK.sessionId, ...(reason === undefined ? {} : { reason }) } })
const STILL = 'task-reopen-still-running'
const ACCEPTED = Object.freeze({ status: 200, body: { ok: true, revision: 9, task: { id: TASK.taskId, version: 4, status: 'in_progress' } } })
/** The board refuses a task that is open already and holds no receipt of this submission. */
const OPEN_ALREADY = Object.freeze({ status: 409, body: { ok: false, code: 'STATUS_TRANSITION_NOT_ALLOWED' } })
/** The request never gets its HTTP answer. */
const LOST = null
/** The board's live frame of the reopened task. */
const OPENED = Object.freeze({ taskId: TASK.taskId, closed: false, version: 4, status: 'in_progress' })

/**
 * A closed task's view whose first message was sent and answered with answer: the alert's text, the posts, the draft.
 * `answer`: one answer for every post, or a function (post number, the page's view service) of it; LOST fails the request.
 * `again`: the owner presses Enter once more. `watching`: the page still takes the composer's Enter for itself.
 */
async function sent(t, lang, answer, { again = false } = {}) {
  const posts = []
  const input = { draft: DRAFT, phase: 'plain', attachmentIds: [] }
  let view
  const listeners = new Map()
  class Element {}
  const editor = Object.assign(new Element(), { closest: () => editor, getAttribute: () => null, hasAttribute: () => false })
  const card = {
    querySelector: (selector) => (selector === '[data-composer-input]' ? editor : null), contains: () => true, lastElementChild: null,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type) => listeners.delete(type),
  }
  const page = await navPage(t, {
    lang,
    owner: { [DOCK]: { sessionId: TASK.sessionId, inputActions: { setDraft: (text) => { input.draft = text } }, useInput: (pick) => pick(input) } },
    element: (_at, tag) => (tag === 'span' ? { tagName: 'SPAN', parentElement: { querySelector: () => card, parentElement: null }, contains: () => false, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0 }), focus() {}, blur() {}, addEventListener() {}, removeEventListener() {} } : undefined),
    prepare(sandbox, ctx) {
      sandbox.sandbox.Element = Element
      ctx.provide = (name, service) => { if (name === 'fishballPageView') view = service; return () => {} }
      const own = sandbox.sandbox.fetch
      sandbox.sandbox.fetch = async (url, init) => {
        if (new URL(String(url), NAV_PAGE.baseURI).pathname !== ROUTE) return own(url, init)
        posts.push(JSON.parse(init.body))
        const given = typeof answer === 'function' ? answer(posts.length, view) : answer
        if (given === LOST) throw new TypeError('Failed to fetch')
        return new Response(JSON.stringify(given.body), { status: given.status, headers: { 'content-type': 'application/json' } })
      }
    },
  })
  assert.equal(await view.openTask(TASK), true, 'precondition: the closed task\'s view is open')
  await page.settle()
  assert.ok(listeners.has('keydown'), 'precondition: the page watches the composer')
  const enter = async () => {
    listeners.get('keydown')({ type: 'keydown', key: 'Enter', target: editor, preventDefault() {}, stopPropagation() {} })
    await page.settle()
  }
  await enter()
  if (again) await enter()
  assert.deepEqual(page.log.errors, [])
  const alerts = findAll(page.nodes(), (node) => node.props?.role === 'alert' && node.props['data-fishball-reopen-error'] !== undefined)
  return { alerts: [...new Set(alerts.map((node) => textOf(node)))], posts, draft: input.draft, watching: listeners.has('keydown') }
}
/** What each language says, in one sentence: not sent, the earlier work goes on, send it again later. */
const SAYS = Object.freeze({
  en: 'Message not sent: this session is still finishing earlier work; send it again in a while.',
  zh: '消息未发送：会话还在结束之前的工作，请稍后再发。',
})
/** The part of it that no other failure may say. */
const EARLIER = Object.freeze({ en: /earlier work/i, zh: /之前的工作/ })

for (const lang of NAV_PAGE.langs) {
  test('BR4c (' + lang + ') the first message to a closed task refused as still running says in one sentence that earlier work is still ending and to send it again later; other reasons keep their text; the draft stays', async (t) => {
    const still = await sent(t, lang, refusal(STILL))
    assert.deepEqual([still.posts.length, still.posts[0].taskId, still.draft], [1, TASK.taskId, DRAFT])
    assert.deepEqual(still.alerts, [SAYS[lang]])
    const others = []
    for (const reason of ['task-reopen-resume-failed', undefined]) others.push(...(await sent(t, lang, refusal(reason))).alerts)
    assert.deepEqual(new Set(others).size, 1, JSON.stringify(others))
    assert.notEqual(others[0], still.alerts[0])
    assert.doesNotMatch(others[0], EARLIER[lang])
  })
}

/** The board opens the task before the first answer arrives; `answers[n]` answers the n-th post. */
const openedMeanwhile = (answers) => (n, view) => {
  if (n === 1) view.syncTasks([OPENED])
  return answers[n - 1] ?? LOST
}
/** [case, the answers in turn, a second Enter, posts, alerts, the draft left, the page still takes Enter]. */
const CHECKS = Object.freeze([
  ['its answer arrives: no check', [ACCEPTED], false, 1, 0, '', false],
  ['its answer is lost, the check is answered', [LOST, ACCEPTED], false, 2, 0, '', false],
  ['its answer and the check are lost: one check, then it waits for the owner', [LOST, LOST], false, 2, 1, DRAFT, true],
  ['its answer and the check are lost, the owner sends again', [LOST, LOST, ACCEPTED], true, 3, 0, '', false],
  ['it is refused, the task was opened by someone else: the next send is the composer\'s own', [OPEN_ALREADY], false, 1, 1, DRAFT, false],
])
for (const [label, answers, again, posts, alerts, draft, watching] of CHECKS) {
  test('M4 the board opened the task while the first message waited for its answer; ' + label, async (t) => {
    const out = await sent(t, 'en', openedMeanwhile(answers), { again })
    assert.deepEqual([out.posts.length, out.alerts.length, out.draft, out.watching], [posts, alerts, draft, watching], JSON.stringify(out))
    for (const post of out.posts) assert.deepEqual(post, out.posts[0], 'every post is the same submission')
  })
}
