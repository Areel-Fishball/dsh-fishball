/**
 * Fishball's look measured and painted (docs/design/connected-look; the requirement is restated in
 * ../draw/look-draw.test.mjs): a real DSH with the shipped sidebar row, its look sent through the locator as Fishball
 * sends it, and DSH's own sidebar in a real headless Chromium. The one stand-in is the instance (instance-fixture/: a
 * stopped child), so the row and its window exist without launching one.
 * - LOOK-LAYOUT-DT-01 (look x scheme x sidebar width): the tile is exactly the seat's size (16 px expanded, 18 px
 *   collapsed), rounded, on DSH's glyph seat, its glyph two thirds of it; surface and ink are the look's of the scheme DSH
 *   shows, the fish's eye the accent; black and white, and preset Blue against its own hex, included;
 * - LOOK-LAYOUT-DT-02 (state x scheme): a row at rest, hovered and selected paints exactly as without a look, the tile
 *   keeps its paint in each, and :root and body gain no property or attribute;
 * - LOOK-LAYOUT-DT-03 (light x scheme): unread adds the dot beside an unchanged tile, important also moves it; opening ends both;
 * - LOOK-LAYOUT-DT-04 (window x scheme): the window's header draws the tile at 18 px.
 * - LOOK-LAYOUT-ST-01: the row and its open window keep their name and tile while Fishball restarts.
 * - LOOK-LAYOUT-ST-02 (scheme and sidebar width): the page is refreshed. Until the snapshot stream
 *   answers (its request is held in the browser) the row and the open window's header hold an empty seat of
 *   the icon's size; then the look comes in, nothing moves, and no other icon was ever in the document. The page's own long timers run
 *   slower there, so its 5000 ms limit cannot end a wait this machine made long;
 * - LOOK-LAYOUT-ST-03: in real time the empty seats end after 5000 ms with the plain fish, in the same place, and the look
 *   still replaces it when the stream answers.
 * - LOOK-LAYOUT-ST-04: a stream refused (EventSource CLOSED) while the page loads, before the shell can hear it: the
 *   plain fish by the next refusal, no later than the limit.
 * All but the refresh changes live: one page load per row.
 * LOOK-LAYOUT-HOST needs no browser: the same DSH serves the row, its browser half and what Fishball sends.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName, caseTest, eachSdk } from '@dsh-instance/test-helpers/cases'
import { sleep } from '@dsh-instance/test-helpers/host-dsh'
import { FISH } from '../support/fish.mjs'
import { LOOK, SCHEMES, accentOf, assertAccent, assertPaint, drawn, lookOf, paintOf, preset } from '../support/looks.mjs'
import { CHROME, FIXTURE, NAV, PX, ROW_UI, TOOL } from './constants.mjs'
import { clickText, lookHost, noBrowser, openDsh } from './world.mjs'

const SEAT = Object.freeze({
  expanded: 16, collapsed: 18, header: 18, glyph: 2 / 3,
  collapse: 'Collapse sidebar',
  look: 'data-fishball-agent-look', accent: 'data-fishball-agent-accent', dot: '[data-fishball-dot]', darkHook: 'data-ds-dark-theme',
  /** The empty seat's limit, how much later than it a real page may draw, and the slow page's factor. */
  limitMs: 5000, lateMs: 1500, slower: 20,
  /** DSH's own row transitions, waited out before a measure. */
  paintMs: 400,
  /** How long a change may take to be drawn. */
  drawMs: 15000,
})
/** Whether `check()` becomes true in time. */
async function eventually(check, budgetMs = SEAT.drawMs) {
  for (const end = Date.now() + budgetMs; Date.now() < end; await sleep(CHROME.pollMs)) if (await check()) return true
  return false
}
const LOOKS = Object.freeze([
  ...[['rocket', 'violet'], ['fishball', 'magenta'], ['fishball', LOOK.black], ['fishball', LOOK.white], ['chat', LOOK.black], ['book', 'blue'], ['book', LOOK.blueHex], ['flask', LOOK.white]].map(([icon, color]) => preset(icon, color)),
  drawn(LOOK.custom),
])

