/**
 * How everything in the guide gets to its place (client.guide-motion.js over ./stage.mjs, no browser): the fish, the school, the small fish, the copies
 * and the models, by the transforms and opacities that are written. Techniques: ST (from each page to another, a change in the middle, held and let go, hidden
 * and shown, leaving, closed), EP (what the pointer does on each page, what the fish looks at, the signs), DT (reduced motion: from when on; the picture in the
 * sidebar there or not), BVA (the pieces of the small fish, the time of the note). Where the places are is ./scene.mjs's.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { LANGS, MOTION } from './constants.mjs'
import { createStagePage, numbersOf } from './stage.mjs'
import { guideWords } from './world.mjs'

const { frameMs, endMs, longMs } = MOTION
const PAGE = Object.freeze({ agents: 0, model: 1, dsh: 2, say: 3 })
const FOUND = Object.freeze(['claude', 'codex', 'fbtest-other'])
const JOINED = Object.freeze(['codex', 'claude'])
const MODELS = Object.freeze(['m1', 'm2', 'm3'])
/** The scenes of the guide, as its pages tell them. */
const SCENES = Object.freeze({
  around: { page: PAGE.agents, school: 'around' }, installing: { page: PAGE.agents, school: 'busy' }, choose: { page: PAGE.agents, school: 'choose', found: FOUND }, joined: { page: PAGE.agents, school: 'choose', found: FOUND, joined: JOINED },
  model: { page: PAGE.model, school: 'choose', found: FOUND, joined: JOINED, pellets: MODELS }, testing: { page: PAGE.model, school: 'choose', found: FOUND, joined: JOINED, pellets: MODELS, hold: 'm2', sign: { who: 'fish', what: 'ring' } },
  form: { page: PAGE.model, school: 'choose', found: FOUND, joined: JOINED, form: true, pellets: MODELS },
  building: { page: PAGE.dsh, school: 'choose', found: FOUND, joined: JOINED, kid: 'here', pieces: 2, watches: true }, ready: { page: PAGE.dsh, school: 'choose', found: FOUND, joined: JOINED, kid: 'here', pieces: 4, copied: true }, existing: { page: PAGE.dsh, school: 'choose', found: FOUND, joined: JOINED, kid: 'edge', pieces: 4 },
  say: { page: PAGE.say, school: 'choose', found: FOUND, joined: JOINED, kid: 'here', pieces: 4 },
})
const sceneOf = (page, name) => ({ known: page.kit.KNOWN, found: [], joined: [], pellets: [], ...SCENES[name] })
const sizeOf = ({ sea: { box } }) => [box.width, box.height]
/** A page that stands in the scene `name` since long. */
function pageAt(name, options) {
  const page = createStagePage(options)
  return page.show(sceneOf(page, name)).pass(endMs)
}
const away = (one, [x, y]) => Math.hypot(one.x - x, one.y - y)
/** Everything that has a place: `[name, where it is, its place, how far it may be from there]`. */
function placed(page, at, still = false) {
  const places = page.kit.SCENE.place({ kid: 'away', pieces: 0, ...at }, ...sizeOf(page))
  const bodies = [['tile', places.tiles], ['copy', places.copies], ['pellet', places.pellets]].flatMap(([kind, all]) => Object.entries(all).filter(([id]) => page.nodes.has(`${kind}:${id}`)).map(([id, to]) => [`${kind} ${id}`, page.at(kind, id), to, still ? MOTION.still : MOTION.school]))
  return [['fish', page.swims(), [...places.fish, 1], still ? MOTION.still : MOTION.fish], ['kid', page.swims(page.kid), places.kid, still ? MOTION.still : MOTION.fish], ...bodies]
}
/** What is not at its place; where something cannot be seen it does not matter where it is. */
const misplaced = (page, at, still) => placed(page, at, still).filter(([name, one, to, by]) => Math.abs(one.o - to[3]) > 0.02 || (to[3] > 0 && (away(one, to) > by || Math.abs(one.k - to[2]) > 0.02 * Math.max(1, to[2]) || Math.abs(one.turn) > (name === 'fish' && at.school === 'busy' && !still ? MOTION.wag : by))))
  .map(([name, { x, y, k, turn, o }, to]) => `${name}: ${[x, y, k, o, turn]}, not ${to}`)
const assertPlaced = (page, name, still) => assert.deepEqual(misplaced(page, sceneOf(page, name), still), [])
/** Every frame of `ms`, as `look()` sees it. */
function frames(page, ms, look) {
  const all = []
  for (let gone = 0; gone < ms; gone += frameMs) { page.pass(frameMs); all.push(look(page)) }
  return all
}
const everyone = (page) => new Map([['fish', page.swims()], ['kid', page.swims(page.kid)], ...[...page.nodes.keys()].map((key) => [key, page.at(...key.split(':'))])])
/** What jumps while it can be seen, in frames of `everyone`. */
const jumps = (seen) => seen.slice(1).flatMap((now, n) => [...now].filter(([name, one]) => { const was = seen[n].get(name); return was !== undefined && was.o > 0.05 && one.o > 0.05 && away(one, [was.x, was.y]) > MOTION.jump }).map(([name]) => `${name} in frame ${n}`))

