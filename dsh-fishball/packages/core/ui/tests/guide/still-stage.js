/**
 * Stand-in of client.guide-motion.js for a page without layout: nothing moves and nothing is drawn. The page hears of it where it has the hooks:
 * `window.fbtestAppeared` of the place where the fish was put by hand, `window.fbtestShown` of each scene, `window.fbtestMoved` of every smile,
 * gulp, spit, go and leave. All are at home after a moment; `window.fbtestHome` says whether the picture there is found.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-motion.js',
  factory() {
    const told = (name) => (...args) => { window.fbtestMoved?.(name, args) }
    const createStage = () => Object.freeze({
      calm: () => true, wait: (_ms, then) => setTimeout(then, 0), scene() {}, sea() {}, node: () => () => {},
      appear: ({ x, y, size } = { x: window.innerWidth / 2, y: window.innerHeight / 2, size: 88 }) => { window.fbtestAppeared({ x, y, size }) },
      show: (at) => window.fbtestShown?.(at), go: told('go'), smile: told('smile'), gulp: told('gulp'), spit: told('spit'), close: told('close'),
      leave(find, then) { told('leave')(); const home = find(); setTimeout(() => then(window.fbtestHome ? home : undefined), 300) },
    })
    return { part: () => Object.freeze({ createStage, sayHome: told('sayHome') }) }
  },
})
