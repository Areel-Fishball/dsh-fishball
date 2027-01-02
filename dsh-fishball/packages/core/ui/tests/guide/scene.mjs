/**
 * Where everything of the guide stands (client.guide-scene.js): a page's places for a scene of a size, and which models swim there. Techniques:
 * EP (each page and each of its states), BVA (the narrowest and the widest scene, both sides of the width where the layout changes, the lowest
 * and a high one; 0, 1, 2, 6 and 24 agents; the fifth and the sixth model), DT (which models are shown). The sizes of what is drawn are the
 * style sheet's (client.guide-style.js), said here by the requirement: a tile of 56 px, a name of one line and its state's line under it, both as wide as its room.
 */
import assert from 'node:assert/strict'
import { caseTest } from 'fishball-test-helpers/cases'
import { sceneKit } from './stage.mjs'

const { SCENE, PAGE, SCHOOL, KID, KNOWN } = sceneKit()
const { place, needs, shownModels, FISH } = SCENE
/** The widths and heights the scene has in a window: at most 1080 px wide and at least 300 px high; under 640 px it is narrow. */
const WIDTHS = Object.freeze([320, 390, 639, 640, 700, 860, 1080])
const HEIGHTS = Object.freeze([300, 330, 440, 900])
const NARROW = 640
const SIZES = WIDTHS.flatMap((w) => HEIGHTS.map((h) => [w, h]))
const COUNTS = Object.freeze([1, 2, 6, 24])
/** What is drawn at a place, in px: half a tile, where its name begins under its middle and how high a line is; a model's square is left of its words, which have at most `pellet.most` px or that part of the window. */
const DRAWN = Object.freeze({ tile: 28, name: 34, line: 18, least: 76, pellet: Object.freeze({ most: 190, narrow: 0.37, wide: 0.22, before: 7, half: 20 }), seen: 0.05, faint: 0.3, slack: 1 })
const agents = (count) => Array.from({ length: count }, (_, n) => 'fbtest-' + n)
const BASE = Object.freeze({ page: PAGE.agents, school: SCHOOL.around, known: KNOWN, found: [], joined: [], pellets: [], kid: KID.away, pieces: 0 })

const box = (left, top, right, bottom) => ({ left, top, right, bottom })
/** The fish's outline, turned as it swims: along the x axis. */
function fishBox([x, y, k]) {
  const points = [...FISH.body.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, a, b]) => [a - 10.9, b - 13.1]).map(([a, b]) => [(a - b) * Math.SQRT1_2, (a + b) * Math.SQRT1_2])
  const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis] * k))
  return box(x + Math.min(...xs), y + Math.min(...ys), x + Math.max(...xs), y + Math.max(...ys))
}
const tileBox = ([x, y, k]) => box(x - DRAWN.tile * k, y - DRAWN.tile * k, x + DRAWN.tile * k, y + DRAWN.tile * k)
const nameBox = ([x, y, k], room, lines) => box(x - room / 2, y + DRAWN.name * k, x + room / 2, y + DRAWN.name * k + lines * DRAWN.line)
const { before, half, most } = DRAWN.pellet
/** A model's square, or with its words as long as they may be. */
const pelletBox = ([x, y], w, words) => box(x - before, y - (words ? half : before), x + (words ? Math.min(most, w * DRAWN.pellet[w < NARROW ? 'narrow' : 'wide']) - before : before), y + (words ? half : before))

