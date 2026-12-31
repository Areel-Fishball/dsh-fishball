/**
 * The way to a drawn icon (the owner, 2026-12-31: 「选择后会返回everything会话并自动输入创建图标的Skill」, 「只填好」): whoever chooses to draw one
 * sends the window event `fishball:draw-icon` with whom it is for, and fishball-ui goes back to Everything and writes the icon skill's
 * command into its composer. Requirements: DESIGN.md "Drawn icons". The page is the guide's (./guide/page.mjs), which holds the
 * composers' actions; the forms that send the event are sidebar-project-form.test.mjs and fishball-core's settings cases (APPEAR-*).
 *
 * Rules:
 *  J1 Everything comes to the front: DSH's topmost dialog is closed and the main row pressed, once.
 *  J2 `/fishball-icon ` with whom it is for is written into its composer, the caret at the end; nothing is ever sent for the owner, and no
 *     other session's composer is touched.
 *  J3 What the composer still holds unsent (text or attachments) stays, and a line there says so until it is sent or emptied.
 *  J4 A command that was written here and that nobody touched is no text of the owner's: the next one takes its place.
 * Techniques: EP (whom it is for; the two languages), DT (what the composer holds), ST (main not open yet, twice in a row, touched
 * between, sent, the hint's life). Virtual time.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { primitivesFor } from 'fishball-test-helpers/dsh-primitives'
import { DOCK, LANGS, TIME, UNSENT, UNSENT_SAYS } from './guide/constants.mjs'
import { MAIN, guidePage } from './guide/page.mjs'
import { CHOSEN, done, given, nameOf } from './guide/step.mjs'

const DRAW = 'fishball:draw-icon'
const COMMAND = '/fishball-icon '
const HINT = 'data-fishball-draw-unsent'
const EDITOR = 'data-composer-input'
const PRIMITIVES = '@deepseek-ai/dsh-client-ui-primitives'
const OTHER = 'fbtest-other-session'
const FOR = ' For a new Project: '
/** What the composer is given when nothing but `texts` is written: no send and no other edit. */
const wrote = (...texts) => ({ typed: texts, submitted: 0, edits: [] })

/**
 * The page with the guide done, on a virtual clock. `row` is main's row of the sidebar: `pressed` counts its presses and `opens` runs on
 * each, as DSH then shows that session. `closed` has, for each time DSH's `closeTopModal` was asked to close the topmost dialog of this page,
 * how often the row had been pressed by then. `caret()` is where the caret was put: `[in the composer's editor, at its end]`, null for nowhere.
 */
async function jumpPage(t, { lang = 'en' } = {}) {
  const row = { pressed: 0, opens() {} }
  const closed = []
  let editor
  const guide = await guidePage(t, {
    lang, saved: done(true), virtual: true, model: CHOSEN,
    prepare(world) {
      const { dom } = world
      const button = dom.createElement('button')
      button.setAttribute('data-fishball-nav', 'fishball')
      button.addEventListener('click', () => { row.pressed += 1; row.opens() })
      editor = dom.createElement('div')
      editor.setAttribute(EDITOR, '')
      for (const one of [button, editor]) dom.body.append(one)
      const primitives = primitivesFor(world.React)
      const closeTopModal = (page) => { closed.push(page === world.page.document ? row.pressed : 'another document'); return true }
      world.platform = { ...world.platform, [PRIMITIVES]: new Proxy(primitives, { get: (own, name) => (name === 'closeTopModal' ? closeTopModal : own[name]) }) }
    },
  })
  // The page has no layout and no text of its own, so a selection is only the element it is in and whether it stands at its end.
  let selected = null
  const range = () => { const one = { node: null, end: null, selectNodeContents(node) { one.node = node; one.end = null }, collapse(toStart = false) { one.end = !toStart } }; return one }
  guide.world.page.document.createRange = range
  guide.world.page.window.getSelection = () => ({
    removeAllRanges() { selected = null }, addRange(one) { selected = one }, selectAllChildren(node) { selected = { node, end: null } },
    collapseToEnd() { selected.end = true }, collapse(node, offset) { selected = { node, end: offset > 0 } },
  })
  return {
    guide, row, closed,
    caret: () => (selected === null ? null : [selected.node === editor, selected.end]),
    editorFocused: () => guide.focused() === editor,
    async draws(detail = FOR, ms = TIME.fadeMs) { await guide.tells(new CustomEvent(DRAW, { detail })); await guide.pass(ms) },
    hints: () => guide.byHook(HINT).map(nameOf),
  }
}
/** The page with Everything open: main's composer is there and holds `holds`. */
async function openPage(t, { holds, ...options } = {}) {
  const jump = await jumpPage(t, options)
  const main = await jump.guide.composer(MAIN, holds)
  await jump.guide.main()
  return Object.assign(jump, { composer: main })
}