/** Page-side: everything the rows assert about the first look tile under `root` (null without one). */
const TILE = `(root) => {
  const tile = root?.querySelector('[${SEAT.look}]')
  if (!tile) return null
  const box = (el) => { const b = el.getBoundingClientRect(); return { width: b.width, height: b.height, x: b.left + b.width / 2, y: b.top + b.height / 2 } }
  const s = getComputedStyle(tile)
  const svg = tile.querySelector('svg')
  const eye = tile.querySelector('path[d="${FISH.eye}"]')
  const shapes = [...svg.querySelectorAll('path, circle, rect, line, polyline, polygon')].filter((e) => e !== eye)
  return {
    look: tile.getAttribute('${SEAT.look}'), accent: tile.getAttribute('${SEAT.accent}'), box: box(tile), surface: s.backgroundColor, radius: parseFloat(s.borderTopLeftRadius) * (s.borderTopLeftRadius.endsWith('%') ? tile.offsetWidth / 100 : 1), opacity: s.opacity, animation: s.animationName,
    glyph: box(svg), inks: shapes.flatMap((e) => { const c = getComputedStyle(e); return [c.fill, c.stroke].filter((v) => v !== 'none') }), eye: eye && getComputedStyle(eye).fill,
  }
}`
/** Page-side: the sidebar row named `label`: its tile, its glyph seat, its own paint and its dots. */
const ROW = `(label) => {
  const button = [...document.querySelectorAll('nav button')].find((b) => b.getAttribute('aria-label') === label)
  if (!button) return null
  const b = button.getBoundingClientRect(), seat = button.firstElementChild.getBoundingClientRect()
  const paint = (el) => { const s = getComputedStyle(el); return { background: s.backgroundColor, image: s.backgroundImage, color: s.color, shadow: s.boxShadow, border: s.borderColor, weight: s.fontWeight } }
  const title = [...button.querySelectorAll('span')].find((e) => e.textContent === label && !e.children.length)
  return {
    at: { x: b.left + b.width / 2, y: b.top + b.height / 2 }, seat: { x: seat.left + seat.width / 2, y: seat.top + seat.height / 2 }, box: { width: b.width, height: b.height },
    selected: button.getAttribute('aria-current') === 'page', paint: { row: paint(button.parentElement), button: paint(button), title: title && paint(title) },
    dots: [...button.querySelectorAll('${SEAT.dot}')].map((d) => { const r = d.getBoundingClientRect(); return { width: r.width, height: r.height, background: getComputedStyle(d).backgroundColor } }),
    tile: (${TILE})(button),
  }
}`
/** Page-side: the open window's header (outside the sidebar) holding a look tile. */
const HEADER = `() => (${TILE})([...document.querySelectorAll('header')].find((h) => h.querySelector('[${SEAT.look}]') && !h.closest('nav')))`
/** Page-side: every custom property and attribute of :root and body. */
const PAGE_ROOT = `() => [document.documentElement, document.body].map((el) => ({
  attributes: [...el.attributes].map((a) => a.name + '=' + a.value).sort(),
  properties: [...el.computedStyleMap()].filter(([name]) => name.startsWith('--')).map(([name, value]) => name + ':' + value.join(' ')).sort(),
}))`

/** One painted tile against its look: size, roundness, glyph, surface, ink and the fish's eye. */
function assertTile(tile, look, size, scheme, why) {
  assert.ok(tile, why + ': no look tile')
  assert.deepEqual([tile.look, tile.accent], [look.icon, accentOf(look.color)], why)
  const near = (got, want, what) => assert.ok(Math.abs(got - want) <= PX.epsilon, why + ': ' + what + ' ' + got + ', want ' + want)
  for (const side of ['width', 'height']) { near(tile.box[side], size, 'tile ' + side); near(tile.glyph[side], size * SEAT.glyph, 'glyph ' + side) }
  for (const axis of ['x', 'y']) near(tile.glyph[axis], tile.box[axis], 'glyph centre ' + axis)
  assert.ok(tile.radius > 0 && tile.radius < size / 2, why + ': radius ' + tile.radius)
  assert.equal(tile.opacity, '1', why)
  const { surface, ink } = paintOf(look.color, scheme)
  assertPaint(tile.surface, surface, why + ': surface')
  assert.ok(tile.inks.length > 0, why + ': the glyph has no paint')
  for (const got of tile.inks) assertPaint(got, ink, why + ': ink')
  assert.equal(tile.eye !== null, look.icon === 'fishball', why + ': the fish\'s eye')
  if (tile.eye) assertAccent(tile.eye, look.color, why + ': the eye')
}

