/**
 * The approval card's layout and keyboard (contract C8), from the contract alone, on Chromium's own layout in the live deck
 * page (./support/deck-live.mjs): nothing wider than the card, long words wrap, every control by Tab.
 * The two answers (the owner, 2027-01-02, R5): side by side in one row under the scroll area, each half of it, equally high,
 * in view however low the window is, while what the card asks to allow scrolls above them; on a question, a notice and a review nothing changed.
 * Where they stand in the card is read without a browser too (./support/asks-model.mjs frontOf): APPR-C8-DT-01 runs everywhere.
 * Techniques: EP (light / dark × 740 / 390 px × the card's states), ST (Tab → Show all → checkbox → Allow once → send), DT (card kind × where
 * its options are), BVA (the window's height).
 */
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { caseTest } from 'fishball-test-helpers/cases'
import { byAttr, contains, findAll, subtree, textOf } from 'fishball-test-helpers/react-shim'
import { frontOf } from './support/asks-model.mjs'
import { DECK_LIVE, deckLive } from './support/deck-live.mjs'
import { answerBody, deckFrame, entryKey, multi, qCard, reviewCard, single } from './support/deck-cards.mjs'
import { allowReady, assertPosts, confirmBy, deckCase, frontKey, pickedLabels, show, until } from './support/deck-steps.mjs'
import { ASKED, FACE_WORDS, MASKED, NOTE, PRESS, allowBody, approvalCard, danger, faceOf, field, openApproval, pressOn, rejectBody, showCard, unavailableCard, untilFace } from './support/approval-card.mjs'