/** A point of the fish's drawing in the scene, as its transform puts it there. */
function drawnAt(node, [px, py]) {
  const { translate: [x, y], rotate: [turn], scale: [k] } = numbersOf(node.getAttribute('transform').replace(/ translate\([^)]*\)$/, ''))
  const [a, b, angle] = [(px - MOTION.pivot[0]) * k, (py - MOTION.pivot[1]) * k, turn * Math.PI / 180]
  return [x + a * Math.cos(angle) - b * Math.sin(angle), y + a * Math.sin(angle) + b * Math.cos(angle)]
}
/** The light: how clear it is, and the two points at which it starts, turned as the page turns it. */
function lightOf({ tail }) {
  const points = tail.getAttribute('d').match(/-?[\d.]+ -?[\d.]+/g).map((pair) => pair.split(' ').map(Number))
  const [turn = 0, cx = 0, cy = 0] = numbersOf(tail.getAttribute('transform')).rotate ?? []
  const angle = turn * Math.PI / 180
  const turned = ([x, y]) => [cx + (x - cx) * Math.cos(angle) - (y - cy) * Math.sin(angle), cy + (x - cx) * Math.sin(angle) + (y - cy) * Math.cos(angle)]
  return { o: Number(tail.style.opacity), starts: [points[0], points.at(-1)].map(turned) }
}
/** Whether the fish's smile stands upright, however the fish is turned. */
const upright = (page) => Math.abs(numbersOf(page.fish.children[1].children[1].getAttribute('transform')).rotate[0] + 45 + page.swims().turn) < 0.1
/** The eye of a fish: where it is from its own place, as one sees it, and whether it smiles. */
function eyeOf(eye) {
  const [gx = 0, gy = 0] = numbersOf(eye.getAttribute('transform')).translate ?? []
  const [square, smile] = eye.children.map((node) => Number(node.getAttribute('opacity') ?? 1))
  assert.equal(square + smile, 1, 'the eye is a square or a smile')
  return { x: (gx - gy) * Math.SQRT1_2, y: (gx + gy) * Math.SQRT1_2, smiles: smile === 1 }
}
const ownEye = ({ fish }) => eyeOf(fish.children[1])
const kidsEye = ({ kid }) => eyeOf(kid.children[3])
/** The sign over a fish: '' | 'ring' | 'cross', and where it is. */
function signOf({ sign }) {
  if (Number(sign.getAttribute('opacity')) === 0) return { what: '' }
  const { translate: [x, y], rotate: [turn] } = numbersOf(sign.getAttribute('transform'))
  const d = sign.getAttribute('d')
  return { what: /A/.test(d) ? 'ring' : (d.match(/M/g).length === 2 && d.match(/L/g).length === 2 ? 'cross' : d), x, y, turn }
}
/** The pointer goes through the whole school in a third of a second, from the back to the front. */
function sweep(page, at) {
  const { tiles } = page.kit.SCENE.place({ kid: 'away', pieces: 0, ...at }, ...sizeOf(page))
  const shown = Object.values(tiles).filter(([, , , o]) => o > 0.3)
  const [from, to, y] = [Math.min(...shown.map(([x]) => x)) - 60, Math.max(...shown.map(([x]) => x)) + 60, shown.reduce((sum, [, one]) => sum + one, 0) / shown.length + 15]
  const { left, top } = page.sea.box
  return (n, all) => page.point(left + from + (to - from) * n / all, top + y)
}
const SWEEP = 20
const shownTiles = (page) => [...page.nodes.keys()].filter((key) => key.startsWith('tile:') && page.at(...key.split(':')).o > 0.05).map((key) => key.slice(5))