/** The page of a DSH in `scheme`, no look sent yet. `row()` and `header()` measure what it shows. */
async function lookPage(t, sdk, scheme) {
  const { host, call, child } = await lookHost(sdk)
  await call(TOOL.identity, { icon: null })
  const { tab, b } = await openDsh(t, host, scheme)
  await b.waitFor(tab, `Boolean((${ROW})(${JSON.stringify(FIXTURE.name)}))`, CHROME.loadMs, 'the Fishball row')
  assert.equal(await tab.evaluate(`document.body.hasAttribute('${SEAT.darkHook}')`), scheme === 'dark', 'harness: DSH did not follow ' + scheme)
  const row = () => tab.call(ROW, FIXTURE.name)
  const face = {
    tab, row, call, child,
    header: () => tab.call(HEADER),
    root: () => tab.call(PAGE_ROOT),
    /** Sends a look and waits for the row to state it (the paint is the oracle, read after). */
    async send(args) {
      await call(TOOL.identity, args)
      const { icon, color } = args.appearance
      assert.ok(await eventually(async () => { const { tile } = await row(); return tile?.look === icon && tile.accent === accentOf(color) }), 'the row never stated ' + icon + ' ' + color)
      await sleep(SEAT.paintMs)
    },
    async rest() { await tab.move(CHROME.away.x, CHROME.away.y); await sleep(SEAT.paintMs) },
    async hover() { const { at } = await row(); await tab.move(at.x, at.y); await sleep(SEAT.paintMs) },
    async open() {
      const { at } = await row()
      await tab.click(at.x, at.y)
      assert.ok(await eventually(async () => (await row()).selected), 'the window did not open')
      await sleep(SEAT.paintMs)
    },
    /** Another main view: the row is not the selected one. */
    async leave() {
      await tab.evaluate(clickText(NAV.elsewhere))
      assert.ok(await eventually(async () => !(await row()).selected), 'the row stayed selected')
    },
  }
  return face
}

function rowOf(sdk, id, part, title, fn) {
  test(caseName(sdk, id, part, title), { timeout: CHROME.testMs }, async (t) => {
    const reason = await noBrowser()
    if (reason) { t.skip(reason); return }
    await fn(t)
  })
}

