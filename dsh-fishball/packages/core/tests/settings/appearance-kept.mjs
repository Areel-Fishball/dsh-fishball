/**
 * The drawn icons the owner keeps, in the Fishball appearance card (the owner, 2026-12-31: 「新建的图标会被保存下来，用户可以一键复用新建的图标，
 * 也可以从快捷选择中删掉那个新建的自定义图标」). Requirements: DESIGN.md "Fishball Appearance", "Drawn icons";
 * amenities/taskboard/docs/project-icon.md "Saved icons", "Worn at once"; the card's DOM contract as in ./constants.mjs. Harness and the
 * card's finders: ./appearance.mjs, whose cases are the card without a board's word on what is kept.
 *
 * Rules:
 *  K1 The choices are the eight presets, then the kept icons by their names, then the one that draws a new one. Main's own drawing carries
 *     the value `drawing`, also when it is a kept one; another kept icon its id. Without a board frame main's drawing shows as before.
 *  K2 Saving a kept icon that main does not wear: the board gives main a copy first (`icon/wear`), then one mutate writes `drawing`, the
 *     colour and, as `before`, the icon saved until now. When the board refuses, nothing is saved and the card says so.
 *  K3 A cross, or Delete on it, takes a kept icon off the choices after a question (`icon/remove`); main keeps the copy it wears.
 *  K4 The choice that draws one asks for it (window event) with no words of its own, and saves nothing.
 * Techniques: DT (what is kept x what main wears x what is saved), ST (pick -> wear -> save -> main's frame; refused -> again; removed while
 * chosen / worn; drawn meanwhile), EP (refusals, languages, keys).
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { deferred, findAll, textOf } from 'fishball-test-helpers/react-shim'
import { CLEAN, DIRTY, assertShows, looks, openAppearance, operable, stored, usable, write } from './appearance.mjs'
import { APPEARANCE as A, DRAWING, KEPT, wearing } from './constants.mjs'

const M = A.mark
const LANGS = Object.freeze(['en', 'zh'])
const [STAR, UNNAMED] = KEPT
const nameOf = (item, lang = 'en') => item.name ?? A.drawn[lang]
const ok = (json = { ok: true, revision: 1 }) => ({ status: 200, json })
/** Answers of the board that are no yes. */
const NO = Object.freeze({
  refused: { status: 409, json: { ok: false, code: 'not-found', field: 'id' } }, 'not there': { status: 404, text: '' }, 'not JSON': { status: 200, text: '<html>' }, unreachable: () => { throw new TypeError('fbtest: Failed to fetch') },
})
const answerOf = (answer) => (typeof answer === 'function' ? Promise.reject(new TypeError('fbtest: Failed to fetch')) : answer)
/** What the card shows for kept icon `item` chosen under `value` with `color`. */
const showsKept = (item, color, value = item.id) => ({ ...looks(A.drawing, color), icon: value, summary: nameOf(item) + A.separator + A.colorLabel[color] })

/** The card with its picker: each choice as [value, name], the ones with a cross, the question, the choice that draws one. */
async function openKept(t, options = {}) {
  const c = await openAppearance(t, { icons: KEPT, ...options })
  const inside = (mark, value) => c.marked(mark).filter((n) => value === undefined || n.props[mark] === value)
  const crossOf = (value) => findAll([inside(M.kept).find((n) => findAll([n], (one) => one.props[M.icon] === value).length > 0)].filter(Boolean), (n) => n.tag === 'button')
  return Object.assign(c, {
    choices: () => c.radios(M.icon).map((n) => [n.props[M.icon], c.labelOf(n)]),
    /** The values of the choices that have a cross. */
    crosses: () => inside(M.kept).map((n) => findAll([n], (one) => one.props[M.icon] !== undefined)[0].props[M.icon]),
    crossName: (value) => crossOf(value)[0].props['aria-label'],
    async cross(value) { const [button, more] = crossOf(value); assert.ok(button && !more, 'one cross on ' + value); await c.page.press(button) },
    question: () => { const [asked] = inside(M.ask); return asked && { id: asked.props[M.ask], text: textOf(asked), alert: findAll([asked], (n) => n.props.role === 'alert').map(textOf).join('') || null } },
    async answer(remove) { const [asked] = inside(M.ask); await c.page.press(findAll([asked], (n) => n.tag === 'button' && (n.props[M.removeConfirm] !== undefined) === remove)[0]) },
    async key(value, key) { c.radio(M.icon, value).props.onKeyDown?.({ key, target: {}, currentTarget: {}, nativeEvent: {}, preventDefault() {}, stopPropagation() {} }); await c.page.settled() },
    draw: () => c.first(M.draw),
    wears: () => c.page.posts(A.board.wear), removes: () => c.page.posts(A.board.remove),
    /** Whether the preview's main row draws `item`. */
    previews: (item) => findAll(c.part(M.previewMain), (n) => n.tag === 'svg' && n.props.viewBox === item.drawnIcon.viewBox.join(' ')).length > 0,
  })
}
const PRESETS = A.icons.map((icon) => [icon, A.iconLabel[icon]])

