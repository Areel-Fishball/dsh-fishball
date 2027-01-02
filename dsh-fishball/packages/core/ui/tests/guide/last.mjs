/**
 * The guide's last page, a greeting with the message field: what is on it, its field and Send, its ways out and how the guide then closes, what has the focus, when the
 * fish smiles, and the same page while no model is chosen or the catalog is not read. What Send does to the main session's composer is
 * GUIDE-SEND in ./step.mjs; the page's look is ./focus.mjs. Techniques: DT (language × what is on the page; the key pressed × submitted;
 * touch device or not → the focus; model chosen × catalog read), BVA (blank text around one character), EP (each suggestion; the ways out
 * with and without text, once and twice; a home that is there or not), ST (left and entered again, the main session not there yet, a model chosen or the catalog read while the page is open).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred } from 'fishball-test-helpers/wait'
import { CATALOG, GROUPS, HOOK, LANGS, LAST, MODEL, PAGES, TIME, TOUCH, catalogOf } from './constants.mjs'
import { alerts } from './choice.mjs'
import { MAIN, guidePage } from './page.mjs'
import { CHOSEN, HELD, SAVED, UNTOUCHED, WORDS, assertRefused, assertSent, buttonsNamed, done, given, lastPage, nameOf, nextPage, pageOf, pressText } from './step.mjs'

const heading = (guide) => guide.nodes().find(({ tag }) => tag === 'h2')
const text = (guide) => guide.one(HOOK.say).props.value
const sendable = (guide) => !guide.one(HOOK.next).props.disabled
/** Enter in the message field, with what `event` changes of it. */
async function enter(guide, event = {}) {
  const { isComposing = false, ...own } = event
  await guide.one(HOOK.say).props.onKeyDown({ key: 'Enter', code: 'Enter', keyCode: 13, which: 13, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, isComposing, nativeEvent: { isComposing, keyCode: 13, ...own }, preventDefault() {}, stopPropagation() {}, ...own })
  await guide.settle()
}
/** The guide on its last page after the model page's Skip guide, by default without a model, on a virtual clock. */
async function skippedTo(t, options = {}) {
  const guide = await guidePage(t, { saved: done(false), virtual: true, ...options })
  await guide.open()
  await guide.main()
  await guide.pressHook(HOOK.skip)
  return guide
}
/** How often the fish was told to `name`, and with what. */
const told = (guide, name) => guide.moves.filter(([one]) => one === name).map(([, args]) => args)
/** The page with a model: its title, the field and no way to the model page. */
function assertReady(guide, lang = 'en') {
  assert.deepEqual([nameOf(heading(guide)), guide.byHook(HOOK.say).length, buttonsNamed(guide, LAST[lang].none.choose).length], [LAST[lang].title, 1, 0])
}
/** The page without a model: its words, one button to the model page and one out, nothing to write or send. */
function assertUnready(guide, lang = 'en') {
  const { none, send, tips, enter: out } = LAST[lang]
  assert.equal(nameOf(heading(guide)), none.title)
  assert.equal(nameOf(guide.one(HOOK.says)), none.line)
  assert.deepEqual([guide.byHook(HOOK.say), ...[send, ...tips].map((name) => buttonsNamed(guide, name))].flat(), [], 'something to write or send')
  assert.deepEqual([HOOK.next, HOOK.skip].map((hook) => guide.byHook(hook).map(nameOf)), [[none.choose], [out]])
}