const live = deckLive()
after(() => live.stop())
const PX = 1
const WIDTHS = Object.freeze([[740, { width: 1200, height: 900 }], [390, { width: 390, height: 844 }]])
/** A word with no place to break, or, when `piece` has a space, words. */
const word = (n, piece = 'fbtest') => piece.repeat(Math.ceil(n / piece.length)).slice(0, n)
/** Session titles of 200 characters (the owner, 2026-12-24). */
const TITLE = Object.freeze({ unbroken: word(200, 'untitled'), spaced: word(200, 'long title ') })
const wide = (more = {}, assessment = {}) => approvalCard({
  target: word(90), title: TITLE.unbroken, toolName: word(80), reason: word(160), ...more,
  assessment: { risk: 'high', labels: ['full-access', 'recursive-delete', 'credential', word(90)], mode: word(60), requestedMode: word(60), workdir: '/' + word(200), fields: [field('command', word(170)), field(word(80), 'curl ', danger(word(70)), MASKED, word(70))], ...assessment },
})
const long = () => wide({}, { fields: [field('command', word(900)), field('patch', Array.from({ length: 12 }, () => word(200)).join('\n'))] })
/** [row, the card, what is done before it is measured]. */
const STATES = Object.freeze([
  ['short', () => wide()], ['a long title with spaces', () => wide({ title: TITLE.spaced })],
  ['long, collapsed', long], ['long, expanded', long, (d) => pressOn(d, PRESS.expand)],
  ['blocked', () => wide({}, { blocked: 'incomplete' })], ['over', () => unavailableCard(wide(), 'request-ended')],
  ['over, its rejected call whole', () => unavailableCard(long(), 'rejection-undelivered'), (d) => pressOn(d, PRESS.expand)],
])
/** Page-side: how far the page scrolls sideways (px). */
const PAGE_OVERFLOW = 'document.documentElement.scrollWidth - document.documentElement.clientWidth'
/** Page-side: whatever of the front card reaches past its body or hides text sideways, what cuts the session's title off, and where the options are. */
const LAYOUT = String(function layout(px, title) {
  const front = document.querySelector('[data-fishball-deck-front]')
  const area = front.querySelector('[data-fishball-deck-scroll]')
  // An approval's answers stand under the scroll area, in the card's body.
  const answer = front.querySelector('.fb-deck-answer')
  const view = area.getBoundingClientRect()
  const name = (el) => el.tagName + '.' + el.className + [...el.attributes].map((a) => a.name).filter((n) => n.startsWith('data-fishball')).join(' ')
  // An element nobody can see (a visually hidden input) takes no room.
  const under = answer && !area.contains(answer) ? [answer, ...answer.querySelectorAll('*')] : []
  const body = front.querySelector('.fb-deck-body').getBoundingClientRect()
  const bounds = (el) => (under.includes(el) ? body : view)
  const seen = [...area.querySelectorAll('*'), ...under].filter((el) => el.checkVisibility({ checkVisibilityCSS: true }) && el.offsetWidth !== 1 && el.getClientRects().length > 0)
  const lines = seen.flatMap((el) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()).flatMap((n) => { const range = document.createRange(); range.selectNodeContents(n); return [...range.getClientRects()].map((r) => [el, r]) }))
  const past = [...seen.map((el) => [el, el.getBoundingClientRect()]), ...lines].filter(([el, r]) => r.right > bounds(el).right + px || r.left < bounds(el).left - px).map(([el]) => name(el))
  const clipped = seen.filter((el) => el.textContent.includes(title) && getComputedStyle(el).overflowY !== 'visible' && el.scrollHeight > el.clientHeight + px).map(name)
  const options = [...front.querySelectorAll('[data-fishball-deck-option]')].map((el) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return { label: el.getAttribute('data-fishball-deck-option'), left: r.left, right: r.right, width: r.width, top: r.top, bottom: r.bottom, reached: el.contains(at), scrolls: area.contains(el) } })
  const text = (el, selector) => { const part = el.querySelector(selector); if (!part) return null; const range = document.createRange(); range.selectNodeContents(part); const r = range.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom } }
  const notes = [...front.querySelectorAll('[data-fishball-deck-option]')].map((el) => ({ label: text(el, 'b'), note: text(el, 'small') })).filter(({ note }) => note)
  return {
    past: [...new Set(past)], sideways: [...new Set(seen.filter((el) => el.scrollWidth > el.clientWidth + px && el.clientWidth > 0 && getComputedStyle(el).display !== 'inline').map(name))], clipped,
    area: area.scrollWidth - area.clientWidth, options, notes, view: { top: view.top, bottom: view.bottom, left: view.left, right: view.right }, hidden: area.scrollHeight - area.clientHeight,
  }
})
const near = (a, b) => Math.abs(a - b) <= PX
/** R5: both answers in one row under the scroll area, each half of it, equally high, and a press reaches each. */
function assertLevel({ options, view }, note) {
  const where = note + ': ' + show({ options, view })
  const [first, second] = options
  assert.deepEqual(options.map(({ label, reached, scrolls }) => [label, reached, scrolls]), [[ASKED.allow, true, false], [ASKED.reject, true, false]], where)
  assert.ok(near(first.top, second.top) && near(first.bottom, second.bottom), 'equally high: ' + where)
  assert.ok(near(first.width, second.width) && first.right <= second.left, 'each half, side by side: ' + where)
  assert.ok(first.width + second.width > (view.right - view.left) * 0.8, 'the two fill the row: ' + where)
  assert.ok(first.top >= view.bottom - PX, 'under the scroll area: ' + where)
}
for (const dark of [false, true]) {
  for (const [width, viewport] of WIDTHS) {
    deckCase('APPR-C8-EP-01', (dark ? 'dark ' : 'light ') + width + 'px', 'C8 EP: ' + STATES.map(([row]) => row).join('; ') + ', every name and path one long word, the session\'s title 200 characters (the owner, 2026-12-24) → nothing reaches past the card or scrolls sideways, the title is not cut off; Allow once and Reject stand level, each half of one row under the scroll area', async (t) => {
      const d = await live.open(t, { width, viewport, lang: dark ? 'zh' : 'en' })
      if (dark) { await d.run('document.body.setAttribute("data-ds-dark-theme", ""), true'); await d.settle() }
      // The harness's own page may already be wider than a narrow viewport: only what a card adds counts.
      const before = await d.run(PAGE_OVERFLOW)
      for (const [row, make, act] of STATES) {
        const card = make()
        const face = await showCard(d, card)
        assert.ok(face.approval?.includes(card.approval.title), row + ': the approval block has the whole title')
        await act?.(d)
        const layout = await d.run('(' + LAYOUT + ')(' + PX + ', ' + show(card.approval.title) + ')')
        const { past, sideways, clipped, area, options } = layout
        const page = await d.run(PAGE_OVERFLOW)
        assert.deepEqual({ past, sideways, clipped, area: Math.max(area, 0), page }, { past: [], sideways: [], clipped: [], area: 0, page: before }, row)
        if (row.startsWith('over')) { assert.deepEqual(options, [], row); continue }
        assertLevel(layout, row)
      }
    })
  }
}