// ------------------------------------------------------------------------------------------------ K1: the choices
/** [part, saved, main's drawing, what the board keeps, the choices after the presets, which of them have a cross, the checked one]. */
const CHOICES = Object.freeze([
  ['the board has said nothing', stored('rocket', 'violet'), DRAWING.mint, undefined, [[A.drawing, A.drawn.en]], [], 'rocket'],
  ['nothing kept, no drawing', stored('rocket', 'violet'), null, [], [], [], 'rocket'],
  ['two kept, main wears none', stored('rocket', 'violet'), null, KEPT, [[STAR.id, STAR.name], [UNNAMED.id, A.drawn.en]], [STAR.id, UNNAMED.id], 'rocket'],
  ['main wears the first', stored(A.drawing, 'violet'), wearing(0), KEPT, [[A.drawing, STAR.name], [UNNAMED.id, A.drawn.en]], [A.drawing, UNNAMED.id], A.drawing],
  ['main has drawn the second, Rocket is saved', stored('rocket', 'violet'), wearing(1), KEPT, [[STAR.id, STAR.name], [A.drawing, A.drawn.en]], [STAR.id, A.drawing], 'rocket'],
  ['main wears one that is not kept', stored(A.drawing, 'violet'), DRAWING.mint, [STAR], [[A.drawing, A.drawn.en], [STAR.id, STAR.name]], [STAR.id], A.drawing],
  ['nothing saved, main wears the first', {}, wearing(0), KEPT, [[A.drawing, STAR.name], [UNNAMED.id, A.drawn.en]], [A.drawing, UNNAMED.id], A.drawing],
])

