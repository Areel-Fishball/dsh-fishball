/**
 * The guide's last page, a greeting with the message field: what is on it, its field and Send, its ways out, what has the focus, what the
 * fish is told, and the same page while no model is chosen or the catalog is not read. What Send does to the main session's composer is
 * GUIDE-SEND in ./step.mjs; the page's look is ./focus.mjs. Techniques: DT (language × what is on the page; the key pressed × submitted;
 * touch device or not → the focus; model chosen × catalog read), BVA (blank text around one character), EP (each suggestion; the ways out
 * with and without text), ST (left and entered again, resized, a model chosen or the catalog read while the page is open).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { BOX, CATALOG, GROUPS, HOOK, LANGS, LAST, MODEL, PAGES, TIME, TOUCH, catalogOf } from './constants.mjs'
import { alerts } from './choice.mjs'
import { MAIN, guidePage } from './page.mjs'
import { CHOSEN, HELD, SAVED, UNTOUCHED, WORDS, assertRefused, assertSent, buttonsNamed, done, dotsOf, given, lastPage, nameOf, pageOf, pressText } from './step.mjs'

const heading = (guide) => guide.nodes().find(({ tag }) => tag === 'h2')
const text = (guide) => guide.one(HOOK.say).props.value
const sendable = (guide) => !guide.one(HOOK.next).props.disabled
/** Enter in the message field, with what `event` changes of it. */
async function enter(guide, event = {}) {
  const { isComposing = false, ...own } = event
  await guide.one(HOOK.say).props.onKeyDown({ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing, nativeEvent: { isComposing, keyCode: 13, ...own }, preventDefault() {}, stopPropagation() {}, ...own })
  await guide.settle()
}
/** The guide on its last page after the model page's Skip, on a virtual clock. */
async function skippedTo(t, options = {}) {
  const guide = await guidePage(t, { saved: done(false), virtual: true, ...options })
  const lang = options.lang ?? 'en'
  await guide.open()
  await guide.main()
  await pressText(guide, PAGES[lang].later)
  await guide.pressHook(HOOK.next)
  return guide
}
/** How often the fish was told to `name`, and with what. */
const told = (guide, name) => guide.moves.filter(([one]) => one === name).map(([, args]) => args)
const resize = async (guide) => { await guide.tells(new Event('resize')); await guide.frames(TIME.shortMs) }
/** The page with a model: its title, the field and no way to the model page. */
function assertReady(guide, lang = 'en') {
  assert.deepEqual([nameOf(heading(guide)), guide.byHook(HOOK.say).length, buttonsNamed(guide, LAST[lang].none.choose).length], [LAST[lang].title, 1, 0])
}
/** The page without a model: its words, one button to the model page and one out, nothing to write or send. */
function assertUnready(guide, lang = 'en') {
  const { none, send, tips, enter: out } = LAST[lang]
  assert.equal(nameOf(heading(guide)), none.title)
  assert.ok(guide.nodes().some((node) => node.tag === 'p' && nameOf(node) === none.line), 'no line')
  assert.deepEqual([guide.byHook(HOOK.say), ...[send, ...tips].map((name) => buttonsNamed(guide, name))].flat(), [], 'something to write or send')
  assert.deepEqual([HOOK.next, HOOK.skip].map((hook) => guide.byHook(hook).map(nameOf)), [[none.choose], [out]])
}

