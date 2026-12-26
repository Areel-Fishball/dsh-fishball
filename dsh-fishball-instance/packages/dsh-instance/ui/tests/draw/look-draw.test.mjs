/**
 * The connected look in the sidebar (docs/design/connected-look; lead, 2026-12-23), from the requirements:
 * - when Fishball stated an appearance, FishballIcon draws one tile carrying data-fishball-agent-look="<icon>" and
 *   data-fishball-agent-accent="<#rrggbb>" on the sidebar row and in the window's header. On the sidebar it keeps the
 *   mark hook, the important wag, the light's dot and the label;
 * - the no-instance hint and its header stay the generic fish; before the first snapshot an empty seat
 *   (look-first-cases.mjs); while the page has no further frame or the child is down the last look stays; an older
 *   Fishball's icon is drawn as before (no look hooks);
 * - the page re-checks what it reads: an appearance that is no record draws the plain fish, an unknown icon fishball, an
 *   unknown colour magenta, malformed geometry fishball in its colour; received text never reaches markup or CSS.
 * Techniques: decision tables (seat x look; look x light), EP (icons, colours, tampered snapshots), state transitions
 * (LOOK-DRAW-ST-*). Level: integration (world.mjs). Sizes and computed colours need a layout engine:
 * ../layout/look-layout.test.mjs.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { caseName, eachSdk } from '@dsh-instance/test-helpers/cases'
import { FISH } from '../support/fish.mjs'
import { uncoerced, uncoercedColors } from '../support/icons.mjs'
import { INVALID_COLOR_VALUES, INVALID_ICON_KEYS, LOOK, NOT_OBJECTS, accentOf, lookOf, preset, uncoercedLooks } from '../support/looks.mjs'
import { fakeTimers } from '../support/clocks.mjs'
import { hostedRows, labelOf, mountMain, openThenLoseInstance, world } from './cases.mjs'
import { ATTR, CHILD, ROUTE, TOOL, WAIT } from './constants.mjs'
import { BAD_ICONS, DRAWN, SEATS, assertNothingHostile, glyphNodes, iconOf, json, mountSeat, seatNodes, setIcon, setIdentity, tamperedPage } from './drawn-icon-support.mjs'
import { registerLookFirstCases } from './look-first-cases.mjs'
import { HOOK, drawnLook, shows } from './look-support.mjs'
import { attrOf, byTag, subtreeOf, withAttr } from './world.mjs'

const draw = (sdk, id, part, title, fn) => test(caseName(sdk, id, part, title), { timeout: WAIT.testMs }, fn)
const classesOf = (node) => String(node?.props.className ?? '').split(/\s+/)

/** A world with one seat mounted: `expect(look, what)` reads it. */
async function hostedSeat(t, sdk, seat, { page: pageOptions } = {}) {
  const { w, page } = await world(t, sdk, { page: pageOptions })
  const view = await mountSeat(page, seat)
  return { w, page, view, expect: (look, what) => shows(page, () => seatNodes(view, seat), look, seat + ', ' + what) }
}