// ------------------------------------------------------------------------------------------------ J1, J2: there and written
for (const [label, detail, text] of [['a new Project', FOR, COMMAND + 'For a new Project: '], ['a named one, in Chinese', ' 给项目「fbtest 花园」用：', COMMAND + '给项目「fbtest 花园」用：'], ['Fishball itself: no words', '', COMMAND]]) {
  caseTest('JUMP-UC-01', label, 'for ' + label + ': DSH\u2019s topmost dialog is closed, then the main row pressed once; the command with those words is written once into the empty composer, focused, the caret at its end; nothing is sent and no hint shows', async (t) => {
    const p = await openPage(t)
    await p.draws(detail)
    assert.deepEqual([p.closed, p.row.pressed], [[0], 1])
    assert.deepEqual([given(p.composer), p.composer.state().draft], [wrote(text), text])
    assert.deepEqual([p.editorFocused(), p.caret(), p.hints()], [true, [true, true], []])
    assert.deepEqual(p.guide.failures, [])
  })
}
for (const [label, ms] of [['at once', 0], ['after a while', TIME.answersMs]]) {
  caseTest('JUMP-ST-01', 'main opens ' + label, 'another session is on the page: the main row is pressed, and once main\u2019s composer is there (' + label + ') the command is written into it; the other session\u2019s composer, with an unsent text, is left as it is, before and after', async (t) => {
    const p = await jumpPage(t)
    const other = await p.guide.composer(OTHER, { draft: UNSENT.draft })
    await p.guide.main()
    let main
    p.row.opens = () => { p.row.opens = () => {}; if (ms === 0) main = p.guide.composer(MAIN) }
    await p.draws(FOR, ms)
    main ??= p.guide.composer(MAIN)
    const composer = await main
    await p.guide.pass(TIME.shortMs * 2)
    assert.deepEqual(given(composer), wrote(COMMAND + 'For a new Project: '))
    assert.deepEqual([given(other), other.state().draft, p.hints()], [{ typed: [], submitted: 0, edits: [] }, UNSENT.draft, []])
    assert.ok(p.row.pressed >= 1, 'the main row')
  })
}
caseTest('JUMP-ST-02', 'main never opens', 'main\u2019s composer never comes: nothing is written anywhere, nothing fails, and a later ask with main open works', async (t) => {
  const p = await jumpPage(t)
  const other = await p.guide.composer(OTHER)
  await p.guide.main()
  await p.draws(FOR, TIME.attemptMs)
  assert.deepEqual([given(other), p.guide.failures], [wrote(), []])
  const main = await p.guide.composer(MAIN)
  await p.guide.pass(TIME.fadeMs)
  assert.deepEqual(given(main), wrote(), 'not long after')
  await p.draws('')
  assert.deepEqual(given(main), wrote(COMMAND))
})