export function registerMotionCases() {
  for (const [part, calm] of [['', false], ['reduced motion', true]]) {
    caseTest('GUIDE-MOTION-ST-01', 'first paint' + (calm ? ', ' + part : ''), 'the page says where all are before its size is known, then the size comes → in the first frame everything stands at its place; nothing flies in from a corner', () => {
      const page = createStagePage({ sized: false, calm })
      page.show(sceneOf(page, 'choose'))
      assert.equal(page.drawn(), 0)
      page.resize({})
      page.pass(frameMs)
      assertPlaced(page, 'choose', calm)
    })
  }
  for (const [from, ...way] of [
    ['around', 'installing', 'choose', 'joined', 'model', 'testing', 'model', 'building', 'ready', 'say'], ['say', 'ready', 'model', 'joined'], ['around', 'form', 'model', 'say', 'around'], ['model', 'existing', 'ready', 'existing', 'building'],
  ]) {
    caseTest('GUIDE-MOTION-ST-02', [from, ...way].join(', '), 'from one page to the next and back → everything that is seen ends at its place in its size, and what does not belong there is gone; nothing jumps', () => {
      const page = pageAt(from)
      assertPlaced(page, from)
      for (const name of way) {
        page.show(sceneOf(page, name))
        const seen = frames(page, endMs, everyone)
        assert.deepEqual(jumps(seen), [], name)
        assertPlaced(page, name)
      }
    })
  }
  caseTest('GUIDE-MOTION-ST-03', 'in the middle', 'another page every 0.2 s, while all are still on their way → nothing jumps, and all end at the last page\'s places', () => {
    const page = pageAt('around')
    const seen = ['choose', 'joined', 'model', 'testing', 'building', 'model', 'ready', 'say', 'ready'].flatMap((name) => { page.show(sceneOf(page, name)); return frames(page, 200, everyone) })
    assert.deepEqual(jumps(seen), [])
    page.pass(endMs)
    assertPlaced(page, 'ready')
  })
  for (const [part, before] of [['at rest', endMs], ['on the way', 300]]) {
    for (const size of [{ left: 0, width: 390, height: 300 }, { left: 210, width: 1080, height: 520 }]) {
      caseTest('GUIDE-MOTION-ST-04', `${part}, ${size.width} px`, `the window is resized ${part} to a scene of ${size.width} by ${size.height} → everything ends at its place there, and nothing jumps`, () => {
        const page = pageAt('around')
        page.show(sceneOf(page, 'joined')).pass(before)
        page.resize(size)
        assert.deepEqual(jumps(frames(page, endMs, everyone)), [])
        assertPlaced(page, 'joined')
      })
    }
  }
  caseTest('GUIDE-MOTION-EP-05', 'the room', 'more agents than stand beside the fish → the scene asks for the height they need and each name for its room; a later page asks for none', () => {
    const page = createStagePage({ width: 390, height: 300 })
    const many = Array.from({ length: 24 }, (_, n) => 'fbtest-' + n)
    const at = { ...sceneOf(page, 'choose'), found: many }
    page.show(at)
    const asked = Number.parseFloat(page.scene.style.minHeight)
    assert.ok(asked >= page.kit.SCENE.needs(24, 390, 300) && asked > 300, 'min-height ' + page.scene.style.minHeight)
    assert.ok(Number.parseFloat(page.scene.style['--fb-guide-room']) >= 76)
    page.resize({ height: asked })
    assert.deepEqual([Number.parseFloat(page.scene.style.minHeight), misplaced(page.pass(endMs), at)], [asked, []])
    page.show({ ...sceneOf(page, 'model'), found: many })
    assert.equal(page.scene.style.minHeight, '')
  })

  // ---- the pointer
  for (const name of ['around', 'installing', 'ready', 'say']) {
    caseTest('GUIDE-POINTER-EP-01', name, 'a pointer passes fast through the school that swims → it scatters, and comes back to its places; the fish itself stays', () => {
      const page = pageAt(name, { left: 130, top: 40 })
      const at = sceneOf(page, name)
      const { tiles } = page.kit.SCENE.place({ kid: 'away', pieces: 0, ...at }, ...sizeOf(page))
      const ids = shownTiles(page)
      const moves = sweep(page, at)
      const far = new Map()
      const look = () => { for (const id of ids) far.set(id, Math.max(far.get(id) ?? 0, away(page.at('tile', id), tiles[id]))) }
      for (let n = 0; n <= SWEEP; n += 1) { moves(n, SWEEP); page.pass(frameMs); look(); assert.ok(away(page.swims(), page.kit.SCENE.place({ kid: 'away', pieces: 0, ...at }, ...sizeOf(page)).fish) <= MOTION.fish, 'the fish is driven away') }
      page.unpoint()
      frames(page, 300, look)
      assert.ok([...far.values()].filter((px) => px > MOTION.scatter).length >= Math.min(2, ids.length), JSON.stringify([...far]))
      page.pass(endMs)
      assertPlaced(page, name)
    })
  }
  for (const name of ['choose', 'joined', 'model', 'testing', 'form']) {
    caseTest('GUIDE-POINTER-EP-02', name, 'a pointer passes fast, and then rests, where one has to choose → no agent and no model moves from it, by nothing', () => {
      const [page, other] = [pageAt(name), pageAt(name)]
      const moves = sweep(page, sceneOf(page, name))
      const transforms = (one) => [...one.nodes].map(([key, node]) => [key, node.style.transform, node.style.opacity])
      for (let n = 0; n <= SWEEP; n += 1) { moves(n, SWEEP); for (const one of [page, other]) one.pass(frameMs); assert.deepEqual(transforms(page), transforms(other)) }
      for (const one of [page, other]) one.pass(endMs)
      assert.deepEqual(transforms(page), transforms(other))
    })
  }
  caseTest('GUIDE-POINTER-ST-03', 'choosing begins', 'the school is scattered when its agents can be chosen → they go to their places and run no more, with the pointer among them', () => {
    const page = pageAt('around')
    const moves = sweep(page, sceneOf(page, 'around'))
    for (let n = 0; n <= SWEEP / 2; n += 1) { moves(n, SWEEP); page.pass(frameMs) }
    page.show(sceneOf(page, 'choose')).pass(endMs)
    assertPlaced(page, 'choose')
  })
  caseTest('GUIDE-POINTER-ST-04', 'a scrolled page', 'the page is scrolled → the school runs from where the pointer is, not from where it was before', () => {
    const page = pageAt('around')
    page.scroll(200)
    const { tiles } = page.kit.SCENE.place(sceneOf(page, 'around'), ...sizeOf(page))
    const [x, y] = tiles.claude
    for (let n = 0; n < 12; n += 1) { page.point(x - 60 + n * 3, y - 200); page.pass(frameMs) }
    assert.ok(away(page.at('tile', 'claude'), [x, y]) > MOTION.school * 1.5, 'it does not run')
  })

  // ---- the light and the eye
  caseTest('GUIDE-LIGHT-EP-01', 'from page to page', 'whenever the light is seen it starts at the two tips of the fin; it is seen while the fish swims, and none is left at rest', () => {
    const page = pageAt('around')
    for (const name of ['model', 'building', 'say', 'model']) {
      page.show(sceneOf(page, name))
      const seen = frames(page, endMs, (one) => ({ light: lightOf(one), tips: MOTION.tips.map((tip) => drawnAt(one.fish, tip)) }))
      assert.ok(Math.max(...seen.map(({ light }) => light.o)) > 0.5, 'no light on the way to ' + name)
      for (const [n, { light, tips }] of seen.entries()) {
        if (light.o < 0.05) continue
        // The slower it swims, the more it breathes as well.
        const by = light.o > 0.8 ? 1 : 4
        for (const [at, tip] of tips.entries()) assert.ok(Math.hypot(light.starts[at][0] - tip[0], light.starts[at][1] - tip[1]) <= by, `frame ${n} to ${name}: starts at ${light.starts[at]}, the tip is at ${tip}`)
      }
      assert.ok(seen.at(-1).light.o < 0.02, 'light at rest')
    }
  })
  caseTest('GUIDE-LIGHT-EP-02', 'installing', 'DSH-NTR is being installed → the fish swims in place, its light always there; before and after it none', () => {
    const page = pageAt('around')
    assert.ok(frames(page, 1000, lightOf).every(({ o }) => o < 0.02), 'light at rest')
    page.show(sceneOf(page, 'installing')).pass(endMs)
    assert.ok(frames(page, 1000, lightOf).every(({ o }) => o > 0.5), 'it does not swim')
    page.show(sceneOf(page, 'choose')).pass(endMs)
    assert.ok(frames(page, 1000, lightOf).every(({ o }) => o < 0.02), 'light where one chooses')
  })
  caseTest('GUIDE-EYE-EP-01', 'looks at', 'the eye goes towards the pointer, to the small fish that is being built, to the model at the mouth and down to the field one writes in, and back when there is nothing to see', () => {
    const page = pageAt('around')
    const { x, y } = page.swims()
    for (const [dx, dy] of [[-200, 0], [0, -150], [200, 150]]) {
      page.point(x + dx, y + dy)
      page.pass(endMs)
      const eye = ownEye(page)
      assert.ok((eye.x * dx + eye.y * dy) / (Math.hypot(dx, dy) * Math.hypot(eye.x, eye.y)) > 0.97, `the pointer ${[dx, dy]}: ${[eye.x, eye.y]}`)
    }
    page.unpoint()
    page.pass(endMs)
    assert.ok(Math.hypot(ownEye(page).x, ownEye(page).y) < 0.02)
    const fish = page.show(sceneOf(page, 'building')).pass(endMs).swims()
    const kid = page.swims(page.kid)
    const eye = ownEye(page)
    assert.ok(eye.x * (kid.x - fish.x) > 0 && eye.y > 0.1, 'it does not look at the small fish')
    page.show(sceneOf(page, 'testing')).pass(endMs)
    assert.ok(ownEye(page).x > 0.5, 'it does not look at the model')
    page.show(sceneOf(page, 'say'))
    page.document.activeElement = { matches: (selector) => selector.includes('textarea') }
    page.pass(endMs)
    assert.ok(ownEye(page).y > 0.5, 'it does not look at the field')
  })
  for (const [part, name] of [['alone', 'around'], ['where the small fish is', 'ready']]) {
    caseTest('GUIDE-EYE-ST-02', part, 'it looks far to the other side and is made to smile for a second → the eye first goes to the middle of the face, a little up, without a jump, and only there becomes a smile; after the second it is a square again', () => {
      const page = pageAt(name)
      const { x, y } = page.swims()
      page.point(x + 300, y + 200)
      page.pass(endMs)
      page.stage.smile(1000, 300)
      const seen = frames(page, 2500, (one) => ({ at: one.now(), ...ownEye(one), kid: kidsEye(one).smiles }))
      const since = seen[0].at - frameMs
      const smiling = seen.filter(({ smiles }) => smiles)
      assert.ok(smiling.length > 20, 'no smile')
      assert.ok(smiling[0].at - since > 300 + 2 * frameMs, 'it smiles before its eye is there')
      for (const one of smiling) assert.ok(Math.hypot(one.x - MOTION.smile[0], one.y - MOTION.smile[1]) <= MOTION.near, `it smiles with its eye at ${[one.x, one.y]}`)
      assert.ok(smiling.at(-1).at - since < 1300 + 3 * frameMs, 'it smiles on')
      for (const [n, one] of seen.slice(1).entries()) assert.ok(Math.hypot(one.x - seen[n].x, one.y - seen[n].y) < 0.25, 'the eye jumps')
      assert.equal(seen.some(({ kid }) => kid), name === 'ready', 'the small fish smiles with it, where it is there')
      assert.equal(seen.at(-1).kid, false)
    })
  }

  // ---- the signs, the small fish and its school, the models
  for (const [who, name] of [['fish', 'model'], ['kid', 'ready'], ['kid', 'existing']]) {
    for (const what of ['ring', 'cross']) {
      caseTest('GUIDE-SIGN-DT-01', `${what}, ${who}, ${name}`, `${what === 'ring' ? 'something is being tried: the ring turns' : 'it failed: the cross stands'} over the ${who === 'kid' ? 'small' : 'large'} fish; without a sign nothing is there`, () => {
        const page = pageAt(name)
        assert.equal(signOf(page).what, '')
        page.show({ ...sceneOf(page, name), sign: { who, what } }).pass(1000)
        const seen = frames(page, 300, (one) => ({ sign: signOf(one), fish: one.swims(), kid: one.swims(one.kid) }))
        for (const { sign, fish, kid } of seen) {
          const [over, other] = who === 'kid' ? [kid, fish] : [fish, kid]
          assert.equal(sign.what, what)
          assert.ok(Math.abs(sign.x - over.x) < 5 * over.k && over.y - sign.y > 5 * over.k && over.y - sign.y < 15 * over.k, `at ${[sign.x, sign.y]}, the fish at ${[over.x, over.y]}`)
          assert.ok(away(sign, [over.x, over.y]) < away(sign, [other.x, other.y]), 'nearer to the other fish')
        }
        assert.equal(new Set(seen.map(({ sign }) => sign.turn)).size > 1, what === 'ring')
        page.show(sceneOf(page, name)).pass(frameMs)
        assert.equal(signOf(page).what, '')
      })
    }
  }
  caseTest('GUIDE-KID-BVA-01', 'pieces', 'the small fish with 0 to 4 of its pieces → all shapes are there, those that are not built faint; each new piece comes from outside into its place, the eye at last', () => {
    const page = pageAt('building')
    const at = { ...sceneOf(page, 'building') }
    const clear = () => page.kid.children.map((node, n) => (n === 3 ? Number(node.style.opacity) : Number(node.getAttribute('fill-opacity'))))
    const off = (node) => Math.hypot(...numbersOf(node.getAttribute('transform')).translate)
    page.show({ ...at, pieces: 0 }).pass(endMs)
    for (let pieces = 0; pieces <= 4; pieces += 1) {
      page.show({ ...at, pieces })
      const way = frames(page, endMs, () => page.kid.children.map(off))
      if (pieces > 0 && pieces < 4) {
        const far = way.map((all) => all[pieces - 1])
        assert.ok(far[0] > 0.5, `piece ${pieces} does not come from outside`)
        for (let n = 1; n < far.length; n += 1) assert.ok(far[n] <= far[n - 1] + 0.001, `piece ${pieces} goes away again`)
      }
      assert.ok(way.at(-1).every((px) => px < 0.01), 'a piece beside its place')
      const now = clear()
      assert.deepEqual(now.map((o) => o > 0.97), [0, 1, 2, 3].map((n) => n < pieces), JSON.stringify(now))
      assert.ok(now.slice(pieces, 3).every((o) => o > 0.05 && o < 0.3), 'a piece that is not built: ' + now)
      if (pieces < 4) assert.ok(now[3] < 0.02, 'an eye before its time')
    }
  })
  for (const again of [false, true]) {
    caseTest('GUIDE-KID-ST-02', again ? 'on and back' : 'the first time', 'the setup is copied → each agent\'s copy comes out of that agent and swims to the small fish; the agents stay with the large one', () => {
      const page = pageAt('building')
      const ready = sceneOf(page, 'ready')
      if (again) { page.show(ready).pass(endMs); page.show(sceneOf(page, 'model')).pass(endMs); page.show(sceneOf(page, 'building')).pass(endMs) }
      const from = new Map(JOINED.map((id) => [id, page.at('tile', id)]))
      page.show(ready).pass(frameMs)
      for (const id of JOINED) assert.ok(away(page.at('copy', id), [from.get(id).x, from.get(id).y]) < 3 * MOTION.school, `${id} comes from ${JSON.stringify(page.at('copy', id))}`)
      const seen = frames(page, endMs, everyone)
      assert.deepEqual(jumps(seen), [])
      for (const id of JOINED) assert.ok(seen.every((all) => all.get('tile:' + id).o > 0.97 && away(all.get('tile:' + id), [from.get(id).x, from.get(id).y]) < 2 * MOTION.school), id + ' leaves the large fish')
      assertPlaced(page, 'ready')
    })
  }
  caseTest('GUIDE-FEED-ST-01', 'ahead', 'the models come → from ahead, each upright all the way', () => {
    const page = pageAt('joined')
    page.show(sceneOf(page, 'model'))
    const seen = frames(page, endMs, (one) => MODELS.map((id) => one.at('pellet', id)))
    for (const [n] of MODELS.entries()) assert.ok(seen[0][n].x > sizeOf(page)[0] - 60, 'from ' + seen[0][n].x)
    assert.ok(seen.flat().every(({ turn }) => turn === 0))
  })
  caseTest('GUIDE-FEED-ST-02', 'eaten', 'the model that was at the mouth is eaten → it goes into the fish and is gone, the fish swells and is as before', () => {
    const page = pageAt('testing')
    const before = page.swims().k
    page.show({ ...sceneOf(page, 'model'), eaten: 'm2' })
    page.stage.gulp()
    const seen = frames(page, endMs, (one) => ({ k: one.swims().k, model: one.at('pellet', 'm2') }))
    const last = seen.find(({ model }) => model.o < 0.1)
    assert.ok(away(last.model, [page.swims().x, page.swims().y]) < 10 * before, 'it does not go into the fish')
    assert.ok(Math.max(...seen.map(({ k }) => k)) > before * 1.03, 'it does not swell')
    assert.ok(Math.abs(seen.at(-1).k - before) < 0.02)
  })
  caseTest('GUIDE-FEED-ST-03', 'spat out', 'the model fails → it flies back from the mouth, faster than one that only goes to its place, and ends there; the fish starts back and is at its place again', () => {
    const [page, other] = [pageAt('testing'), pageAt('testing')]
    const at = page.swims().x
    for (const one of [page, other]) one.show(sceneOf(one, 'model'))
    page.stage.spit('m2')
    const [seen, calmly] = [page, other].map((one) => frames(one, endMs, () => ({ fish: one.swims().x, model: one.at('pellet', 'm2').x })))
    assert.ok(Math.max(...seen.map(({ model }, n) => model - calmly[n].model)) > 50, 'the model')
    assert.ok(Math.min(...seen.map(({ fish }) => fish)) < at - 5, 'the fish')
    assertPlaced(page, 'model')
    page.stage.spit('fbtest-unknown')
  })

  // ---- reduced motion and a hidden window
  caseTest('GUIDE-CALM-DT-01', 'from the start', 'reduced motion: on every page everything is at its place in the first frame, still, and then no frame is asked for; the pointer, a gulp, a model that is spat out and a smile move nothing from there', () => {
    const page = createStagePage({ calm: true })
    for (const name of ['around', 'installing', 'choose', 'joined', 'model', 'testing', 'building', 'ready', 'existing', 'say', 'model', 'around']) {
      page.show(sceneOf(page, name)).pass(frameMs)
      assertPlaced(page, name, true)
      page.pass(endMs)
      assert.ok(page.asleep(), 'frames go on: ' + name)
      const asked = page.asked()
      page.pass(longMs)
      assert.equal(page.asked(), asked)
      assert.ok(lightOf(page).o === 0, 'light')
      page.stage.gulp()
      page.stage.gulp('kid')
      page.stage.spit('m2')
      const moves = sweep(page, sceneOf(page, name))
      for (let n = 0; n <= SWEEP; n += 1) { moves(n, SWEEP); page.pass(frameMs); assertPlaced(page, name, true) }
      page.unpoint()
      page.stage.smile(500)
      page.pass(400)
      assert.ok(ownEye(page).smiles, 'its face still changes')
      assertPlaced(page, name, true)
      page.pass(endMs)
      assert.deepEqual([ownEye(page).smiles, page.asleep()], [false, true])
    }
  })
  for (const [part, before] of [
    ['at rest', () => {}], ['on the way', (page) => page.show(sceneOf(page, 'ready')).pass(200)], ['while it installs', (page) => page.show(sceneOf(page, 'installing')).pass(500)],
    ['while the school is scattered', (page) => { const moves = sweep(page, sceneOf(page, 'around')); for (let n = 0; n <= SWEEP / 2; n += 1) { moves(n, SWEEP); page.pass(frameMs) } }],
  ]) {
    caseTest('GUIDE-CALM-ST-02', part, `reduced motion is switched on ${part} → everything is at its place within a few frames and stays there, and the frames end; switched off again, all breathe and swim again`, () => {
      const page = pageAt('around')
      before(page)
      const name = { 'on the way': 'ready', 'while it installs': 'installing' }[part] ?? 'around'
      page.calm(true)
      page.pass(6 * frameMs)
      assertPlaced(page, name, true)
      page.pass(endMs)
      assertPlaced(page, name, true)
      assert.ok(page.asleep(), 'frames go on')
      page.calm(false)
      const asked = page.asked()
      page.pass(1000)
      assert.ok(page.asked() > asked + 30, 'all stand still')
      page.show(sceneOf(page, 'model')).pass(200)
      assert.ok(misplaced(page, sceneOf(page, 'model')).length > 0, 'at once')
    })
  }
  for (const calm of [false, true]) {
    caseTest('GUIDE-HIDDEN-ST-01', calm ? 'reduced motion' : 'usual', 'the window is hidden → no frame is asked for, whatever happens meanwhile; shown again, all go on from where they were to where they belong', () => {
      const page = pageAt('around', { calm })
      page.show(sceneOf(page, 'choose')).pass(200)
      page.hide(true)
      // The one that was asked for before still comes.
      page.pass(frameMs)
      const asked = page.asked()
      const was = page.swims()
      page.pass(longMs)
      page.show(sceneOf(page, 'model'))
      page.stage.smile(100)
      page.point(300, 200)
      page.pass(longMs)
      assert.equal(page.asked(), asked)
      page.hide(false)
      assert.equal(page.asked(), asked + 1, 'it does not go on')
      page.pass(frameMs)
      if (!calm) assert.ok(away(page.swims(), [was.x, was.y]) < MOTION.jump, 'it jumps')
      page.unpoint()
      page.pass(endMs)
      assertPlaced(page, 'model', calm)
      assert.equal(page.asleep(), calm)
    })
  }

  // ---- the beginning and the end
  for (const [part, place, options] of [
    ['a place', { x: 411, y: 322, size: 96 }, {}], ['a small mark', { x: 100, y: 60, size: 20 }, {}], ['a scene that is not at the window\'s corner', { x: 411, y: 322, size: 96 }, { left: 210, top: -35 }], ['no place', undefined, { left: 210 }], ['reduced motion', { x: 411, y: 322, size: 96 }, { calm: true }],
  ]) {
    caseTest('GUIDE-HELD-EP-01', part, 'the app\'s cover goes → the fish stands where the mark was, as large and upright as it, moves by nothing and is alone; let go, it swims to its page\'s place, and the school comes', () => {
      const page = createStagePage({ window: [1300, 700], sized: false, ...options })
      const { left, top } = page.sea.box
      const wanted = place ?? { x: 650, y: 350, size: MOTION.mark.size }
      const k = wanted.size / MOTION.mark.box
      page.show(sceneOf(page, 'around'))
      page.stage.appear(place)
      page.resize({})
      const assertHeld = () => {
        const fish = page.swims()
        for (const [got, want] of [[fish.x + left, wanted.x + MOTION.mark.off[0] * k], [fish.y + top, wanted.y + MOTION.mark.off[1] * k], [fish.turn, MOTION.mark.turn], [fish.k, k], [fish.o, 1]]) assert.ok(Math.abs(got - want) <= 0.02, `${got}, not ${want}`)
        assert.ok([...page.nodes.keys()].every((key) => page.at(...key.split(':')).o === 0), 'the school is there already')
        assert.ok(lightOf(page).o < 0.01, 'light')
        assert.ok(ownEye(page).smiles && upright(page), 'the app\'s mark ends with a smile that stands upright')
      }
      for (let n = 0; n < 40; n += 1) { page.pass(frameMs); assertHeld() }
      // The page is drawn again meanwhile.
      page.show(sceneOf(page, 'around')).pass(300)
      assertHeld()
      page.stage.go()
      if (!options.calm) assert.deepEqual(jumps([everyone(page), ...frames(page, endMs, everyone)]), [])
      page.pass(endMs)
      assertPlaced(page, 'around', options.calm)
    })
  }
  const PICTURE = Object.freeze({ left: 20, top: 120, width: MOTION.picture, height: MOTION.picture })
  for (const [part, options, scrolled] of [['usual', { left: 210, top: 30 }, 0], ['a scrolled page', {}, 80]]) {
    caseTest('GUIDE-LEAVE-ST-01', part, 'the guide closes → the fish, its school and the small fish swim to the main session\'s picture, without a jump, smaller as they come, and are gone there; the picture pops once, and then it is told that picture', () => {
      const page = pageAt('say', options)
      if (scrolled) page.scroll(scrolled)
      const { left, top } = page.sea.box
      const picture = page.element('svg', PICTURE)
      const target = [PICTURE.left + PICTURE.width / 2 - left, PICTURE.top + PICTURE.height / 2 - top]
      const told = []
      page.stage.leave(() => picture, (one) => told.push([one, page.swims(), picture.animations.length, JOINED.map((id) => page.at('tile', id).k)]))
      const seen = frames(page, MOTION.homeMs, everyone)
      assert.equal(told.length, 1)
      const [[one, fish, pops, sizes]] = told
      assert.deepEqual([one === picture, pops], [true, 1])
      assert.ok(away(fish, target) < 2 * PICTURE.width, `the fish is ${away(fish, target)} px from the picture`)
      assert.ok(fish.k * MOTION.mark.box < 1.5 * PICTURE.width, 'it is still large: ' + fish.k * MOTION.mark.box)
      assert.ok(sizes.every((k) => k < 0.4), 'the school is still large: ' + sizes)
      assert.deepEqual(jumps(seen), [])
      page.pass(endMs)
      for (const [name, { x, y, o }] of everyone(page)) assert.ok(o < 0.02 && (!JOINED.some((id) => name === 'tile:' + id) || away({ x, y }, target) < 80), `${name} is at ${[x, y]}, opacity ${o}`)
      assert.deepEqual([told.length, picture.animations.length], [1, 1])
    })
  }
  for (const at of [300, 900, 1050]) {
    caseTest('GUIDE-LEAVE-ST-02', `drawn again after ${at} ms`, `the page is drawn again ${at} ms after the guide began to close → all swim on to the picture; nobody is back in the scene`, () => {
      const [page, other] = [pageAt('say'), pageAt('say')]
      const seen = [page, other].map((one) => {
        one.stage.leave(() => one.element('svg', PICTURE), () => {})
        const first = frames(one, at, everyone)
        if (one === page) one.show(sceneOf(one, 'say'))
        return [...first, ...frames(one, MOTION.homeMs - at, everyone)]
      })
      for (const [n, all] of seen[0].entries()) for (const [name, { x, y, o }] of all) { const as = seen[1][n].get(name); assert.ok(Math.max(o, as.o) < 0.05 || away({ x, y }, [as.x, as.y]) < 5, `frame ${n}: ${name} at ${[x, y]}, not ${[as.x, as.y]}`) }
    })
  }
  for (const [part, find] of [['null', () => null], ['nothing found', () => undefined], ['a picture that is not shown', (page) => page.element('svg', { ...PICTURE, width: 0, height: 0 })], ['a sidebar moved out of the window', (page) => page.element('svg', { ...PICTURE, left: -200 })]]) {
    caseTest('GUIDE-LEAVE-DT-03', part, 'there is no picture to go to → all swim out to the side, and then it is told that there is none', () => {
      const page = pageAt('say')
      const told = []
      const picture = find(page)
      page.stage.leave(() => picture, (one) => told.push(one))
      assert.deepEqual(jumps(frames(page, MOTION.homeMs, everyone)), [])
      assert.deepEqual(told, [undefined])
      for (const [name, { x, o }] of everyone(page)) assert.ok(o < 0.05 || x > sizeOf(page)[0], `${name} is at ${x}`)
      assert.equal(picture?.animations.length ?? 0, 0)
    })
  }
  for (const there of [true, false]) {
    caseTest('GUIDE-LEAVE-DT-04', there ? 'a picture' : 'no picture', 'reduced motion → nothing swims home; it is told at once', () => {
      const page = pageAt('say', { calm: true })
      const picture = there ? page.element('svg', PICTURE) : null
      const told = []
      const was = page.fish.getAttribute('transform')
      page.stage.leave(() => picture, (one) => told.push(one === (picture ?? undefined)))
      assert.deepEqual(told, [true])
      page.pass(endMs)
      assert.deepEqual([told.length, page.fish.getAttribute('transform')], [1, was])
    })
  }
  for (const [part, before] of [['at rest', () => {}], ['held', ({ stage }) => stage.appear({ x: 1, y: 2, size: 30 })], ['a smile to come', ({ stage }) => stage.smile(500, 500)], ['while it smiles', (page) => { page.stage.smile(5000); page.pass(1000) }], ['on its way home', (page) => page.stage.leave(() => null, () => assert.fail('told after the end'))], ['hidden', (page) => page.hide(true)], ['reduced motion', (page) => page.calm(true)]]) {
    caseTest('GUIDE-CLOSE-ST-01', part, `the guide is taken away, ${part} → no listener, observer, timer or frame is left`, () => {
      const page = pageAt('say')
      assert.ok(page.listening() > 0)
      before(page)
      // As React does: first what was drawn goes, then the guide itself.
      for (const key of page.nodes.keys()) page.stage.node(...key.split(':'))(null)
      page.stage.sea(null)
      page.stage.scene(null)
      page.stage.close()
      assert.deepEqual([page.listening(), page.waiting()], [0, 0])
      page.hide(false)
      const asked = page.asked()
      page.pass(longMs)
      assert.deepEqual([page.asked(), page.asleep()], [asked, true])
    })
  }

  // ---- the note beside the main session's row
  const noteOf = ({ body }) => body.children.find(({ className }) => className === 'fb-guide-note')
  for (const lang of LANGS) {
    for (const [part, width, goneMs, keptMs] of [['wide', MOTION.note.wide, MOTION.note.goneMs, MOTION.note.keptMs], ['narrow', MOTION.note.narrow, MOTION.note.narrowMs, 2000]]) {
      caseTest('GUIDE-NOTE-BVA-01', `${part}, ${lang}`, `the guide is gone → a note right of the row says where the fish lives, follows a resize, and leaves by itself ${part === 'narrow' ? 'soon, so that it does not lie on a reply' : 'after a while'}`, () => {
        const page = createStagePage({ window: [width, 700] })
        const picture = page.element('svg', PICTURE)
        const row = page.element('button', { left: 8, top: 110, width: 200, height: 38 })
        picture.closest = (selector) => (selector === 'button' ? row : null)
        const quiet = page.listening()
        page.kit.sayHome(picture, lang)
        page.pass(300)
        const note = noteOf(page)
        assert.deepEqual([note.textContent, note.getAttribute('role'), note.getAttribute('data-on')], [guideWords()[lang].note, 'status', ''])
        const at = () => numbersOf(note.style.transform).translate
        assert.ok(at()[0] > 208 && at()[0] < 240 && at()[1] === 129, String(at()))
        row.box.width = 260
        page.tellWindow('resize')
        assert.ok(at()[0] > 268, 'it stays behind')
        page.pass(keptMs - 300)
        assert.ok(noteOf(page) !== undefined, 'gone too early')
        page.pass(goneMs - keptMs)
        assert.deepEqual([noteOf(page), page.listening()], [undefined, quiet])
      })
    }
  }
  caseTest('GUIDE-NOTE-ST-02', 'pressed', 'the note is pressed → it leaves at once, and no timer is left', () => {
    const page = createStagePage({ window: [1200, 700], calm: true })
    page.pass(endMs)
    page.kit.sayHome(page.element('svg', PICTURE), 'en')
    page.pass(300)
    noteOf(page).onclick()
    page.pass(500)
    assert.deepEqual([noteOf(page), page.waiting()], [undefined, 0])
  })
}