export function registerLookDrawCases(sdk) {
  // ================================================================ DT: the look a seat draws
  for (const seat of SEATS) {
    draw(sdk, 'LOOK-DRAW-DT-01', 'hosted ' + seat + ': its own look', `the ${seat}: nothing stated → the plain fish; a look → the rocket tile`, async (t) => {
      const s = await hostedSeat(t, sdk, seat)
      await s.expect(null, 'nothing stated yet')
      setIdentity(s.w, preset('rocket', 'violet'))
      await s.expect(lookOf('rocket', 'violet'), 'its own look')
      assert.deepEqual(s.page.errors, [])
    })
  }
  draw(sdk, 'LOOK-DRAW-DT-02', 'look x light', 'the hosted row as a tile: nothing → no dot, no wag; signal(false) → the dot; signal(true) → the dot and the wag; opened → neither; always the mark hook and the unchanged label', async (t) => {
    const s = await hostedSeat(t, sdk, 'fish')
    const label = () => labelOf(hostedRows(s.page)[0])
    const before = label()
    setIdentity(s.w, preset('flag', 'leaf'))
    const state = async (light, dots, wag, what) => {
      assert.ok(await s.page.waitFor(() => attrOf(withAttr(s.view.tree(), ATTR.fishLight)[0], ATTR.fishLight) === light), what + ': the light')
      const tile = await s.expect(lookOf('flag', 'leaf'), what)
      const [mark, ...more] = withAttr(s.view.tree(), ATTR.fishMark)
      assert.equal(more.length, 0, what + ': several marks')
      assert.equal(mark, tile, what + ': the tile is not the mark')
      assert.ok(await s.page.waitFor(() => classesOf(withAttr(s.view.tree(), ATTR.fishMark)[0]).includes(HOOK.wag) === wag), what + ': wag')
      assert.equal(withAttr(s.view.tree(), HOOK.dot).length, dots, what + ': dots')
      assert.equal(label(), before, what + ': the label')
    }
    await state(ATTR.off, 0, false, 'nothing')
    await s.w.call(TOOL.signal, { important: false })
    await state(ATTR.on, 1, false, 'signal')
    await s.w.call(TOOL.signal, { important: true })
    await state(ATTR.on, 1, true, 'important')
    await (await mountMain(s.page)).unmount()
    await state(ATTR.off, 0, false, 'opened')
  })

  // ================================================================ EP: every icon and colour
  for (const seat of SEATS) {
    draw(sdk, 'LOOK-DRAW-EP-01', seat, `the ${seat} follows each of the nine icons and each colour (presets, a custom hex, black, white) live; the nine glyphs all differ`, async (t) => {
      const s = await hostedSeat(t, sdk, seat)
      const glyphs = new Map()
      for (const icon of [...LOOK.icons, LOOK.drawing]) {
        setIdentity(s.w, icon === LOOK.drawing ? drawnLook('coral') : preset(icon, 'coral'))
        const tile = await s.expect(lookOf(icon, 'coral'), icon)
        glyphs.set(json(subtreeOf(tile).filter((n) => n.props?.d ?? n.props?.r ?? n.props?.points ?? n.props?.width).map((n) => [n.tag, n.props.d, n.props.points, n.props.x])), icon)
      }
      assert.equal(glyphs.size, LOOK.icons.length + 1, 'two icons draw the same: ' + json([...glyphs.values()]))
      for (const color of [...Object.keys(LOOK.colors), LOOK.custom, LOOK.black, LOOK.white]) {
        setIdentity(s.w, preset('fishball', color))
        await s.expect(lookOf('fishball', color), color)
      }
      assertNothingHostile(s.page)
      assert.deepEqual(s.page.errors, [])
    })
  }

  // ================================================================ ST
  for (const seat of SEATS) {
    draw(sdk, 'LOOK-DRAW-ST-01', seat, `the ${seat}: fish → preset → recoloured → drawing → recoloured at its revision → an older Fishball's blue drawing (its palette tile, no look hooks) → its uncoloured one → null: the fish`, async (t) => {
      const s = await hostedSeat(t, sdk, seat)
      await s.expect(null, 'fish')
      for (const args of [preset('chat', 'amber'), preset('chat', LOOK.black), drawnLook('mint', 1), drawnLook(LOOK.white, 1)]) {
        setIdentity(s.w, args)
        const tile = await s.expect(args.appearance, json(args.appearance))
        assert.equal(attrOf(tile, HOOK.legacy), undefined, 'the older drawing hook on a look tile')
      }
      for (const icon of [iconOf({ revision: 1 }), iconOf({ revision: 2, iconColor: null })]) {
        setIcon(s.w, icon)
        const nodes = () => seatNodes(s.view, seat)
        const looks = () => nodes().filter((n) => n.props?.[HOOK.look] !== undefined).length
        assert.ok(await s.page.waitFor(() => looks() === 0 && glyphNodes(nodes()).length > 0), 'the older drawing: looks ' + looks())
        assert.ok(nodes().some((n) => n.props?.[HOOK.legacy] !== undefined), 'the older drawing lost ' + HOOK.legacy)
      }
      setIcon(s.w, null)
      await s.expect(null, 'cleared')
    })
  }
  draw(sdk, 'LOOK-DRAW-ST-04', 'no instance', 'a cached look, the window open, the instance goes → the hint view and its header are the generic fish', async (t) => {
    const { w, page } = await world(t, sdk)
    setIdentity(w, preset('rocket', 'violet'))
    const view = await openThenLoseInstance(page, w)
    assert.deepEqual(withAttr(view.tree(), HOOK.look), [], 'a look in the no-instance view')
    assert.ok(byTag(view.tree(), 'path').some((n) => n.props.d === FISH.body), 'no generic fish')
  })
  for (const seat of SEATS) {
    draw(sdk, 'LOOK-DRAW-ST-05', 'offline, ' + seat, `the ${seat}: the child stops and comes back → the last look throughout`, async (t) => {
      const s = await hostedSeat(t, sdk, seat)
      setIdentity(s.w, drawnLook('leaf'))
      await s.expect(lookOf(LOOK.drawing, 'leaf'), 'ready')
      for (const status of [CHILD.notReady[0], CHILD.ready]) {
        s.w.child.set(status)
        await s.page.settle()
        await s.expect(lookOf(LOOK.drawing, 'leaf'), status.state)
      }
    })
  }
  // The page has no frame: the tab is hidden, or the stream dropped (its retry pending) or closed.
  const NO_FRAME = [
    ['hidden tab', () => ({}), (page) => { page.setHidden(true); return () => page.setHidden(false) }],
    ['stream dropped', () => ({ timers: fakeTimers() }), async (page, { timers }) => {
      await page.streams.find((s) => new URL(s.url).pathname === ROUTE.events && !s.closed).loseConnection()
      return () => { for (const ms of new Set(timers.delays())) timers.fire(ms) }
    }],
    ['stream closed for good', () => ({ timers: fakeTimers() }), (page, { timers }) => {
      const source = page.streams.find((s) => new URL(s.url).pathname === ROUTE.events && !s.closed)
      source.close()
      source.deliver('error', {})
      return () => { for (const ms of new Set(timers.delays())) timers.fire(ms) }
    }],
  ]
  for (const [label, optionsOf, stop] of NO_FRAME) {
    const [before, after] = [lookOf('rocket', 'violet'), lookOf('flask', 'coral')]
    draw(sdk, 'LOOK-DRAW-ST-06', label + ', hosted', label + ': the row and the header keep the last look while Fishball changes it; the next frame draws the new one', async (t) => {
      const options = optionsOf()
      const { w, page } = await world(t, sdk, { page: options })
      const views = [await mountSeat(page, 'fish'), await mountSeat(page, 'header')]
      const all = async (look, what) => { for (const [i, seat] of SEATS.entries()) await shows(page, () => seatNodes(views[i], seat), look, seat + ', ' + what) }
      setIdentity(w, preset(before.icon, before.color))
      await all(before, 'framed')
      const resume = await stop(page, options)
      setIdentity(w, preset(after.icon, after.color))
      await page.settle()
      await all(before, label)
      await resume()
      await all(after, 'framed again')
    })
  }

  // ================================================================ EP: snapshots the host never publishes
  const GOOD = lookOf('book', 'blue')
  const text = (list, except = []) => list.filter(([, value]) => !except.includes(value))
  const valuesDrawn = (base) => uncoerced(base).filter(([label]) => !label.startsWith('revision as '))
  /** [label, the appearance, the icon, what is drawn (null: the plain fish)]. */
  const TAMPERED = [
    ...NOT_OBJECTS.map(([label, value]) => ['appearance ' + label, value, undefined, null]),
    ...INVALID_ICON_KEYS.map(([label, icon]) => ['icon ' + label, lookOf(icon, 'violet'), undefined, lookOf(LOOK.fallback.icon, 'violet')]),
    // A three-digit hex is a colour a Fishball's own settings accept; whether the page reads one is not stated.
    ...text(INVALID_COLOR_VALUES, ['#0af']).map(([label, color]) => ['color ' + label, lookOf('rocket', color), undefined, lookOf('rocket', LOOK.fallback.color)]),
    // Values of another type that convert to a valid one (lead, 2026-12-23). Not the revision: the shell never uses it.
    ...uncoercedLooks().map(([label, { appearance }]) => [label, appearance, undefined, lookOf(label.startsWith('appearance.icon') ? LOOK.fallback.icon : 'rocket', label.startsWith('appearance.icon') ? 'violet' : LOOK.fallback.color)]),
    ...valuesDrawn({ revision: 1, iconColor: null }).map(([label, icon]) => ['a drawing with ' + label, lookOf(LOOK.drawing, 'violet'), icon, lookOf(LOOK.fallback.icon, 'violet')]),
    ...valuesDrawn({ revision: 1 }).map(([label, icon]) => ['an older Fishball\'s icon with ' + label, undefined, icon, null]),
    // As an unknown colour text, a drawing's own iconColor of another type is no colour; a look never uses it.
    ...uncoercedColors().map(([label, iconColor]) => ['a drawing whose iconColor is ' + label, lookOf(LOOK.drawing, 'violet'), iconOf({ iconColor }), lookOf(LOOK.drawing, 'violet')]),
    ['neither known', lookOf(DRAWN.marker, 'url(' + DRAWN.marker + ')'), undefined, LOOK.fallback],
    ['a drawing without geometry', lookOf(LOOK.drawing, 'violet'), undefined, lookOf(LOOK.fallback.icon, 'violet')],
    ...BAD_ICONS.map(([label, icon]) => ['a drawing with ' + label, lookOf(LOOK.drawing, 'violet'), icon, lookOf(LOOK.fallback.icon, 'violet')]),
  ]
  /** Snapshots per page: the React shim takes a page of more than 200 renders for a render loop. */
  const PER_PAGE = 60
  for (const seat of SEATS) {
    draw(sdk, 'LOOK-DRAW-EP-02', seat, `the ${seat}: ${TAMPERED.length} tampered snapshots, each after a good one → the plain fish or the stated fallback; nothing hostile in markup or CSS, no error, and the next good look is drawn`, async (t) => {
      let s, now
      const tamper = (state) => ({ ...state, identity: now })
      const publish = (identity) => { now = identity; s.w.child.notify() }
      for (const [i, [label, appearance, icon, want]] of TAMPERED.entries()) {
        if (i % PER_PAGE === 0) s = await hostedSeat(t, sdk, seat, { page: tamperedPage(tamper) })
        publish({ icon: null, appearance: GOOD })
        await s.expect(GOOD, 'before ' + label)
        publish({ icon, appearance })
        await s.expect(want, label)
        assertNothingHostile(s.page)
        assert.deepEqual(s.page.errors, [], label)
      }
    })
  }
  for (const [label, identity] of [['null', null], ['text', DRAWN.marker], ['a list', []], ['missing', undefined]]) {
    draw(sdk, 'LOOK-DRAW-EP-03', 'identity ' + label, 'the snapshot\'s identity ' + label + ' → the plain fish on the row and in the header; no error', async (t) => {
      for (const seat of SEATS) {
        const s = await hostedSeat(t, sdk, seat, { page: tamperedPage((state) => ({ ...state, identity })) })
        await s.expect(null, label)
        assertNothingHostile(s.page)
        assert.deepEqual(s.page.errors, [])
      }
    })
  }
}

eachSdk((version) => {
  registerLookDrawCases(version)
  registerLookFirstCases(version)
})
