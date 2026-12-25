/** Stand-in of client.guide-motion.js for a page without layout or frames: the fish is where it is told to be at once, and nothing is drawn. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-motion.js',
  factory() {
    const nothing = () => {}
    const createFish = () => Object.freeze({
      appear: nothing, toStep: nothing, befriend: nothing, close: nothing, face: nothing, pop: nothing, calm: () => true,
      wait: (_ms, then) => setTimeout(then, 0), drop: clearTimeout, give: (_kind, _at, _color, then) => then?.(), goHome: nothing,
    })
    return { part: () => Object.freeze({ createFish, middle: () => [0, 0], pressedAt: () => [0, 0], GIFTS: Object.freeze({ chip: 'chip', piece: 'piece' }), PIECE_PATH: '', ACCENT: '', FISH_PX: 0 }) }
  },
})
