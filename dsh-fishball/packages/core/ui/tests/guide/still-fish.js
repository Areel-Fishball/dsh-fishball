/** Stand-in of client.guide-motion.js for a page without layout: the fish is where it is told to be at once, and nothing is drawn. The page hears where (page.mjs `appeared`), and `window.fbtestBefriend` and `window.fbtestGave`, where a page has them, of every friend and of every chip. */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-motion.js',
  factory() {
    const nothing = () => {}
    const createFish = () => Object.freeze({
      appear: ({ x, y, size }) => { window.fbtestAppeared({ x, y, size }) }, toStep: nothing, befriend: () => window.fbtestBefriend?.(), close: nothing, face: nothing, pop: nothing, calm: () => true,
      wait: (_ms, then) => setTimeout(then, 0), drop: clearTimeout, give: (place, then) => { window.fbtestGave?.([...place]); then?.() }, goHome: nothing,
    })
    return { part: () => Object.freeze({ createFish, middle: () => [0, 0], pressedAt: () => [0, 0], ACCENT: '', FISH_PX: 40 }) }
  },
})