export function registerLastCases() {
  for (const lang of LANGS) {
    const words = LAST[lang]
    caseTest('GUIDE-LAST-DT-01', 'what is there, ' + lang, 'title, line, field, Send, the two suggestions, the way in and Back, which comes first; no dots, no footer, no button that skips the guide', async (t) => {
      const guide = await lastPage(t, lang, { words: '' })
      const { nodes, one } = guide
      assert.deepEqual([nodes().filter(({ tag }) => tag === 'h2').map(nameOf), alerts(guide)], [[words.title], []])
      const buttons = nodes().filter(({ tag }) => tag === 'button')
      assert.equal(nameOf(buttons[0]), words.back, 'Back is not the first')
      assert.deepEqual(buttons.map(nameOf).sort(), [words.back, words.send, ...words.tips, words.enter].sort())
      assert.deepEqual([HOOK.back, HOOK.next, HOOK.skip].map((hook) => guide.byHook(hook).map(nameOf)), [[words.back], [words.send], [words.enter]])
      assert.equal(guide.nodes().indexOf(one(HOOK.back)) < guide.nodes().indexOf(heading(guide)), true, 'Back is after the title')
      assert.equal(one(HOOK.next).props['aria-label'], words.send)
      const field = one(HOOK.say)
      assert.deepEqual([field.props['aria-label'], field.props.placeholder, field.props.value], [words.field, words.placeholder, ''])
      assert.deepEqual(field.props['aria-describedby'].split(/\s+/).map((id) => nodes().filter(({ props }) => props.id === id).map(nameOf)), [[words.title], [words.line]])
      assert.deepEqual(dotsOf(guide, lang), [])
      assert.deepEqual(nodes().filter(({ tag, props }) => tag === 'footer' || /\bfb-guide-(foot|top|dot)\b/.test(props.className ?? '')), [], 'a footer or the bar with the dots')
    })
    for (const [at, tip] of words.tips.entries()) {
      caseTest('GUIDE-LAST-EP-04', `${at + 1}, ${lang}`, `the suggestion "${tip}" → it is in the field and can be sent, but is not submitted`, async (t) => {
        const guide = await lastPage(t, lang, { words: '' })
        const main = await guide.composer(MAIN)
        await pressText(guide, tip)
        await guide.pass(TIME.fadeMs)
        assert.deepEqual([text(guide), sendable(guide), given(main), guide.completed], [tip, true, UNTOUCHED, 0])
      })
    }
    caseTest('GUIDE-LAST-DT-05', 'refused, ' + lang, 'Enter while the main session holds an unsent message → refused as by Send; the button to it stands in place of the suggestions', async (t) => {
      const guide = await lastPage(t, lang)
      const main = await guide.composer(MAIN, HELD.text)
      await enter(guide)
      await guide.pass(TIME.fadeMs)
      assertRefused(guide, main, HELD.text, lang)
      assert.equal(nameOf(guide.one(HOOK.unsent)), words.show)
      assert.deepEqual(words.tips.flatMap((tip) => buttonsNamed(guide, tip)), [])
    })
    caseTest('GUIDE-LAST-DT-11', 'no model, ' + lang, 'the model page was skipped → the page says that a model is missing; nothing to write or send', async (t) => {
      assertUnready(await skippedTo(t, { lang }), lang)
    })
  }

  for (const [part, value, usable] of [['empty', '', false], ['one space', ' ', false], ['a line break', '\n', false], ['spaces and line breaks', ' \n\t\u3000 ', false], ['one character', 'x', true], ['one character among blank ones', ' \nx ', true]]) {
    caseTest('GUIDE-LAST-BVA-02', part, `the text is ${part} → Send ${usable ? 'can' : 'cannot'} be pressed and Enter ${usable ? 'submits' : 'submits nothing'}`, async (t) => {
      const guide = await lastPage(t, 'en', { words: value })
      const main = await guide.composer(MAIN)
      assert.equal(sendable(guide), usable)
      await enter(guide)
      await guide.pass(TIME.fadeMs)
      assert.deepEqual([main.submitted, guide.completed], usable ? [1, 1] : [0, 0])
    })
  }
  caseTest('GUIDE-LAST-BVA-02', 'text removed', 'the text is typed and removed again → Send can be pressed, then not any more', async (t) => {
    const guide = await lastPage(t)
    assert.equal(sendable(guide), true)
    await guide.page.edit(guide.one(HOOK.say), '')
    assert.equal(sendable(guide), false)
  })
  for (const [part, events, submits] of [['Enter', [{}], true], ['Enter twice', [{}, {}], true], ['Shift+Enter', [{ shiftKey: true }], false], ['Enter while composing', [{ isComposing: true }], false], ['a letter', [{ key: 'a', code: 'KeyA', keyCode: 65, which: 65 }], false]]) {
    caseTest('GUIDE-LAST-DT-03', part, `${part} in the field with a text → ${submits ? 'submitted once, the guide is done' : 'nothing is submitted, the text stays'}`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN)
      const { onKeyDown } = guide.one(HOOK.say).props
      assert.equal(typeof onKeyDown, 'function')
      for (const event of events) if (guide.one(HOOK.say) !== undefined) await enter(guide, event)
      await guide.pass(TIME.fadeMs)
      if (submits) assertSent(guide, main)
      else assert.deepEqual([given(main), guide.completed, guide.written(), text(guide)], [UNTOUCHED, 0, [], WORDS])
    })
  }

  for (const [part, words, holds] of [['no text', '', {}], ['a text', WORDS, {}], ['a text, an unsent one in the composer', WORDS, HELD['text and files']]]) {
    caseTest('GUIDE-LAST-EP-06', part, `Open Fishball with ${part} → the guide is done, once, and nothing is written to the composer`, async (t) => {
      const guide = await lastPage(t, 'en', { words })
      const main = await guide.composer(MAIN, holds)
      await pressText(guide, LAST.en.enter)
      await guide.pass(TIME.fadeMs)
      assert.deepEqual([guide.written(), guide.completed, given(main)], [SAVED, 1, UNTOUCHED])
      assert.deepEqual([main.state().draft, main.state().attachmentIds], [holds.draft ?? '', holds.attachmentIds ?? []])
    })
  }

  for (const [part, touch] of [['a touch device', true], ['another device', false]]) {
    caseTest('GUIDE-LAST-DT-07', part, `${part} → the ${touch ? 'heading' : 'field'} has the focus on arrival, and again after Back and Next`, async (t) => {
      const guide = await lastPage(t, 'en', { words: '', prepare(world) { world.media = (query) => query === TOUCH && touch } })
      const target = () => (touch ? heading(guide) : guide.one(HOOK.say)).props.ref?.current
      for (const time of ['first', 'second']) {
        await guide.pass(TIME.shortMs)
        assert.ok(target() !== undefined && guide.focused() === target(), `the ${time} time the focus is on ${guide.focused()?.localName}`)
        await guide.pressHook(HOOK.back)
        assert.equal(pageOf(guide, 'en'), PAGES.agents)
        await guide.pressHook(HOOK.next)
      }
    })
  }

  caseTest('GUIDE-LAST-ST-08', 'again', 'the fish arrives when the page is there and rests at a place of a size; Back and Next → it rests again and does not arrive again; no step of its way is told for this page', async (t) => {
    const guide = await lastPage(t, 'en', { words: '' })
    assert.equal(told(guide, 'arrive').length, 1)
    const before = told(guide, 'rest').length
    await guide.pressHook(HOOK.back)
    assert.equal(told(guide, 'rest').length, before, 'it rests on another page')
    await guide.pressHook(HOOK.next)
    assert.equal(told(guide, 'arrive').length, 1, 'arrivals')
    const rests = told(guide, 'rest')
    assert.ok(rests.length > before, 'it does not rest again')
    for (const [place, px] of rests) assert.ok(place.length === 2 && [...place].every(Number.isFinite) && px > 0 && px <= BOX.width, JSON.stringify([place, px]))
    assert.deepEqual(told(guide, 'toStep').filter(([step]) => step !== PAGES.model && step !== PAGES.agents), [])
  })
  caseTest('GUIDE-LAST-ST-08', 'opened again', 'the guide is closed and opened again → the fish arrives again', async (t) => {
    const guide = await lastPage(t, 'en', { words: '' })
    await guide.close()
    await guide.open()
    for (let page = PAGES.model; page < PAGES.say; page += 1) await guide.pressHook(HOOK.next)
    assert.equal(told(guide, 'arrive').length, 2)
  })
  for (const [part, leave] of [['Back', (guide) => guide.pressHook(HOOK.back)], ['closed', (guide) => guide.close()]]) {
    caseTest('GUIDE-LAST-ST-09', part, `the window changes its size → the fish rests anew and does not arrive; after the page was left (${part}) → nothing`, async (t) => {
      const guide = await lastPage(t, 'en', { words: '' })
      const count = () => told(guide, 'rest').length
      for (const time of ['first', 'second']) { const before = count(); await resize(guide); assert.ok(count() > before, `not at the ${time} change`) }
      assert.equal(told(guide, 'arrive').length, 1)
      await leave(guide)
      const before = count()
      await resize(guide)
      assert.equal(count(), before, 'it rests on a page that is gone')
      assert.deepEqual(guide.failures, [])
    })
  }
  caseTest('GUIDE-LAST-ST-09', 'other pages', 'the window changes its size on the first and on the second page → the fish does not rest', async (t) => {
    const guide = await guidePage(t, { saved: done(false), model: CHOSEN, virtual: true })
    await guide.open()
    await resize(guide)
    await guide.pressHook(HOOK.next)
    await resize(guide)
    assert.deepEqual([told(guide, 'rest'), told(guide, 'arrive')], [[], []])
  })

  caseTest('GUIDE-LAST-ST-10', 'no model, fish', 'no model is chosen → the fish rests and does not arrive, also when the page is entered again', async (t) => {
    const guide = await skippedTo(t)
    for (const rests of [1, 2]) {
      assert.deepEqual([told(guide, 'rest').length >= rests, told(guide, 'arrive')], [true, []])
      await guide.pressHook(HOOK.back)
      await guide.pressHook(HOOK.next)
    }
    assert.deepEqual(told(guide, 'toStep').filter(([step]) => step === PAGES.say), [])
  })
  caseTest('GUIDE-LAST-ST-10', 'a model is chosen', 'the settings get a model while the page says that one is missing → it becomes the usual page, the fish arrives, once, and a message can be sent', async (t) => {
    const guide = await skippedTo(t)
    const main = await guide.composer(MAIN)
    assertUnready(guide)
    guide.world.serve(MODEL.form, CHOSEN)
    await guide.settle()
    await guide.pass(TIME.shortMs)
    assertReady(guide)
    assert.equal(told(guide, 'arrive').length, 1)
    await guide.page.edit(guide.one(HOOK.say), WORDS)
    await guide.pressHook(HOOK.next)
    await guide.pass(TIME.fadeMs)
    assertSent(guide, main)
  })
  caseTest('GUIDE-LAST-EP-12', 'to the model page', `no model: "${LAST.en.none.choose}" → the model page, where Next stays until there is one`, async (t) => {
    const guide = await skippedTo(t)
    await guide.pressHook(HOOK.next)
    assert.equal(pageOf(guide, 'en'), PAGES.model)
    assert.equal(guide.byHook(HOOK.model).length, 1)
    assert.deepEqual([guide.completed, guide.written()], [0, []])
  })
  caseTest('GUIDE-LAST-EP-12', 'out', 'no model: Open Fishball → the guide is done, once, and nothing is written to the composer', async (t) => {
    const guide = await skippedTo(t)
    const main = await guide.composer(MAIN)
    await pressText(guide, LAST.en.enter)
    await guide.pass(TIME.fadeMs)
    assert.deepEqual([guide.written(), guide.completed, given(main)], [SAVED, 1, UNTOUCHED])
  })

  for (const [how, unread] of [['no answer yet', (held) => held.promise], ['refused', () => ({ ok: false, error: { message: 'fbtest offline' } })]]) for (const [part, model] of [['a model', CHOSEN], ['no model', {}]]) {
    caseTest('GUIDE-LAST-ST-13', `${how}, ${part}`, `the catalog is not read (${how}), ${part} is saved → the usual page, Send cannot be pressed and Enter submits nothing; once it is read → ${model === CHOSEN ? 'the text can be sent' : 'the page says that a model is missing'}`, async (t) => {
      const held = deferred()
      const read = { ok: true, value: catalogOf(GROUPS) }
      let works = false
      const guide = await skippedTo(t, { model, catalog: () => (works ? read : unread(held)) })
      const main = await guide.composer(MAIN)
      assertReady(guide)
      await guide.page.edit(guide.one(HOOK.say), WORDS)
      assert.equal(sendable(guide), false)
      await enter(guide)
      await guide.pass(TIME.fadeMs)
      assert.deepEqual([given(main), guide.completed, guide.written(), text(guide)], [UNTOUCHED, 0, [], WORDS])
      works = true
      held.resolve(read)
      await guide.pass(CATALOG.againMs)
      if (model !== CHOSEN) return assertUnready(guide)
      assert.deepEqual([text(guide), sendable(guide), given(main)], [WORDS, true, UNTOUCHED])
      await enter(guide)
      await guide.pass(TIME.fadeMs)
      assertSent(guide, main)
    })
  }
}
