/** Stand-in of client.guide-motion.js for a page without layout: the fish is where it is told to be at once, and nothing is drawn. The page hears where (page.mjs `appeared`), and `window.fbtestBefriend`, `window.fbtestGave` and `window.fbtestMoved`, where a page has them, of every friend, of every chip and of every toStep, arrive and rest. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-motion.js',
  factory() {
    const nothing = () => {}
    const moved = (name) => (...args) => { window.fbtestMoved?.(name, args) }
    const createFish = () => Object.freeze({
      appear: ({ x, y, size }) => { window.fbtestAppeared({ x, y, size }) }, toStep: moved('toStep'), arrive: moved('arrive'), rest: moved('rest'), befriend: () => window.fbtestBefriend?.(), close: nothing, face: nothing, pop: nothing, calm: () => true,
      wait: (_ms, then) => setTimeout(then, 0), drop: clearTimeout, give: (place, then) => { window.fbtestGave?.([...place]); then?.() }, goHome: nothing,
    })
    return { part: () => Object.freeze({ createFish, middle: () => [0, 0], pressedAt: () => [0, 0], ACCENT: '', FISH_PX: 40 }) }
  },
})