eachSdk((sdk) => {
  caseTest(sdk, 'LOOK-LAYOUT-HOST', 'served', 'a real DSH loads the row: its routes answer, a look sent through the locator is in the snapshot stream, and the page is told to load its browser half', async () => {
    const { host, call } = await lookHost(sdk)
    const args = preset('rocket', 'violet')
    await call(TOOL.identity, args)
    const services = await host.get(ROW_UI.services)
    assert.deepEqual([services.status, services.json.ok, services.json.page], [200, true, true])
    const { json } = await host.post(ROW_UI.opened, {})
    assert.deepEqual(json.state.hosted, { url: null, name: FIXTURE.name })
    assert.deepEqual(json.state.identity.appearance, args.appearance)
    assert.ok((await host.get('/')).text.includes(ROW_UI.name), 'the page does not name the row\'s browser half')
  }, { timeout: CHROME.testMs })

  rowOf(sdk, 'LOOK-LAYOUT-ST-01', 'away and back', 'Fishball restarts with its window open → its row and header keep their name and tile', async (t) => {
    const [scheme] = SCHEMES
    const page = await lookPage(t, sdk, scheme)
    const args = drawn(LOOK.custom)
    await page.send(args)
    await page.open()
    for (const state of ['stopped', 'starting', 'stopped']) {
      await page.child(state)
      // Long enough for a changed frame to be drawn.
      await sleep(CHROME.settleMs)
      const row = await page.row()
      assert.ok(row, state + ': the row lost its name')
      assertTile(row.tile, args.appearance, SEAT.expanded, scheme, state + ', row')
      assertTile(await page.header(), args.appearance, SEAT.header, scheme, state + ', header')
    }
  })

  /** Page-side: the window's title (its header's first text) and the mark before it. */
  const TITLE = `const titleOf = (head) => [...(head?.querySelectorAll('*') ?? [])].find((e) => !e.children.length && e.textContent.trim())`
  /** Page-side, before the page's own scripts: every distinct mark the sidebar row and the header ever hold, as the DOM changes. */
  const RECORD = `(() => {
    ${TITLE}
    const marks = window.__fbtestMarks = { row: [], header: [] }, times = window.__fbtestTimes = { row: [], header: [] }
    const of = (root) => { const all = [root, ...root.querySelectorAll('*')], look = all.find((e) => e.hasAttribute('${SEAT.look}')); return look ? look.getAttribute('${SEAT.look}') : all.some((e) => e.matches('svg, path')) ? 'another icon' : 'empty' }
    const note = (key, root) => { if (!root) return; const mark = of(root); if (marks[key].at(-1) !== mark) { marks[key].push(mark); times[key].push(performance.now()) } }
    new MutationObserver(() => {
      note('row', document.querySelector('nav [data-fishball-mark]')?.closest('[data-slot-item]'))
      note('header', titleOf(document.querySelector('[data-fishball-embed] header'))?.previousElementSibling)
    }).observe(document, { childList: true, subtree: true, attributes: true })
  })()`
  /** Page-side: the row's and the header's seat (the empty one's own box, or the tile) and what stands beside each. */
  const SEATS = `() => {
    ${TITLE}
    const box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height } }
    const start = (el) => el ? { left: box(el).left, top: box(el).top } : null
    const slot = document.querySelector('nav [data-fishball-mark]')?.closest('[data-slot-item]')
    const head = document.querySelector('[data-fishball-embed] header')
    if (!slot || !head) return null
    /** The seat: the outermost boxed element of the mark. */
    const name = titleOf(head), mark = name.previousElementSibling
    const seatOf = (root) => [root, ...root.querySelectorAll('*')].find((e) => e.getBoundingClientRect().width > 0)
    const button = slot.closest('button'), title = [...button.querySelectorAll('span')].find((e) => e.textContent && !e.children.length)
    return {
      row: { seat: box(seatOf(slot)), button: box(button), title: start(title), background: getComputedStyle(seatOf(slot)).backgroundColor, icons: slot.querySelectorAll('svg, path').length },
      header: { seat: box(seatOf(mark)), box: box(head), title: start(name), icons: [mark, ...mark.querySelectorAll('*')].filter((e) => e.matches('svg, path')).length },
    }
  }`
  /** Page-side: the page's timers of a second and more take `SEAT.slower` times as long. */
  const SLOW = `(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...args) => real(fn, ms >= 1000 ? ms * ${SEAT.slower} : ms, ...args) })()`
  const EVENTS = '*' + ROW_UI.events + '*'
  /** Fishball sent `args`; the page is refreshed with its stream held (or `refused`), its window open: {tab, answer()}. */
  async function refreshed(page, args, { collapsed = false, scripts = [], refused = false } = {}) {
    await page.send(args)
    const { tab } = page
    for (const script of [...scripts, RECORD]) await tab.beforeLoad(script)
    if (refused) await tab.block([EVENTS])
    const answer = refused ? () => tab.block([]) : await tab.hold(EVENTS)
    await tab.navigate(await tab.evaluate('location.href'))
    assert.ok(await eventually(() => tab.evaluate(`Boolean(window.__fbtestMarks && document.querySelector('nav [data-fishball-mark]'))`).catch(() => false)), 'no hosted row after the refresh')
    if (collapsed) {
      await tab.evaluate(`[...document.querySelectorAll('button')].find((e) => e.getAttribute('aria-label') === '${SEAT.collapse}')?.click()`)
      await sleep(CHROME.settleMs)
    }
    await tab.evaluate(`document.querySelector('nav [data-fishball-mark]').closest('button').click()`)
    assert.ok(await eventually(() => tab.call(SEATS)), 'no hosted window header')
    await sleep(CHROME.settleMs)
    return { tab, answer }
  }
  /** The row and the header, seat and neighbours, are where they were. */
  function assertUnmoved(now, before, why) {
    assert.deepEqual([now.row.seat, now.row.button, now.row.title], [before.row.seat, before.row.button, before.row.title], why + ': the row moved')
    assert.deepEqual([now.header.seat, now.header.box, now.header.title], [before.header.seat, before.header.box, before.header.title], why + ': the header moved')
  }
  for (const [scheme, collapsed] of [['light', false], ['dark', true]]) {
    const size = collapsed ? SEAT.collapsed : SEAT.expanded
    rowOf(sdk, 'LOOK-LAYOUT-ST-02', scheme + ', ' + size + 'px', `${scheme}, sidebar ${collapsed ? 'collapsed' : 'expanded'}: the page refreshed, the stream not answering yet → empty seats of ${size} px (row) and ${SEAT.header} px (header) → it answers → the look in the same place; no other icon at any time`, async (t) => {
      const page = await lookPage(t, sdk, scheme)
      const args = preset('rocket', 'violet')
      const { tab, answer } = await refreshed(page, args, { collapsed, scripts: [SLOW] })
      const waiting = await tab.call(SEATS)
      assert.deepEqual([waiting.row.icons, waiting.header.icons], [0, 0], 'an icon before the first snapshot')
      assert.equal(waiting.row.background, 'rgba(0, 0, 0, 0)', 'the empty seat is painted')
      for (const [what, seat, want] of [['row', waiting.row.seat, size], ['header', waiting.header.seat, SEAT.header]]) assert.deepEqual([seat.width, seat.height], [want, want], what + ': the empty seat')
      await answer()
      assert.ok(await eventually(async () => (await tab.evaluate('window.__fbtestMarks')).header.length > 1), 'the stream never came back')
      await sleep(CHROME.settleMs)
      const now = await tab.call(SEATS)
      assertUnmoved(now, waiting, 'the look')
      assertTile((await page.row()).tile, args.appearance, size, scheme, 'row')
      assertTile(await page.header(), args.appearance, SEAT.header, scheme, 'header')
      assert.deepEqual(await tab.evaluate('window.__fbtestMarks'), { row: ['empty', 'rocket'], header: ['empty', 'rocket'] }, 'every mark in the document')
    })
  }

  rowOf(sdk, 'LOOK-LAYOUT-ST-03', 'the limit', `the page refreshed, the stream hanging: the empty seats become the plain fish ${SEAT.limitMs} ms after the page began to wait, in the same place; the stream answers → the look`, async (t) => {
    const [scheme] = SCHEMES
    const page = await lookPage(t, sdk, scheme)
    const args = preset('rocket', 'violet')
    const { tab, answer } = await refreshed(page, args)
    const waiting = await tab.call(SEATS)
    assert.deepEqual([waiting.row.icons, waiting.header.icons], [0, 0], 'harness: the limit passed before the first measure')
    const marks = () => tab.evaluate('window.__fbtestMarks')
    assert.ok(await eventually(async () => { const m = await marks(); return m.row.length > 1 && m.header.length > 1 }), 'the empty seat never ended')
    assert.deepEqual(await marks(), { row: ['empty', 'another icon'], header: ['empty', 'another icon'] })
    const fish = `(sel) => [...document.querySelectorAll(sel + ' path')].some((p) => p.getAttribute('d') === '${FISH.body}')`
    for (const place of ['nav [data-slot-item]', '[data-fishball-embed] header']) assert.equal(await tab.call(fish, place), true, place + ': not the plain fish')
    // The wait began after the document (0) and before the row's first empty seat was seen.
    const [emptyAt, fishAt] = (await tab.evaluate('window.__fbtestTimes')).row
    assert.ok(fishAt >= SEAT.limitMs && fishAt - emptyAt <= SEAT.limitMs + SEAT.lateMs, `empty at ${emptyAt} ms, the fish at ${fishAt} ms`)
    assertUnmoved(await tab.call(SEATS), waiting, 'the fish')
    await answer()
    assert.ok(await eventually(async () => (await marks()).header.length > 2), 'the stream never came back')
    await sleep(CHROME.settleMs)
    assertUnmoved(await tab.call(SEATS), waiting, 'the look')
    assertTile((await page.row()).tile, args.appearance, SEAT.expanded, scheme, 'row')
    assertTile(await page.header(), args.appearance, SEAT.header, scheme, 'header')
  })

  rowOf(sdk, 'LOOK-LAYOUT-ST-04', 'refused', 'the page refreshed, the stream refused (EventSource CLOSED) → the plain fish in the row no later than the limit; the stream answers later → the look', async (t) => {
    const page = await lookPage(t, sdk, SCHEMES[0])
    const args = preset('rocket', 'violet')
    const { tab, answer } = await refreshed(page, args, { refused: true })
    assert.ok(await eventually(async () => (await tab.evaluate('window.__fbtestMarks')).row.includes('another icon')), 'the empty seat never ended')
    const { row: marks } = await tab.evaluate('window.__fbtestMarks'), { row: times } = await tab.evaluate('window.__fbtestTimes')
    const at = marks.indexOf('another icon')
    assert.ok(at >= 0 && times[at] - times[0] <= SEAT.limitMs + SEAT.lateMs, `the row's marks ${JSON.stringify(marks)} at ${times.map(Math.round)} ms`)
    await answer()
    assert.ok(await eventually(async () => (await page.row())?.tile?.look === args.appearance.icon), 'the look never came')
  })

  for (const scheme of SCHEMES) {
    rowOf(sdk, 'LOOK-LAYOUT-DT-01', scheme, scheme + ': ' + LOOKS.length + ' looks on the row, sidebar expanded (16 px) and collapsed (18 px): size, seat, glyph, surface, ink and eye', async (t) => {
      const page = await lookPage(t, sdk, scheme)
      const everyLook = async (size) => {
        for (const args of LOOKS) {
          await page.send(args)
          const { icon, color } = args.appearance
          const row = await page.row()
          const why = [scheme, size + 'px', icon, color].join(' ')
          assertTile(row.tile, args.appearance, size, scheme, why)
          for (const axis of ['x', 'y']) assert.ok(Math.abs(row.tile.box[axis] - row.seat[axis]) <= PX.epsilon, why + ': off DSH\'s glyph seat on ' + axis)
        }
      }
      await everyLook(SEAT.expanded)
      await page.tab.evaluate(`[...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === '${SEAT.collapse}').click()`)
      await sleep(CHROME.settleMs)
      await everyLook(SEAT.collapsed)
    })

    rowOf(sdk, 'LOOK-LAYOUT-DT-02', scheme, scheme + ': rest, hover and selected rows paint as without a look; the tile keeps its paint; nothing on :root or body', async (t) => {
      const page = await lookPage(t, sdk, scheme)
      const look = lookOf('fishball', LOOK.custom)
      /** {state: row}; it ends selected, with the pointer away. */
      const states = async () => {
        await page.leave()
        await page.rest()
        const rest = await page.row()
        await page.hover()
        const hover = await page.row()
        await page.open()
        await page.rest()
        return { rest, hover, selected: await page.row() }
      }
      const plain = await states()
      const rootBefore = await page.root()
      for (const state of ['hover', 'selected']) assert.notDeepEqual(plain[state].paint, plain.rest.paint, 'harness: ' + state + ' paints as rest')
      assert.equal(plain.rest.tile, null)
      await page.send(preset(look.icon, look.color))
      assert.deepEqual(await page.root(), rootBefore, 'a look changed :root or body')
      const looked = await states()
      for (const state of Object.keys(plain)) {
        assert.deepEqual([looked[state].paint, looked[state].box], [plain[state].paint, plain[state].box], state + ': the row itself changed')
        assertTile(looked[state].tile, look, SEAT.expanded, scheme, scheme + ' ' + state)
      }
    })

    rowOf(sdk, 'LOOK-LAYOUT-DT-03', scheme, scheme + ': signal → a visible dot on the row, the tile unchanged; important → the tile also moves; the window opened → neither', async (t) => {
      const page = await lookPage(t, sdk, scheme)
      const look = lookOf('rocket', 'leaf')
      await page.send(preset(look.icon, look.color))
      const expect = async (dots, moving, what) => {
        assert.ok(await eventually(async () => { const r = await page.row(); return r.dots.length === dots && (r.tile.animation !== 'none') === moving }), what + ': ' + JSON.stringify(await page.row()))
        const { tile, dots: seen } = await page.row()
        // A moving tile's bounding box turns with it; its paint does not.
        if (moving) assertPaint(tile.surface, paintOf(look.color, scheme).surface, what)
        else assertTile(tile, look, SEAT.expanded, scheme, scheme + ' ' + what)
        for (const dot of seen) assert.ok(dot.width > 0 && dot.height > 0 && dot.background !== 'rgba(0, 0, 0, 0)', what + ': an invisible dot ' + JSON.stringify(dot))
      }
      await expect(0, false, 'nothing')
      await page.call(TOOL.signal, { important: false })
      await expect(1, false, 'signal')
      await page.call(TOOL.signal, { important: true })
      await expect(1, true, 'important')
      await page.open()
      await expect(0, false, 'opened')
    })

    rowOf(sdk, 'LOOK-LAYOUT-DT-04', scheme, scheme + ': the window\'s header draws the tile at 18 px, followed live', async (t) => {
      const page = await lookPage(t, sdk, scheme)
      await page.send(drawn(LOOK.black))
      await page.open()
      for (const args of [drawn(LOOK.black), preset('fishball', 'coral'), preset('wrench', LOOK.white)]) {
        await page.send(args)
        assertTile(await page.header(), args.appearance, SEAT.header, scheme, [scheme, 'header', args.appearance.icon].join(' '))
      }
    })
  }
})