// ============================================================================ the two answers (R5, 2027-01-02)
const layoutOf = (d) => d.run('(' + LAYOUT + ')(' + PX + ', ' + show(ASKED.allow) + ')')
const scrollTo = (d, end) => d.run('(() => { const a = document.querySelector("[data-fishball-deck-front] [data-fishball-deck-scroll]"); a.scrollTop = ' + (end ? 'a.scrollHeight' : '0') + '; return true })()')
/** Many short fields: one long field would show collapsed. */
const tall = () => approvalCard({ assessment: { fields: Array.from({ length: 40 }, (_x, i) => field('fbtest-' + i, 'fbtest value ' + i)) } })
/** The height of the conversation column (px): the harness's, half of it, and a third. */
for (const height of [DECK_LIVE.height, DECK_LIVE.height / 2, DECK_LIVE.height / 3]) {
  deckCase('APPR-C8-BVA-01', height + 'px', 'R5 BVA: a card with 40 fields in a column ' + height + 'px high → the facts scroll, both answers stay in view and where they are, at the top and at the end of the scroll area alike', async (t) => {
    const { d } = await openApproval(live, t, tall(), { height })
    const top = await layoutOf(d)
    assert.ok(top.hidden > PX, 'precondition: it scrolls: ' + show(top))
    assertLevel(top, 'at the top')
    await scrollTo(d, true)
    const end = await layoutOf(d)
    assertLevel(end, 'at the end')
    assert.deepEqual(end.options, top.options, 'the answers did not move')
  })
}
for (const [row, width, viewport] of [['wide', ...WIDTHS[0]], ['narrow', ...WIDTHS[1]], ['very narrow', 300, { width: 300, height: 844 }]]) for (const lang of ['en', 'zh']) {
  deckCase('APPR-C8-EP-02', row + ' ' + lang, 'R5 EP (' + row + ', ' + lang + '): the note of Reject ("' + FACE_WORDS[lang].needsReason + '") stands on its label\'s line or wraps under it, then at the label\'s start in a narrow window; the two answers stay equally high', async (t) => {
    const { d } = await openApproval(live, t, approvalCard(), { width, viewport, lang })
    const layout = await layoutOf(d)
    assertLevel(layout, row)
    const [{ label, note }, ...others] = layout.notes
    assert.deepEqual(others, [], 'only Reject has a note')
    if (note.top < label.bottom - PX) assert.ok(note.left > label.left, 'beside the label: ' + show(layout.notes))
    else if (row !== 'wide') assert.ok(near(note.left, label.left), 'under the label, at its start: ' + show(layout.notes))
  })
}

/** [the card's kind, a card, its options in order, whether they scroll with the rest]. */
const KINDS = Object.freeze([
  ['an approval', () => approvalCard(), [ASKED.allow, ASKED.reject], false],
  ['an approval to be read whole first', () => long(), [ASKED.allow, ASKED.reject], false],
  ['an approval of high risk that cannot be allowed', () => wide({}, { blocked: 'incomplete' }), [ASKED.allow, ASKED.reject], false],
  ['a single choice', () => qCard([single('q', 'FBTEST which?', ['Yes', 'No'])]), ['Yes', 'No'], true],
  ['a multi choice', () => qCard([multi('q', 'FBTEST which?', ['Yes', 'No'])]), ['Yes', 'No'], true],
  ['a notice', () => qCard([single('q', 'FBTEST done.', [], { notice: true })]), [], true],
  ['a review', () => reviewCard('fbtest-r5', 'FBTEST review'), ['接受', '退回'], true],
])
const OPTION = 'data-fishball-deck-option'
const SCROLL = 'data-fishball-deck-scroll'
for (const [kind, make, labels, scrolls] of KINDS) {
  caseTest('APPR-C8-DT-01', kind, 'R5 DT (' + kind + '): ' + (scrolls ? 'its question, options and Skip are in the scroll area, after the message' : 'the facts are in the scroll area and the answers after it: their row is the first thing there') + '; in the document\'s order, which is the keyboard\'s, the facts come before the answers', () => {
    const tree = frontOf(deckFrame([make()]))
    const [area] = byAttr(tree, SCROLL)
    const [answer] = findAll(tree, (node) => node.props.className === 'fb-deck-answer')
    const options = byAttr(tree, OPTION)
    assert.deepEqual(options.map((node) => node.props[OPTION]), labels)
    assert.equal(contains(area, answer), scrolls)
    for (const option of options) assert.ok(contains(answer, option))
    const all = findAll(tree, () => true)
    for (const fact of findAll(tree, (node) => node.props.className === 'fb-deck-message')) assert.ok(contains(area, fact) && all.indexOf(fact) < all.indexOf(answer))
    if (scrolls) return
    const [row] = answer.children
    assert.deepEqual(subtree(row).filter((node) => node.props?.[OPTION] !== undefined).map((node) => node.props[OPTION]), labels, 'one row of both, first in the block')
    const buttons = findAll(tree, (node) => node.tag === 'button').map((node) => node.props[OPTION] ?? textOf(node))
    assert.deepEqual(buttons.slice(-3, -1), labels, 'the keyboard\'s order: ' + show(buttons))
  })
}