export function registerLastCases() {
  for (const lang of LANGS) {
    const words = LAST[lang]
    caseTest('GUIDE-LAST-DT-01', 'what is there, ' + lang, 'four dots, title, line, Back, the way in and Send, the field and the two suggestions, in this order; no button that skips the guide', async (t) => {
      const guide = await lastPage(t, lang, { words: '' })
      const { nodes, one } = guide
      assert.equal(pageOf(guide, lang), PAGES.say)
      assert.deepEqual([nodes().filter(({ tag }) => tag === 'h2').map(nameOf), one(HOOK.says).props[HOOK.says], one(HOOK.says).props.role, nameOf(one(HOOK.says)), alerts(guide)], [[words.title], 'plain', 'status', words.line, []])
      // The agents' marks that swim behind are nothing to press here.
      const [marks, seen] = [true, false].map((hidden) => nodes().filter(({ tag, props }) => (tag === 'button' || props[HOOK.say] !== undefined) && (String(props['aria-hidden']) === 'true') === hidden))
      assert.ok(marks.every(({ props }) => props.disabled), 'a hidden button can be pressed')
      assert.deepEqual(seen.map(nameOf), [words.back, words.enter, words.send, words.field, ...words.tips])
      assert.deepEqual([HOOK.back, HOOK.next, HOOK.skip].map((hook) => guide.byHook(hook).map(nameOf)), [[words.back], [words.send], [words.enter]])
      const { placeholder, value } = one(HOOK.say).props
      assert.deepEqual([placeholder, value, sendable(guide)], [words.placeholder, '', false])
    })
    caseTest('GUIDE-LAST-DT-14', lang, 'the field takes the focus before the title was heard → a screen reader says the title and the line with it', async (t) => {
      const guide = await lastPage(t, lang, { words: '' })
      const named = (guide.one(HOOK.say).props['aria-describedby'] ?? '').split(/\s+/).filter(Boolean)
      assert.deepEqual(named.map((id) => guide.nodes().filter(({ props }) => props.id === id).map(nameOf)), [[words.title], [words.line]])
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
    caseTest('GUIDE-LAST-ST-15', 'not ready, ' + lang, 'Send while the main session has no composer yet → after a while the line says so as an alert, the words and the suggestions stay and nothing is saved; Send once it is there → sent', async (t) => {
      const guide = await lastPage(t, lang)
      await guide.pressHook(HOOK.next)
      assert.deepEqual(alerts(guide), [], 'said at once')
      await guide.pass(TIME.laterMs * 2)
      assert.deepEqual([alerts(guide), text(guide), guide.byHook(HOOK.unsent), guide.byHook(HOOK.skip).map(nameOf)], [[words.notReady], WORDS, [], [words.enter]])
      assert.deepEqual([guide.completed, guide.written(), words.tips.map((tip) => buttonsNamed(guide, tip).length)], [0, [], words.tips.map(() => 1)])
      const main = await guide.composer(MAIN)
      await guide.pressHook(HOOK.next)
      await guide.pass(TIME.fadeMs)
      assertSent(guide, main)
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
    caseTest('GUIDE-LAST-EP-06', part, `Open Fishball with ${part} → guideDone is saved at once, the step completes when the fish is home, once, and nothing is written to the composer`, async (t) => {
      const guide = await lastPage(t, 'en', { words })
      const main = await guide.composer(MAIN, holds)
      await pressText(guide, LAST.en.enter)
      assert.deepEqual([guide.written(), guide.completed, guide.one(HOOK.phase).props.inert, told(guide, 'leave').length], [SAVED, 0, true, 1])
      await guide.pass(TIME.fadeMs)
      assert.deepEqual([guide.written(), guide.completed, given(main)], [SAVED, 1, UNTOUCHED])
      assert.deepEqual([main.state().draft, main.state().attachmentIds], [holds.draft ?? '', holds.attachmentIds ?? []])
    })
  }

  for (const [part, press] of [['the way in', (guide) => guide.press(guide.one(HOOK.skip))], ['Send', (guide) => guide.press(guide.one(HOOK.next))]]) {
    caseTest('GUIDE-LAST-EP-16', part, `${part} pressed, then it and the other one before the fish is home → it leaves once, guideDone is saved once and the step completes once`, async (t) => {
      const guide = await lastPage(t)
      const main = await guide.composer(MAIN)
      await press(guide)
      await guide.settle()
      for (const hook of [HOOK.skip, HOOK.next]) await guide.press(guide.one(hook))
      await guide.pass(TIME.fadeMs)
      assert.deepEqual([told(guide, 'leave').length, guide.written(), guide.completed, main.submitted], [1, SAVED, 1, part === 'Send' ? 1 : 0])
    })
  }
  for (const lang of LANGS) for (const there of [true, false]) {
    const part = there ? 'its home is there' : 'no home'
    caseTest('GUIDE-LAST-EP-17', `${part}, ${lang}`, `the fish is home and ${there ? 'the main row has its picture → a note beside that picture, once the guide is gone' : 'the main row has no picture → no note'}`, async (t) => {
      let picture
      const guide = await lastPage(t, lang, {
        prepare({ dom }) {
          const row = dom.createElement('button')
          row.setAttribute('data-fishball-nav', 'fishball')
          picture = dom.createElement('svg')
          if (there) row.append(picture)
          dom.body.append(row)
        },
      })
      guide.world.page.window.fbtestHome = there
      await pressText(guide, LAST[lang].enter)
      assert.deepEqual(told(guide, 'sayHome'), [], 'said before it was home')
      await guide.pass(TIME.fadeMs)
      assert.equal(guide.completed, 1)
      const notes = told(guide, 'sayHome')
      assert.equal(notes.length, there ? 1 : 0)
      if (there) assert.ok(notes[0][0] === picture && notes[0][1] === lang, 'not at its picture, or in another language')
    })
  }

  caseTest('GUIDE-LAST-ST-18', 'taken away on the way', 'DSH ends the step as soon as the first message is there, before the fish is home → what was drawn stays until it is, without the page; then the note, one end, and nothing is left', async (t) => {
    let body
    const guide = await lastPage(t, 'en', { prepare({ dom }) {
      body = dom.body
      const row = dom.createElement('button')
      row.setAttribute('data-fishball-nav', 'fishball')
      row.append(dom.createElement('svg'))
      body.append(row)
    } })
    guide.world.page.window.fbtestHome = true
    await guide.composer(MAIN)
    const { length } = body.children
    await guide.pressHook(HOOK.next)
    await guide.close()
    assert.deepEqual([guide.completed, told(guide, 'sayHome').length, told(guide, 'close').length], [0, 0, 0], 'ended on its way')
    assert.equal(body.children.length, length + 1, 'what was drawn is not there any more')
    await guide.pass(TIME.fadeMs)
    assert.deepEqual([guide.completed, told(guide, 'sayHome').length, told(guide, 'close').length, body.children.length], [1, 1, 1, length])
  })
  for (const [part, touch] of [['a touch device', true], ['another device', false]]) {
    caseTest('GUIDE-LAST-DT-07', part, `${part} → the ${touch ? 'heading has the focus on arrival and the field never, whose focus would raise the keyboard' : 'field has the focus on arrival'}, and again after Back and Next`, async (t) => {
      const guide = await guidePage(t, { saved: done(false), model: CHOSEN, virtual: true, prepare(world) { world.media = (query) => query === TOUCH && touch } })
      await guide.open()
      const elements = Object.getPrototypeOf(guide.world.html)
      const usual = elements.focus
      let focused = []
      elements.focus = function focus() { focused.push(this.localName); usual.call(this) }
      t.after(() => { elements.focus = usual })
      for (const [time, arrive] of [['first', () => guide.pressHook(HOOK.skip)], ['second', () => nextPage(guide)]]) {
        focused = []
        await arrive()
        await guide.pass(TIME.shortMs)
        assert.ok(focused.at(-1) === (touch ? 'h2' : 'textarea') && !(touch && focused.includes('textarea')), `the ${time} time the focus went to ${focused.join(', ')}`)
        await guide.pressHook(HOOK.back)
        assert.equal(pageOf(guide, 'en'), PAGES.agents)
      }
    })
  }

  caseTest('GUIDE-LAST-ST-08', 'with a model', 'the fish smiles when the page comes, and again after Back and Next, but not while one writes there', async (t) => {
    const guide = await lastPage(t, 'en', { words: '' })
    const smiles = () => told(guide, 'smile').length
    const before = smiles()
    await guide.page.edit(guide.one(HOOK.say), WORDS)
    await guide.pass(TIME.laterMs)
    assert.equal(smiles(), before)
    await guide.pressHook(HOOK.back)
    assert.equal(smiles(), before, 'on the way back')
    await nextPage(guide)
    assert.equal(smiles(), before + 1)
  })
  for (const [part, model, more] of [['a model', CHOSEN, 1], ['no model', {}, 0]]) {
    caseTest('GUIDE-LAST-ST-10', part, `from the model page with ${part} to the last one → the fish ${more === 1 ? 'smiles once more' : 'does not smile'}; no DSH works, so there is no small fish`, async (t) => {
      const guide = await guidePage(t, { saved: done(false), virtual: true, model })
      await guide.open()
      await guide.pass(TIME.attemptMs)
      const before = told(guide, 'smile').length
      await guide.pressHook(HOOK.skip)
      await guide.pass(TIME.laterMs)
      const { page, kid, pieces } = guide.scene()
      assert.deepEqual([told(guide, 'smile').length - before, page, kid, pieces], [more, PAGES.say, 'away', 0])
    })
  }
  caseTest('GUIDE-LAST-ST-09', 'the text stays', 'Back and Next → what was typed is still in the field', async (t) => {
    const guide = await lastPage(t)
    await guide.pressHook(HOOK.back)
    await nextPage(guide)
    assert.deepEqual([text(guide), sendable(guide)], [WORDS, true])
  })

  caseTest('GUIDE-LAST-ST-10', 'a model is chosen', 'the settings get a model while the page says that one is missing → it becomes the usual page, and a message can be sent', async (t) => {
    const guide = await skippedTo(t)
    const main = await guide.composer(MAIN)
    assertUnready(guide)
    guide.world.serve(MODEL.form, CHOSEN)
    await guide.settle()
    await guide.pass(TIME.shortMs)
    assertReady(guide)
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