// ------------------------------------------------------------------------------------------------ J3: something unsent
const HOLDS = Object.freeze([
  ['a text', { draft: UNSENT.draft }], ['an attachment', { attachmentIds: UNSENT.files.slice(0, 1) }], ['both', { draft: UNSENT.draft, attachmentIds: UNSENT.files }],
  ['the owner\u2019s own command', { draft: COMMAND + 'a fish with a hat' }],
])
for (const [label, holds] of HOLDS) {
  caseTest('JUMP-DT-01', label, 'the composer holds ' + label + ': Everything comes to the front, nothing is written, attached, removed or sent, and one line in main\u2019s composer says that it was left', async (t) => {
    const p = await openPage(t, { holds })
    const other = await p.guide.composer(OTHER, { draft: UNSENT.draft })
    const before = p.composer.state()
    assert.deepEqual(p.hints(), [], 'not before')
    await p.draws()
    assert.deepEqual([p.closed, p.row.pressed], [[0], 1])
    assert.deepEqual([given(p.composer), p.composer.state()], [wrote(), before])
    assert.equal(p.hints().length, 1)
    await p.guide.unmount(DOCK + MAIN)
    assert.deepEqual([p.hints(), given(other)], [[], wrote()], 'the other session\u2019s composer says nothing')
  })
}
for (const lang of LANGS) {
  caseTest('JUMP-EP-01', lang, '(' + lang + ') the line speaks the page\u2019s language: something is not sent, and how to start, by the command\u2019s name; it is told as a status', async (t) => {
    const p = await openPage(t, { lang, holds: { draft: UNSENT.draft } })
    await p.draws()
    const [hint] = p.hints()
    assert.match(hint, UNSENT_SAYS[lang][1])
    assert.ok(hint.includes(COMMAND.trim()), hint)
    assert.equal(p.guide.one(HINT).props.role, 'status')
  })
}
/** What DSH's composer holds after the owner sent or emptied it. */
const GONE = Object.freeze({ draft: '', attachmentIds: Object.freeze([]) })
caseTest('JUMP-ST-03', 'the line\u2019s life', 'the line stays while anything of the text or its files is there and goes once they are sent or emptied; a new text of the owner\u2019s does not bring it back, a new ask over that text does; with an empty composer the command is written', async (t) => {
  const p = await openPage(t, { holds: { draft: UNSENT.draft, attachmentIds: UNSENT.files } })
  await p.draws()
  await p.composer.holds({ draft: UNSENT.draft + ' more' })
  assert.equal(p.hints().length, 1, 'still unsent')
  await p.composer.holds({ draft: '' })
  assert.equal(p.hints().length, 1, 'its files are')
  await p.composer.holds(GONE)
  assert.equal(p.hints().length, 0)
  await p.composer.holds({ draft: 'FBTEST next' })
  assert.equal(p.hints().length, 0, 'the next text')
  await p.draws()
  assert.deepEqual([p.hints().length, given(p.composer)], [1, wrote()])
  await p.composer.holds(GONE)
  await p.draws()
  assert.deepEqual([p.hints().length, given(p.composer)], [0, wrote(COMMAND + 'For a new Project: ')])
})

// ------------------------------------------------------------------------------------------------ J4: again
caseTest('JUMP-ST-04', 'twice in a row', 'asked again while the written command is untouched: the new one takes its place, with no hint, as often as that; once the owner has gone on writing it is the owner\u2019s, stays, and the hint shows', async (t) => {
  const p = await openPage(t)
  await p.draws(FOR)
  await p.draws(' For the Project \u201cfbtest garden\u201d: ')
  await p.draws('')
  const written = [COMMAND + 'For a new Project: ', COMMAND + 'For the Project \u201cfbtest garden\u201d: ', COMMAND]
  assert.deepEqual([given(p.composer), p.hints()], [wrote(...written), []])
  const own = COMMAND + 'a fish with a hat'
  await p.composer.holds({ draft: own })
  await p.draws(FOR)
  assert.deepEqual([given(p.composer), p.composer.state().draft, p.hints().length], [wrote(...written), own, 1])
})
caseTest('JUMP-ST-05', 'an attachment beside it', 'the written command is untouched but the owner has attached a file to it: it stays, and the hint shows', async (t) => {
  const p = await openPage(t)
  await p.draws('')
  await p.composer.holds({ attachmentIds: UNSENT.files.slice(0, 1) })
  await p.draws(FOR)
  assert.deepEqual([given(p.composer), p.composer.state().draft, p.hints().length], [wrote(COMMAND), COMMAND, 1])
})
caseTest('JUMP-ST-06', 'sent, then asked again', 'after the owner sent the command the next ask writes again', async (t) => {
  const p = await openPage(t)
  await p.draws(FOR)
  await p.composer.holds(GONE)
  await p.draws(FOR)
  assert.deepEqual([given(p.composer), p.hints()], [wrote(COMMAND + 'For a new Project: ', COMMAND + 'For a new Project: '), []])
})
caseTest('JUMP-ST-07', 'the page ends', 'once fishball-ui is gone from the page the event does nothing', async (t) => {
  const p = await openPage(t)
  for (const { fiber } of p.guide.world.plugins.toReversed()) await fiber.dispose()
  await p.draws()
  assert.equal(p.row.pressed, 0)
})