export function registerAppearanceKeptCases() {
  for (const [part, core, candidate, icons, drawn, crosses, checked] of CHOICES) {
    caseTest('APPEAR-KEPT-DT-01', part, part + ' → after the presets: ' + (drawn.map(([value, name]) => value + ' "' + name + '"').join(', ') || 'none') + '; a cross on ' + (crosses.join(', ') || 'none') + '; ' + checked + ' is checked; clean', async (t) => {
      const c = await openKept(t, { core, candidate, icons })
      assert.deepEqual(c.choices().slice(0, PRESETS.length), PRESETS)
      assert.deepEqual(c.choices().slice(PRESETS.length).toSorted(), drawn.toSorted())
      if (crosses.length === drawn.length) assert.deepEqual(c.choices().slice(PRESETS.length), drawn, 'in the board\u2019s order')
      assert.deepEqual([c.crosses(), c.checked(M.icon), c.buttons()], [crosses, [checked], CLEAN])
      assert.deepEqual([c.writes(), c.wears(), c.removes()], [[], [], []])
    })
  }
  caseTest('APPEAR-KEPT-EP-01', 'one Fishball will not draw', 'a kept icon outside the whitelist, or without an id, is no choice; those around it are; a new board frame changes the choices at once', async (t) => {
    const c = await openKept(t, { icons: [STAR, { id: 'ic_fbtest_bad', name: 'fbtest bad', drawnIcon: DRAWING.invalid.drawnIcon }, { drawnIcon: UNNAMED.drawnIcon }, null, UNNAMED] })
    assert.deepEqual(c.choices().slice(PRESETS.length).map(([value]) => value), [STAR.id, UNNAMED.id])
    await c.keep([UNNAMED])
    assert.deepEqual(c.choices().slice(PRESETS.length).map(([value]) => value), [UNNAMED.id])
    await c.keep([])
    assert.deepEqual(c.choices(), PRESETS)
  })
  for (const lang of LANGS) {
    caseTest('APPEAR-KEPT-EP-02', lang, '(' + lang + ') a drawn icon without a name, its cross and the choice that draws one speak the page\u2019s language; that choice is the last, spans two columns and is a button', async (t) => {
      const c = await openKept(t, { lang })
      assert.deepEqual(c.choices().slice(PRESETS.length).map(([, name]) => name), [STAR.name, A.drawn[lang]])
      assert.deepEqual([c.crossName(STAR.id), c.crossName(UNNAMED.id)], [A.removeLabel[lang](STAR.name), A.removeLabel[lang](A.drawn[lang])])
      const draw = c.draw()
      assert.deepEqual([draw.tag, textOf(draw).trim()], ['button', A.drawLabel[lang]])
      const nodes = findAll([c.first(M.icons)], () => true)
      assert.ok(nodes.indexOf(draw) > Math.max(...c.radios(M.icon).map((n) => nodes.indexOf(n))), 'after every icon')
      const classes = String(draw.props.className).split(/\s+/)
      const rules = [...c.page.world.page.styleTexts(), ...findAll(c.page.all(), (n) => n.tag === 'style').map(textOf)].join('\n').match(/[^{}]+\{[^{}]*\}/g) ?? []
      assert.ok(rules.some((rule) => classes.some((name) => new RegExp('\\.' + name + '(?![\\w-])').test(rule.split('{')[0])) && /grid-column:\s*span 2/.test(rule)), 'two columns')
    })
  }

  // ---------------------------------------------------------------------------------------------- K2: pick and Save
  for (const [part, core, before] of [['Rocket saved', stored('rocket', 'violet'), 'rocket'], ['Fishball saved', stored('fishball', 'violet'), 'fishball'], ['nothing saved but the colour', stored(undefined, 'violet'), 'fishball']]) {
    caseTest('APPEAR-KEPT-UC-01', part, part + ': a kept icon chosen shows in the preview and the summary by its name, nothing sent; Save has the board give main a copy, then writes the drawing, the colour and ' + before + ' as the icon before; main\u2019s frame then shows it as its own, clean', async (t) => {
      const c = await openKept(t, { core, candidate: null })
      await c.pickIcon(STAR.id)
      assertShows(c, showsKept(STAR, 'violet'), DIRTY, 'chosen:')
      assert.ok(c.previews(STAR), 'the preview')
      assert.deepEqual([c.wears(), c.writes()], [[], []], 'before Save')
      const gate = deferred()
      c.answers[A.board.wear].push(gate.promise)
      await c.press(M.save)
      assert.deepEqual([c.wears(), c.writes()], [[{ id: STAR.id }], []], 'the copy first')
      gate.resolve(ok())
      await c.page.settled()
      assert.deepEqual([c.wears().length, c.writes()], [1, [write(A.drawing, 'violet', before)]])
      assert.equal(c.statusLine()[0], A.kind.saved)
      await c.push(wearing(0))
      assertShows(c, showsKept(STAR, 'violet', A.drawing), CLEAN, 'main\u2019s frame:')
    })
  }
  caseTest('APPEAR-KEPT-UC-02', 'with a colour', 'another kept icon and another colour chosen over the kept one main wears: one copy, one mutate with both, and the preset before the drawings stays as it was', async (t) => {
    const c = await openKept(t, { core: stored(A.drawing, 'violet'), candidate: wearing(0) })
    await c.pickIcon(UNNAMED.id)
    await c.pickColor('leaf')
    await c.press(M.save)
    assert.deepEqual([c.wears(), c.writes()], [[{ id: UNNAMED.id }], [write(A.drawing, 'leaf')]])
  })
  caseTest('APPEAR-KEPT-DT-02', 'no copy needed', 'main\u2019s own drawing, though kept, is saved without asking the board: over Rocket with Rocket as the icon before, its colour alone without one; a preset over it writes the icon and the colour only', async (t) => {
    const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: wearing(0) })
    await c.pickIcon(A.drawing)
    await c.press(M.save)
    await c.pickColor('leaf')
    await c.press(M.save)
    await c.pickIcon('book')
    await c.press(M.save)
    assert.deepEqual([c.wears(), c.writes()], [[], [write(A.drawing, 'violet', 'rocket'), write(A.drawing, 'leaf'), write('book', 'leaf')]])
  })
  for (const [part, answer] of Object.entries(NO)) {
    caseTest('APPEAR-KEPT-ST-01', part, 'the board\u2019s copy is ' + part + ': nothing is saved, the card asks to try again and keeps the choice; tried again and given, it is saved', async (t) => {
      const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
      await c.pickIcon(STAR.id)
      c.answers[A.board.wear].push(answerOf(answer))
      await c.press(M.save)
      assert.deepEqual([c.wears(), c.writes(), c.stored()], [[{ id: STAR.id }], [], { icon: 'rocket', color: 'violet' }])
      assertShows(c, showsKept(STAR, 'violet'), DIRTY)
      assert.equal(c.statusLine()[0], A.kind.failed)
      assert.match(c.status(), A.status.retry)
      await c.press(M.save)
      assert.deepEqual([c.wears().length, c.writes()], [2, [write(A.drawing, 'violet', 'rocket')]])
      assert.equal(c.statusLine()[0], A.kind.saved)
    })
  }
  caseTest('APPEAR-KEPT-ST-02', 'locked while it is sent', 'while the board makes the copy no control can be used, the crosses and the choice that draws one among them; after it they can', async (t) => {
    const c = await openKept(t, { core: stored('rocket', '#0891B2'), candidate: null })
    const controls = () => ({ ...usable(c), draw: operable(c, c.draw()), ...Object.fromEntries(c.marked(M.kept).map((n, i) => ['cross ' + i, operable(c, findAll([n], (one) => one.tag === 'button')[0])])) })
    await c.pickIcon(STAR.id)
    assert.ok(Object.values(controls()).every(Boolean), 'before: ' + JSON.stringify(controls()))
    const gate = deferred()
    c.answers[A.board.wear].push(gate.promise)
    await c.press(M.save)
    assert.deepEqual(Object.entries(controls()).filter(([, on]) => on), [], 'on its way')
    gate.resolve(ok())
    await c.page.settled()
    const { save, discard, ...rest } = controls()
    assert.deepEqual([save, discard, Object.values(rest).every(Boolean)], [false, false, true], 'after')
  })
  caseTest('APPEAR-KEPT-ST-03', 'Discard', 'Discard after a kept icon was chosen: the saved icon again, nothing asked of the board, nothing written', async (t) => {
    const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
    await c.pickIcon(STAR.id)
    await c.press(M.discard)
    assertShows(c, looks('rocket', 'violet'))
    assert.deepEqual([c.wears(), c.writes()], [[], []])
  })
  caseTest('APPEAR-KEPT-ST-04', 'worn meanwhile', 'a kept icon is chosen and not saved, and main puts that very drawing on: it is main\u2019s drawing now, still chosen; Save needs no copy and writes it with Rocket as the icon before', async (t) => {
    const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
    await c.pickIcon(STAR.id)
    await c.push(wearing(0))
    assert.deepEqual([c.checked(M.icon), c.buttons()], [[A.drawing], DIRTY])
    await c.press(M.save)
    assert.deepEqual([c.wears(), c.writes()], [[], [write(A.drawing, 'violet', 'rocket')]])
  })

  // ---------------------------------------------------------------------------------------------- K3: off the choices
  for (const lang of LANGS) {
    caseTest('APPEAR-REMOVE-UC-01', lang, '(' + lang + ') the cross asks first, by the icon\u2019s name; the harmless answer changes nothing; the other posts the icon\u2019s id once and the next board frame is without it; the settings are not written', async (t) => {
      const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null, lang })
      await c.cross(STAR.id)
      assert.deepEqual([c.question().id, c.question().text.includes(STAR.name), c.question().alert], [STAR.id, true, null])
      await c.answer(false)
      assert.deepEqual([c.question(), c.removes()], [undefined, []])
      await c.cross(STAR.id)
      await c.answer(true)
      assert.deepEqual([c.question(), c.removes()], [undefined, [{ id: STAR.id }]])
      await c.keep([UNNAMED])
      assert.deepEqual([c.crosses(), c.checked(M.icon), c.writes(), c.buttons()], [[UNNAMED.id], ['rocket'], [], CLEAN])
    })
  }
  caseTest('APPEAR-REMOVE-EP-02', 'the buttons', 'the question\u2019s two buttons stand in one element with the shared class of a row of buttons, which the card\u2019s styles put at the end with a gap', async (t) => {
    const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
    await c.cross(STAR.id)
    const [asked] = c.marked(M.ask)
    const buttons = findAll([asked], (n) => n.tag === 'button')
    assert.equal(buttons.length, 2)
    const around = findAll([asked], (n) => n.props.className !== undefined && buttons.every((button) => n !== button && findAll([n], (one) => one === button).length === 1)).at(-1)
    assert.ok(String(around.props.className).split(/\s+/).includes('fb-acts'), 'around them: ' + around.props.className)
    const styles = [...c.page.world.page.styleTexts(), ...findAll(c.page.all(), (n) => n.tag === 'style').map(textOf)].join('\n')
    const rule = /:where\(\.fb-acts\)\{([^}]*)\}/.exec(styles)?.[1].split(';') ?? []
    for (const declared of ['display:flex', 'justify-content:flex-end']) assert.ok(rule.includes(declared), declared + ' in ' + rule)
    assert.match(rule.find((one) => one.startsWith('gap:')) ?? 'no gap', /^gap:var\(--fb-space-[1-9]\d*\)$/)
  })
  caseTest('APPEAR-REMOVE-EP-01', 'keys', 'Delete and Backspace on a kept icon ask as its cross does; other keys there and Delete on a preset do not', async (t) => {
    const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
    for (const [value, key] of [[STAR.id, 'x'], [STAR.id, 'Enter'], ['rocket', 'Delete']]) { await c.key(value, key); assert.equal(c.question(), undefined, value + ' ' + key) }
    for (const key of ['Delete', 'Backspace']) { await c.key(UNNAMED.id, key); assert.equal(c.question()?.id, UNNAMED.id, key); await c.answer(false) }
    assert.deepEqual(c.removes(), [])
  })
  for (const [part, answer] of Object.entries(NO)) {
    caseTest('APPEAR-REMOVE-ST-01', part, 'the removal is ' + part + ': the question stays and says so, the icon is still a choice; tried again it goes', async (t) => {
      const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
      await c.cross(STAR.id)
      c.answers[A.board.remove].push(answerOf(answer))
      await c.answer(true)
      assert.deepEqual([c.question()?.id, Boolean(c.question()?.alert), c.crosses()], [STAR.id, true, [STAR.id, UNNAMED.id]])
      await c.answer(true)
      assert.equal(c.question(), undefined)
    })
  }
  caseTest('APPEAR-REMOVE-ST-02', 'the chosen one', 'a kept icon chosen and not saved is taken off: the saved icon is chosen again, a colour edit stays, and Save writes that', async (t) => {
    const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null })
    await c.pickIcon(STAR.id)
    await c.cross(STAR.id)
    await c.answer(true)
    await c.keep([UNNAMED])
    assertShows(c, looks('rocket', 'violet'), CLEAN, 'gone:')
    await c.pickIcon(UNNAMED.id)
    await c.pickColor('leaf')
    await c.keep([])
    assert.deepEqual([c.checked(M.icon), c.checked(M.color), c.buttons()], [['rocket'], ['leaf'], DIRTY])
    await c.press(M.save)
    assert.deepEqual([c.wears(), c.writes()], [[], [write('rocket', 'leaf')]])
  })
  caseTest('APPEAR-REMOVE-ST-03', 'the one main wears', 'the kept icon main wears is taken off by its own id: main keeps its copy, still chosen and drawn, now without a cross, and nothing is to save; with a preset saved instead it is no choice any more', async (t) => {
    const c = await openKept(t, { core: stored(A.drawing, 'violet'), candidate: wearing(0) })
    await c.cross(A.drawing)
    await c.answer(true)
    assert.deepEqual(c.removes(), [{ id: STAR.id }])
    await c.keep([UNNAMED])
    assert.deepEqual([c.checked(M.icon), c.crosses(), c.previews(STAR), c.buttons(), c.writes()], [[A.drawing], [UNNAMED.id], true, CLEAN, []])
    await c.serve(stored('rocket', 'violet'))
    assert.deepEqual([c.checked(M.icon), c.choices().slice(PRESETS.length).map(([value]) => value)], [['rocket'], [UNNAMED.id]])
  })

  // ---------------------------------------------------------------------------------------------- K4: draw one
  for (const [part, options] of [['nothing changed', {}], ['no board frame', { icons: undefined }]]) {
    caseTest('APPEAR-DRAW-UC-01', part, part + ': the choice that draws one is there and sends the event once, with an empty detail; nothing is written or asked of the board, and no other icon is chosen', async (t) => {
      const c = await openKept(t, { core: stored('rocket', 'violet'), candidate: null, ...options })
      await c.page.press(c.draw())
      assert.deepEqual(c.sent, [[A.drawEvent, '']])
      assert.deepEqual([c.writes(), c.wears(), c.removes(), c.checked(M.icon), c.buttons()], [[], [], [], ['rocket'], CLEAN])
    })
  }
}