/** All that can be seen of a page, `[name, box, opacity]`; `named`: with the names of agents and models. */
function seen(at, w, h, named) {
  const places = place(at, w, h)
  const words = named && at.page === PAGE.model
  const visible = (kind) => Object.entries(places[kind]).filter(([, one]) => one[3] > DRAWN.seen)
  return { places, drawn: [
    ['fish', fishBox(places.fish), 1],
    ...visible('tiles').flatMap(([id, one]) => [['tile ' + id, tileBox(one), one[3]], ...(named && places.room ? [['name ' + id, nameBox(one, places.room, at.joined.includes(id) ? 1 : 2), 1]] : [])]),
    ...visible('copies').map(([id, one]) => ['copy ' + id, tileBox(one), one[3]]),
    ...visible('pellets').map(([id, one]) => ['model ' + id, pelletBox(one, w, words), one[3]]),
    ...(places.kid[3] > DRAWN.seen ? [['kid', fishBox(places.kid), places.kid[3]]] : []),
  ] }
}
/** What lies over something else. A model that is faint lies behind. */
function overlaps(drawn) {
  const own = (a, b) => a.slice(5) === b.slice(5) && a !== b
  const clear = drawn.filter(([, , opacity]) => opacity > DRAWN.faint)
  return clear.flatMap(([a, one], n) => clear.slice(n + 1).filter(([b, other]) => !own(a, b) && Math.min(one.right, other.right) - Math.max(one.left, other.left) > DRAWN.slack && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > DRAWN.slack).map(([b]) => `${a} over ${b}`))
}
/** What leaves the scene. `trails`: a school behind a fish may go on beyond the left edge, as it does in the design. Models that are faint make room for the one at the mouth, also to the side. */
const leaves = (drawn, w, h, trails = false) => drawn.filter(([name, one, opacity]) => !(opacity <= DRAWN.faint && name.startsWith('model')) && (one.right > w + DRAWN.slack || one.top < -DRAWN.slack || one.bottom > h + DRAWN.slack || (one.left < -DRAWN.slack && !(trails && /^(?:tile|copy)/.test(name))))).map(([name, one]) => `${name} out: ${Object.values(one).map(Math.round)}`)
/** The scene for agents to choose from, as high as it has to be: the guide gives it what `needs` says at the least. */
const chosenIn = (found, joined, w, h) => { const high = Math.max(h, needs(found.length, w, h)); return [{ ...BASE, school: SCHOOL.choose, found, joined }, high] }
const wrongIn = (sizes, test) => sizes.flatMap(([w, h]) => test(w, h).map((text) => `${w} x ${h}: ${text}`)).slice(0, 12)