// ============================================================================ the keyboard
const KEY = Object.freeze({
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 }, Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' }, Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 }, ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
})
const press = async (d, name) => { await d.tab.press(KEY[name]); await d.settle() }
/** Whether the focus is on (or, for a hooked label, in) `selector`. */
const focused = (d, selector) => d.run('!!document.activeElement?.closest(' + show(selector) + ') || !!document.querySelector(' + show(selector) + ')?.contains(document.activeElement)')
/** Tab from the card's start until `selector` has the focus; an option may be one arrow away from the other (a radio group). */
async function tabTo(d, selector) {
  await d.run('(() => { const front = document.querySelector("[data-fishball-deck-front]"); front.tabIndex = -1; front.focus({ preventScroll: true }); front.removeAttribute("tabindex"); return true })()')
  const group = [PRESS.allow, PRESS.reject]
  for (let i = 0; i < 30; i++) {
    if (await focused(d, selector)) return
    if (group.includes(selector) && await focused(d, group.find((other) => other !== selector))) {
      await press(d, selector === PRESS.allow ? 'ArrowUp' : 'ArrowDown')
      if (await focused(d, selector)) return
    }
    await press(d, 'Tab')
  }
  assert.fail('Tab never reaches ' + selector)
}
deckCase('APPR-C8-ST-01', 'to Allow once', 'C8 ST: a long card by keyboard alone: Show all, the checkbox, Allow once, each reached by Tab and worked by a key; aria-checked says so; Enter in the composer → ONE POST', async (t) => {
  const { d, card } = await openApproval(live, t, approvalCard({ assessment: { fields: [field('command', word(400))] } }))
  await tabTo(d, PRESS.expand)
  await press(d, 'Enter')
  assert.equal((await untilFace(d, (face) => face.expand?.expanded === 'true')).expand.expanded, 'true')
  await tabTo(d, PRESS.reviewed)
  await press(d, 'Space')
  assert.equal((await untilFace(d, (face) => face.reviewed?.checked)).reviewed.checked, true)
  await tabTo(d, PRESS.allow)
  await allowReady(d)
  await press(d, 'Space')
  await until(d, (s) => pickedLabels(s).length > 0)
  assert.deepEqual((await faceOf(d)).options.map(({ role, checked }) => [role, checked]), [['radio', 'true'], ['radio', 'false']])
  await confirmBy(d, () => d.enter())
  await assertPosts(d, [allowBody(card)], 'by keyboard')
})
deckCase('APPR-C8-ST-02', 'Reject and Skip', 'C8 ST: Reject reached and chosen by keyboard, then sent with a reason; Skip reached and pressed by keyboard', async (t) => {
  const first = await openApproval(live, t)
  await tabTo(first.d, PRESS.reject)
  await press(first.d, 'Space')
  await until(first.d, (s) => pickedLabels(s).length > 0)
  assert.deepEqual((await faceOf(first.d)).options.map(({ checked }) => checked), ['false', 'true'])
  await first.d.setDraft(NOTE)
  await confirmBy(first.d, () => first.d.enter())
  await assertPosts(first.d, [rejectBody(first.card, NOTE)], 'Reject')
  const second = await openApproval(live, t)
  await tabTo(second.d, PRESS.skip)
  await confirmBy(second.d, () => press(second.d, 'Enter'))
  assert.equal(await frontKey(second.d), entryKey(second.next))
  await assertPosts(second.d, [answerBody(second.card, second.card.questions[0], [])], 'Skip')
})
