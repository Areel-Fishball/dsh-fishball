/**
 * Where everything of the guide stands, without any drawing: one fish and a school behind it swim through four pages, and each page is a set of
 * places (docs/design/first-run-guide.md). Nothing is made or removed between pages, it only gets another place, and client.guide-motion.js
 * moves it there. A place is `[x, y, scale, opacity]` in the pixels of the scene. A part of client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-scene.js',
  factory() {
    /** The guide's pages. */
    const PAGE = Object.freeze({ agents: 0, model: 1, dsh: 2, say: 3 })
    /** The first page: a school that swims in place, the same while DSH-NTR is being installed, and the agents to choose from. */
    const SCHOOL = Object.freeze({ around: 'around', busy: 'busy', choose: 'choose' })
    /** Where the small fish of the DSH is: not there, in the page, or looking in from the edge. */
    const KID = Object.freeze({ away: 'away', here: 'here', edge: 'edge' })
    /** The sizes that the scene is drawn for, in pixels; a smaller one shrinks it, a larger one lets it grow to `most`. */
    const SIZE = Object.freeze({ width: 860, height: 330, narrow: 640, most: 1.25, least: 0.56, leastNarrow: 0.62, leastWide: 0.7 })
    /** An agent's tile with the room that its name and its state take. */
    const TILE = Object.freeze({ width: 112, height: 104, edge: 48, top: 130, gone: -90, least: 76 })
    const ROWS = Object.freeze([2, 3, 2, 3, 2, 2])
    const SHOWN_MODELS = 5
    const SPOTS = Object.freeze({
      narrow: Object.freeze([[0.57, 0.31], [0.62, 0.45], [0.56, 0.59], [0.63, 0.73], [0.57, 0.87]]),
      wide: Object.freeze([[0.63, 0.24], [0.76, 0.37], [0.62, 0.52], [0.77, 0.65], [0.65, 0.8]]),
    })

    const isNarrow = (w) => w < SIZE.narrow
    const unit = (w, h) => Math.max(SIZE.least, Math.min(SIZE.most, w / SIZE.width, h / SIZE.height))
    /** A small school in two staggered rows behind a fish at (x, y). */
    const follow = (ids, x, y, s, size, gap = 78) => Object.fromEntries(ids.map((id, n) => [id, [x - (118 + Math.floor(n / 2) * gap + (n % 2 ? gap * 0.42 : 0)) * s, y + (n % 2 ? 34 : -34) * s, size, 1]]))

    /** Staggered rows behind the fish, which grow smaller and fainter to the back. */
    function around(ids, [x, y], s) {
      const spot = (n) => {
        let column = 0
        for (let left = n; ; left -= ROWS[column % ROWS.length], column += 1) if (left < ROWS[column % ROWS.length]) return [column, left, ROWS[column % ROWS.length]]
      }
      return Object.fromEntries(ids.map((id, n) => {
        const [column, row, rows] = spot(n)
        const [at, k] = [x - (160 + column * 88) * s, 1 - column * 0.075]
        return [id, [at, y + (row - (rows - 1) / 2) * 92 * s, k * s, at < 30 ? 0 : Math.max(0.16, 1 - (1 - k) * 2.3)]]
      }))
    }
    /** How many columns of tiles two rows behind the fish can hold, and the room of one; a name needs `least` of it. */
    function behind(count, w, h) {
      const narrow = isNarrow(w)
      const s = Math.max(unit(w, h), narrow ? SIZE.leastNarrow : SIZE.leastWide)
      const fish = narrow ? w - 84 * Math.max(s, 0.7) : w * 0.79
      const first = fish - (narrow ? 146 : 176) * s
      const gap = (narrow ? 98 : 132) * s
      const columns = Math.ceil(count / 2)
      return { s, fish, first, gap, fits: gap >= TILE.least && first - (columns - 1) * gap - 34 * s >= TILE.edge }
    }
    const grid = (count, w) => { const columns = Math.max(1, Math.floor((w - TILE.edge / 2) / TILE.width)); return { columns, rows: Math.ceil(count / columns) } }
    /** How high the scene has to be for `count` agents to choose from, or 0 when any height does: more than stand behind the fish have rows of their own, under it. */
    const needs = (count, w, h) => (behind(count, w, h).fits ? 0 : TILE.top + grid(count, w).rows * TILE.height)
    /**
     * The agents to choose from. Each keeps its place, for an agent joins seconds after the press, while one is aiming at the next: one that joined
     * only grows. They gather behind the fish on the way to the next page. `other`: one of another kind is being set up, and who has not joined is faint.
     */
    function choose({ found, joined, other }, w, h) {
      const narrow = isNarrow(w)
      const size = (id, k) => k * (joined.includes(id) ? 1.12 : 0.94)
      const shows = (id) => (other && !joined.includes(id) ? 0.16 : 1)
      const { s, fish, first, gap, fits } = behind(found.length, w, h)
      if (!fits) {
        const { columns } = grid(found.length, w)
        const room = w / columns
        return { fish: [w / 2, TILE.top * 0.46, 5], room, tiles: Object.fromEntries(found.map((id, n) => [id, [(n % columns + 0.5) * room, TILE.top + (Math.floor(n / columns) + 0.3) * TILE.height, size(id, 0.76), shows(id)]])) }
      }
      const mid = h * 0.5
      const rows = (h > 300 ? 124 : 114) * s
      const put = (id, n) => [id, [first - Math.floor(n / 2) * gap - (n % 2 ? 34 * s : 0), mid - 10 * s + (n % 2 ? 0.5 : -0.5) * rows, size(id, s), shows(id)]]
      return { fish: [fish, mid, s * (narrow ? 7.4 : 9)], room: gap, tiles: Object.fromEntries(found.map(put)) }
    }
    function agentsPage(at, w, h) {
      const { school, known } = at
      if (school === SCHOOL.choose) return choose(at, w, h)
      const narrow = isNarrow(w)
      const s = Math.max(unit(w, h), narrow ? SIZE.leastNarrow : SIZE.leastWide)
      const fish = [narrow ? w - 84 * Math.max(s, 0.7) : w * (school === SCHOOL.busy ? 0.765 : 0.735), h * 0.54]
      return { fish: [...fish, s * (narrow ? 7.6 : 9.8)], tiles: around(known, fish, s) }
    }

    /**
     * The places of a page, `w` by `h` pixels. `at`: the `page`; its `school`; the agents that are `known` by their marks, `found`, which stand on the first page, and
     * `joined`; `other`: an agent of another kind is being set up there; the `pellets`, the models that are shown, of which one may be on `hold` at the mouth or `eaten`; `form`: one adds a provider; `kid`, where
     * the DSH's fish is, and whether it has all its `pieces`; `copied`: it has agents of its own; `gone`: all swim away.
     */
    function place(at, w, h) {
      const { page, known, found, joined, pellets, hold, eaten, form, kid, pieces, copied, gone } = at
      const u = unit(w, h)
      const all = [...new Set([...known, ...found])]
      const hide = (y) => Object.fromEntries(all.map((id) => [id, [TILE.gone, y, 0.5, 0]]))
      const away = { pellets: {}, copies: {}, kid: [-160, h * 0.72, 4.4 * u, 0] }
      if (page === PAGE.agents) { const first = agentsPage(at, w, h); return { ...away, ...first, tiles: { ...hide(h * 0.5), ...first.tiles } } }
      if (page === PAGE.model) {
        const [x, y] = [w * (isNarrow(w) ? 0.34 : 0.42), h * 0.54]
        const spots = isNarrow(w) ? SPOTS.narrow : SPOTS.wide
        const spot = (id, n) => (id === eaten ? [x + 60 * u, y, 0, 0] : id === hold ? [x + 89 * u + 17, y, 1, 1] : [(hold ? Math.min(0.8, spots[n][0] + 0.08) : spots[n][0]) * w, spots[n][1] * h, 1, form ? 0.16 : hold ? (isNarrow(w) ? 0.1 : 0.3) : 1])
        return { ...away, fish: [x, y, 8.4 * u], tiles: { ...hide(y), ...follow(joined, x - 18 * u, y, u, 0.62 * u) }, pellets: Object.fromEntries(pellets.map((id, n) => [id, spot(id, n)])) }
      }
      if (page === PAGE.dsh) {
        const [x, y, kx, ky] = [w * 0.8, h * 0.34, w * (isNarrow(w) ? 0.5 : 0.47), h * 0.74]
        return { ...away, fish: [x, y, 7.4 * u], tiles: { ...hide(y), ...follow(joined, x - 8 * u, y, u, 0.6 * u) },
          kid: kid === KID.away ? away.kid : kid === KID.edge ? [12 * u, ky, 4.9 * u, 0.5] : [kx, ky, 4.9 * u, 1], copies: copied ? follow(joined, kx + 26 * u, ky, u * 0.82, 0.46 * u, 66) : {} }
      }
      const [x, y, out] = [w * 0.66, h * 0.45, gone ? w + 260 : 0]
      const school = Object.entries(follow(joined, x - 26 * u, y, u, 0.72 * u, 92)).map(([id, [a, b, k, o]]) => [id, [a + out, b, k, o]])
      return { ...away, fish: [x + out, y, 9.4 * u], tiles: { ...hide(y), ...Object.fromEntries(school) }, kid: [x - 52 * u + out, y + 108 * u, 3.8 * u, pieces && kid !== KID.away ? 1 : 0] }
    }

    /** The few models that swim on the page: those that are chosen, then one of each provider in turn. All of them are in the list below. */
    function shownModels(models, chosen) {
      const first = models.filter(({ key }) => chosen.includes(key))
      const groups = [...Map.groupBy(models.filter(({ key }) => !chosen.includes(key)), ({ provider }) => provider).values()]
      const rest = Array.from({ length: SHOWN_MODELS }, (_, n) => groups.map((group) => group[n])).flat().filter(Boolean)
      const shown = [...first, ...rest].slice(0, SHOWN_MODELS)
      return models.filter((model) => shown.includes(model))
    }

    /** The fish looks up to the right in its drawing; here it looks along the x axis, turned by `turn` degrees. */
    const FISH = Object.freeze({
      turned: 45, middle: Object.freeze([10.9, 13.1]),
      /** The body with its fin, as the whole fish and as the pieces that the DSH's one is built of, one for each step of an installation; its eye is the last. */
      body: 'M7.4 16.6L7.4 9.9L11.3 5.6L18.4 5.6L18.4 12.7L14.1 16.6ZM7.4 16.6L2.6 21.4L7.4 21.4Z',
      pieces: Object.freeze(['M7.4 16.6L2.6 21.4L7.4 21.4Z', 'M7.4 16.6L7.4 9.9L11.3 5.6L14.1 16.6Z', 'M11.3 5.6L18.4 5.6L18.4 12.7L14.1 16.6Z']),
      /** From where each piece comes, in the drawing's units. */
      from: Object.freeze([[-1.6, 1.6], [-1, -1], [1.3, -1.3], [0, 0]]),
    })
    const fishAt = (x, y, k, turn) => `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(FISH.turned + turn).toFixed(2)}) scale(${k.toFixed(3)}) translate(${-FISH.middle[0]} ${-FISH.middle[1]})`
    /** The body's swing in degrees while it swims, and the two tips of the fin in the drawing's units from the middle, for a fish that looks right. */
    const wag = (t) => Math.sin(t * 6.2) * 7
    const FIN = Object.freeze([[-11.74, 0], [-8.34, 3.39]])
    const LIGHT = Object.freeze({ points: 20, seconds: 0.6, flow: 19 })
    /** The light that the fin throws: each point left one of its tips `age` seconds ago, where the tip was then, and has drifted back since. */
    function ribbon(x, y, k, t, swim) {
      const [up, down] = [[], []]
      for (let i = 0; i <= LIGHT.points; i += 1) {
        const u = i / LIGHT.points
        const age = u * LIGHT.seconds * swim
        const a = wag(t - age) * swim * Math.PI / 180
        const [c, s] = [Math.cos(a), Math.sin(a)]
        const [p, q] = FIN.map(([fx, fy]) => [x + (fx * c - fy * s) * k - LIGHT.flow * k * age, y + (fx * s + fy * c) * k])
        const middle = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
        const width = (1 - u) ** 1.2
        for (const [side, edge] of [[up, p], [down, q]]) side.push(middle.map((value, axis) => (value + (edge[axis] - value) * width).toFixed(1)).join(' '))
      }
      return 'M' + [...up, ...down.reverse()].join('L') + 'Z'
    }
    /** A slow wave that runs through the school from the front to the back: `[x, y, degrees]`. */
    const sway = (n, x, t, much = 1) => { const a = t * 1.15 + x * 0.011 + (n % 3) * 0.5; return [Math.cos(a * 0.8) * 2.4 * much, Math.sin(a) * 5 * much, Math.sin(a + 0.7) * 3 * much] }
    const FEAR = Object.freeze({ reach: 150, quickest: 900 })
    /** How far one is driven from the pointer. `dx`, `dy`: from the pointer to it; `vx`, `vy`: the pointer's speed. */
    function flee(dx, dy, vx, vy) {
      const distance = Math.hypot(dx, dy) || 1
      if (distance > FEAR.reach) return [0, 0]
      const speed = Math.hypot(vx, vy)
      const near = (1 - distance / FEAR.reach) ** 1.4
      const quick = Math.min(1, speed / FEAR.quickest)
      const [aside, along] = [near * (34 + quick * 88), near * quick * 40]
      return [dx / distance * aside + vx / (speed || 1) * along, dy / distance * aside + vy / (speed || 1) * along]
    }
    return { part: () => Object.freeze({ PAGE, SCHOOL, KID, SCENE: Object.freeze({ place, needs, shownModels, fishAt, wag, ribbon, sway, flee, FISH }) }) }
  },
})