export function registerSceneCases() {
  for (const count of COUNTS) {
    const found = agents(count)
    for (const [part, joined] of [['none joined', []], ['the last one joined', found.slice(-1)], ...(count > 1 ? [['two joined', found.slice(0, 2)], ['all joined', found]] : [])]) {
      caseTest('GUIDE-SCENE-BVA-01', `${count} agents, ${part}`, `${count} agents to choose from, ${part}, in each size → each has one place, all stand in the scene with the fish, and no tile, name or fish lies over another`, () => {
        assert.deepEqual(wrongIn(SIZES, (w, h) => {
          const [at, high] = chosenIn(found, joined, w, h)
          const { places, drawn } = seen(at, w, high, true)
          const hidden = found.filter((id) => places.tiles[id][3] !== 1)
          const strangers = KNOWN.filter((id) => places.tiles[id][3] !== 0)
          return [...hidden.map((id) => id + ' is hidden'), ...strangers.map((id) => id + ' is not on this computer'), ...leaves(drawn, w, high), ...overlaps(drawn)]
        }), [])
      })
    }
    caseTest('GUIDE-SCENE-BVA-02', `${count} agents`, `${count} agents → a name has at least ${DRAWN.least} px in each size`, () => {
      assert.deepEqual(wrongIn(SIZES, (w, h) => { const [at, high] = chosenIn(found, [], w, h); const { room } = place(at, w, high); return room >= DRAWN.least ? [] : ['room ' + room] }), [])
    })
  }
  caseTest('GUIDE-SCENE-BVA-03', 'any count', 'every number of agents from 1 to 24 and every number of them that joined, at every 20 px of width → all stand in the scene, whole', () => {
    const sizes = Array.from({ length: 39 }, (_, n) => 320 + n * 20).flatMap((w) => [300, 330, 440].filter((h) => w >= NARROW || h >= 300).map((h) => [w, h]))
    assert.deepEqual(wrongIn(sizes, (w, h) => Array.from({ length: 24 }, (_, n) => n + 1).flatMap((count) => Array.from({ length: count + 1 }, (_, joined) => joined).flatMap((joined) => {
      const found = agents(count)
      const [at, high] = chosenIn(found, found.slice(0, joined), w, h)
      return leaves(seen(at, w, high, false).drawn, w, high).slice(0, 1).map((text) => `${count} agents, ${joined} joined: ${text}`)
    }))), [])
  })
  caseTest('GUIDE-SCENE-DT-04', 'needs', 'agents that fit beside the fish need no height; more than fit ask for more, never less for more agents, and what they ask for is enough at once', () => {
    assert.equal(needs(0, 860, 330), 0)
    assert.equal(needs(6, 860, 330), 0, 'six agents stand beside the fish')
    assert.ok(needs(24, 860, 330) > 330, '24 agents: ' + needs(24, 860, 330))
    assert.ok(needs(24, 390, 300) > needs(24, 860, 330), 'a narrow scene has to be higher')
    for (const [w, h] of SIZES) {
      const asked = Array.from({ length: 25 }, (_, count) => needs(count, w, h))
      for (let n = 1; n < asked.length; n += 1) {
        assert.ok(asked[n] >= asked[n - 1], `${w} x ${h}: ${n} agents ask for ${asked[n]}, ${n - 1} for ${asked[n - 1]}`)
        assert.ok(needs(n, w, Math.max(h, asked[n])) <= Math.max(h, asked[n]), `${w} x ${h}: ${n} agents ask again`)
      }
    }
  })
  for (const [part, count, sizes] of [['beside the fish', 6, [[860, 330], [1080, 440]]], ['rows of their own', 12, SIZES], ['a narrow scene', 6, SIZES.filter(([w]) => w < NARROW)]]) {
    caseTest('GUIDE-SCENE-ST-05', part, `${count} agents to choose from, ${part}, join one after another → nobody changes its place, so that a press meets what one aimed at; one that joined only grows, and on the next page they gather behind the fish`, () => {
      const found = agents(count)
      const order = [found[4], found[1], found[5], found[0]]
      for (const [w, h] of sizes) {
        const at = (joined, more) => { const [scene, high] = chosenIn(found, joined, w, h); return place({ ...scene, ...more }, w, high) }
        const before = at([])
        assert.ok(Object.values(before.tiles).filter(([, , , o]) => o === 1).length === count)
        for (let n = 1; n <= order.length; n += 1) {
          const joined = order.slice(0, n)
          const { fish, tiles } = at(joined)
          assert.deepEqual([fish, ...found.map((id) => tiles[id].slice(0, 2))], [before.fish, ...found.map((id) => before.tiles[id].slice(0, 2))], `${w} x ${h}: one has moved when ${joined.at(-1)} joined`)
          for (const id of found) assert.ok(joined.includes(id) ? tiles[id][2] > before.tiles[id][2] * 1.1 : tiles[id][2] === before.tiles[id][2], `${w} x ${h}: the size of ${id}`)
        }
        const { fish, tiles } = at(order, { page: PAGE.model })
        const columns = order.map((id) => tiles[id][0])
        assert.ok(Math.max(...columns) < fish[0] && columns[2] < columns[0] && columns[3] < columns[1], `${w} x ${h}: they do not follow the fish`)
      }
    })
  }
  for (const school of [SCHOOL.around, SCHOOL.busy]) {
    caseTest('GUIDE-SCENE-EP-06', school, `DSH-NTR is ${school === SCHOOL.busy ? 'being installed' : 'not there'} → the known agents swim behind the fish, smaller and fainter to the back; nothing lies over another or leaves the scene`, () => {
      assert.deepEqual(wrongIn(SIZES, (w, h) => {
        const { places, drawn } = seen({ ...BASE, school }, w, h)
        const shown = KNOWN.map((id) => places.tiles[id]).filter((one) => one[3] > 0)
        const back = [...shown].sort((a, b) => b[0] - a[0])
        const grows = back.slice(1).filter((one, n) => one[2] > back[n][2] || one[3] > back[n][3])
        return [...(shown.length < 2 ? ['a school of ' + shown.length] : []), ...(back[0][0] > places.fish[0] ? ['one is ahead of the fish'] : []), ...(grows.length > 0 ? ['one farther back is larger or clearer'] : []), ...leaves(drawn, w, h, true), ...overlaps(drawn)]
      }), [])
    })
  }

  const MODELS = Object.freeze(['m1', 'm2', 'm3', 'm4', 'm5'])
  const LATER = Object.freeze([
    ['the models', { page: PAGE.model, pellets: MODELS }], ['one model at the mouth', { page: PAGE.model, pellets: MODELS, hold: 'm3' }], ['the last model at the mouth', { page: PAGE.model, pellets: MODELS, hold: 'm5' }], ['one model eaten', { page: PAGE.model, pellets: MODELS, eaten: 'm2' }],
    ['the provider form', { page: PAGE.model, pellets: MODELS, form: true }], ['no model', { page: PAGE.model }],
    ['a DSH not begun', { page: PAGE.dsh, kid: KID.here }], ['a DSH with its agents', { page: PAGE.dsh, kid: KID.here, pieces: 4, copied: true }], ['a DSH at the edge', { page: PAGE.dsh, kid: KID.edge, pieces: 4 }],
    ['the end', { page: PAGE.say }], ['the end with the small fish', { page: PAGE.say, kid: KID.here, pieces: 4 }],
  ])
  for (const [part, more] of LATER) {
    for (const count of [0, ...COUNTS]) {
      caseTest('GUIDE-SCENE-EP-07', `${part}, ${count} agents`, `${part}, ${count} agents joined, in each size → nothing lies over another, and but for the end of the school nothing leaves the scene`, () => {
        const joined = agents(count)
        assert.deepEqual(wrongIn(SIZES, (w, h) => {
          const { places, drawn } = seen({ ...BASE, ...more, found: joined, joined }, w, h)
          const lost = joined.filter((id) => places.tiles[id][3] !== 1)
          const out = leaves(drawn, w, h, true).filter((text) => !(more.kid === KID.edge && text.startsWith('kid')))
          return [...lost.map((id) => id + ' is not in the school'), ...out, ...overlaps(drawn)]
        }), [])
      })
    }
  }
  for (const [part, more] of [['to choose from', {}], ...MODELS.map((hold) => [hold + ' at the mouth', { hold }])]) {
    for (const [kind, sizes] of [['narrow', SIZES.filter(([w]) => w < NARROW)], ['wide', SIZES.filter(([w]) => w >= NARROW)]]) {
      caseTest('GUIDE-SCENE-BVA-12', `${part}, ${kind}`, `five models with names as long as they may be, ${part}, in each ${kind} size → no name leaves the scene, and none lies over another or the fish`, () => {
        assert.deepEqual(wrongIn(sizes, (w, h) => { const { drawn } = seen({ ...BASE, page: PAGE.model, pellets: MODELS, ...more }, w, h, true); return [...leaves(drawn, w, h), ...overlaps(drawn)] }), [])
      })
    }
  }
  caseTest('GUIDE-SCENE-DT-08', 'who is there', 'each page shows only what belongs to it: models on the model page alone, the small fish from the DSH page on and only once it is there, its agents once they are copied, and on a later page only agents that joined', () => {
    const at = { ...BASE, found: agents(3), joined: agents(2), pellets: MODELS, kid: KID.here, pieces: 4, copied: true }
    const shown = (more) => { const { tiles, copies, pellets, kid } = place({ ...at, ...more }, 860, 330); const count = (all) => Object.values(all).filter(([, , , o]) => o > 0).length; return [count(tiles), count(copies), count(pellets), kid[3] > 0] }
    assert.deepEqual([
      shown({ page: PAGE.agents, school: SCHOOL.choose }), shown({ page: PAGE.model }), shown({ page: PAGE.dsh }), shown({ page: PAGE.dsh, copied: false }), shown({ page: PAGE.dsh, kid: KID.away, copied: false }), shown({ page: PAGE.say }), shown({ page: PAGE.say, pieces: 0 }), shown({ page: PAGE.say, kid: KID.away }),
    ], [[3, 0, 0, false], [2, 0, 5, false], [2, 2, 0, true], [2, 0, 0, true], [2, 0, 0, false], [2, 0, 0, true], [2, 0, 0, false], [2, 0, 0, false]])
  })
  caseTest('GUIDE-SCENE-EP-13', 'another one', 'an agent of another kind is being set up → all keep their places, beside the fish as in rows of their own; those that joined are seen as before, the rest faint', () => {
    for (const [w, h] of SIZES) for (const count of [6, 24]) {
      const [found, joined] = [agents(count), agents(2)]
      const at = { ...BASE, school: SCHOOL.choose, found, joined }
      const [before, after] = [place(at, w, h).tiles, place({ ...at, other: true }, w, h).tiles]
      for (const id of found) assert.deepEqual([...after[id]], [...before[id].slice(0, 3), joined.includes(id) ? 1 : 0.16], `${w} x ${h}: ${id}`)
    }
  })
  caseTest('GUIDE-SCENE-ST-09', 'gone', 'all swim away from the last page → the fish, its school and the small fish are out of the scene to the right', () => {
    for (const [w, h] of SIZES) {
      const { drawn } = seen({ ...BASE, page: PAGE.say, found: agents(6), joined: agents(6), kid: KID.here, pieces: 4, gone: true }, w, h)
      assert.equal(drawn.length, 8)
      assert.deepEqual(drawn.filter(([name, one]) => !/ fbtest-[2-5]$/.test(name) && one.left < w - DRAWN.slack).map(([name, one]) => `${w}: ${name} at ${Math.round(one.left)}`), [])
    }
  })
  caseTest('GUIDE-SCENE-EP-10', 'the mouth', 'a model that is being tested waits right at the fish\'s mouth, and one that is eaten goes into the fish and is gone', () => {
    for (const [w, h] of SIZES) {
      const { places } = seen({ ...BASE, page: PAGE.model, pellets: MODELS, hold: 'm4' }, w, h)
      const nose = fishBox(places.fish).right
      const [x, y, k, o] = places.pellets.m4
      assert.ok(x - DRAWN.pellet.before - nose >= 0 && x - nose < 40 && y === places.fish[1], `${w} x ${h}: ${x - nose} px from the nose`)
      assert.deepEqual([k, o], [1, 1])
      const eaten = place({ ...BASE, page: PAGE.model, pellets: MODELS, eaten: 'm4' }, w, h)
      const [ex, ey, ek, eo] = eaten.pellets.m4
      const body = fishBox(eaten.fish)
      assert.ok(ex > body.left && ex < body.right && ey > body.top && ey < body.bottom && ek === 0 && eo === 0, 'not in the fish')
    }
  })

  const model = (provider, n) => ({ key: `${provider}/${n}`, provider, title: `${provider} ${n}` })
  const [A, B, C] = ['a', 'b', 'c'].map((provider) => Array.from({ length: 4 }, (_, n) => model(provider, n + 1)))
  for (const [part, models, chosen, wanted] of [
    ['none', [], [], []], ['one', [A[0]], [], ['a/1']], ['five of one provider', [...A, model('a', 5)], [], ['a/1', 'a/2', 'a/3', 'a/4', 'a/5']], ['six of one provider', [...A, model('a', 5), model('a', 6)], [], ['a/1', 'a/2', 'a/3', 'a/4', 'a/5']],
    ['three providers', [...A, ...B, ...C], [], ['a/1', 'a/2', 'b/1', 'b/2', 'c/1']], ['a small provider after a large one', [...A, B[0]], [], ['a/1', 'a/2', 'a/3', 'a/4', 'b/1']],
    ['the last one is chosen', [...A, ...B, ...C], ['c/4'], ['a/1', 'a/2', 'b/1', 'c/1', 'c/4']], ['two are chosen', [...A, ...B, ...C], ['c/4', 'a/4'], ['a/1', 'a/4', 'b/1', 'c/1', 'c/4']],
    ['the chosen one is gone, and no second', [...A.slice(0, 2)], ['x/1', undefined], ['a/1', 'a/2']],
  ]) {
    caseTest('GUIDE-SCENE-DT-11', part, `${part} → at most five models swim: the chosen ones, then one of each provider in turn, in the list's order`, () => {
      assert.deepEqual([...shownModels(models, chosen)].map(({ key }) => key), wanted)
    })
  }
}
