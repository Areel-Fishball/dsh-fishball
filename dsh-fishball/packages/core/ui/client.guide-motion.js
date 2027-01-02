/**
 * The guide's fish and all that flies to it (docs/design/first-run-guide.md). One frame loop moves everything by
 * transform and opacity with critically damped springs. A spring starts from the value and the speed on the
 * screen, so any change in the middle goes on without a jump, and nothing waits for an animation. The loop ends
 * when nothing moves. With reduced motion the fish fades from place to place and nothing flies. A part of
 * client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-motion.js',
  factory() {
    const SVG = 'http://www.w3.org/2000/svg'
    const FISH = Object.freeze({
      accent: '#EC0A6E', box: '1.6 4.6 17.8 17.8', px: 88,
      body: 'M7.4 16.6 L7.4 9.9 L11.3 5.6 L18.4 5.6 L18.4 12.7 L14.1 16.6 Z M7.4 16.6 L2.6 21.4 L7.4 21.4 Z',
      eye: Object.freeze({ x: 14.6, y: 7.4, size: 2 }),
      /** Rotation, width, height, x and y of the two squares the eye is drawn with. */
      eyes: Object.freeze({
        open: [[0, 1, 1, 0, 0], [0, 1, 1, 0, 0]],
        smile: [[45, 1.414, 0.424, 0.1, -0.2], [-45, 1.414, 0.424, -1.3, -0.2]],
        wide: [[0, 1.5, 1.5, -0.25, 0.25], [0, 1.5, 1.5, -0.25, 0.25]],
      }),
      /** How far the eye goes from its own place, in the drawing's units: small shifts, never across the head. */
      gaze: Object.freeze({ x: 0.7, y: 0.6 }),
      /** How fast each spring follows (1/s). x and y differ, so that it swims in a bow. */
      follow: Object.freeze({ x: 11, y: 9, mx: 9, my: 11, size: 9, home: 6, pop: 17, turn: 13, gaze: 14, eye: 20, glow: 9, show: 16 }),
      swimsAt: 40, fullSwim: 420, wiggle: Object.freeze({ side: 4, turn: 9, base: 4, perSpeed: 34 }), nose: 45,
    })
    const TAIL = Object.freeze({ count: 22, stepMs: 24, keepMs: 640, from: 25, angle: 135, width: 1.15, taper: 0.8, fade: 1.3, segment: 10, overlap: 0.7 })
    const CHIP = Object.freeze({ restMs: 420, wideMs: 1400, back: 170, pop: 3.5 })
    const GIFT = Object.freeze({ queueMs: 130, reach: 22, hurryMs: 50, hurry: 24, smileMs: 1000, pop: 5, nod: 260 })
    const FRIEND = Object.freeze({ roundMs: 1500, joinMs: 380, afterMs: 110, waitMs: 260, apartMs: 270, lookMs: 500, smileMs: 500, calmMs: 1500, calmGapPx: 34 })
    const ARRIVAL = Object.freeze({ waitMs: 420, smileMs: 3600, turnMs: 1300, nearPx: 2, slow: 30, deepPx: 600 })
    const LAYOUT = Object.freeze({
      narrow: 720, card: 460, crowded: 170,
      strip: Object.freeze({ size: 0.59, circle: 12, orbit: 37, friend: 0.72, y: 57, x: Object.freeze([0.2, 0.78, 0.2]) }),
      tight: Object.freeze({ size: 0.62, circle: 13, orbit: 50, friend: 0.8 }), wide: Object.freeze({ size: 0.82, circle: 18, orbit: 70, friend: 1 }),
    })
    const LOOP = Object.freeze({ maxStep: 0.04, first: 1 / 60, still: 0.6, frames: 12, gone: 0.02, busy: 99 })
    const HOME = Object.freeze({ px: 18, near: 7, checkMs: 30, calmMs: 200, startMs: 250, fadeMs: 240, pop: Object.freeze([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }]), popMs: 420 })
    const FADE_MS = 150
    const calmQuery = '(prefers-reduced-motion: reduce)'

    const spring = (v, w) => ({ v, to: v, s: 0, w })
    function step(p, dt) {
      const d = p.v - p.to
      const k = (p.s + p.w * d) * dt
      const e = Math.exp(-p.w * dt)
      p.s = (p.s - p.w * k) * e
      p.v = p.to + (d + k) * e
    }
    const clamp = (value) => Math.min(1, Math.max(0, value))
    const between = (a, b) => Math.hypot(a.v - a.to, b.v - b.to)
    function shape(tag, attributes, ...children) {
      const node = document.createElementNS(SVG, tag)
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
      node.append(...children)
      return node
    }
    const path = (d, attributes) => shape('path', { d, ...attributes })
    const drawing = (viewBox, ...children) => shape('svg', { viewBox, 'aria-hidden': 'true' }, ...children)

    function part({ GUIDE_CSS: C, WORDS }) {
      const chipDrawing = () => drawing('0 0 24 24',
        shape('rect', { x: 5.5, y: 5.5, width: 13, height: 13, rx: 2.5, fill: FISH.accent }), shape('rect', { x: 9.3, y: 9.3, width: 5.4, height: 5.4, rx: 1, fill: '#fff' }),
        path([8.5, 12, 15.5].flatMap((at) => [`M${at} 2.5v3`, `M${at} 18.5v3`, `M2.5 ${at}h3`, `M18.5 ${at}h3`]).join(''), { stroke: FISH.accent, 'stroke-width': 1.7, 'stroke-linecap': 'round' }))

      /** Where the fish waits beside each step but the last, whose page has a place for it, and how large it and its friends are there. */
      function layout() {
        const w = window.innerWidth
        const h = window.innerHeight
        if (w < LAYOUT.narrow) return { ...LAYOUT.strip, at: LAYOUT.strip.x.map((x) => [x * w, LAYOUT.strip.y]) }
        const gap = (w - LAYOUT.card) / 2
        const out = Math.max(gap / 2 + 4, gap - 130)
        const mid = h / 2
        const left = [out, mid - Math.min(150, h * 0.22)]
        return { ...(gap < LAYOUT.crowded ? LAYOUT.tight : LAYOUT.wide), at: [left, [w - out, mid - 20], left] }
      }
      const middle = (node) => { const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }
      /** Where a press came from: the pointer, or the middle of the button when the keyboard was used. */
      const pressedAt = (event) => (event.detail === 0 ? middle(event.currentTarget) : [event.clientX, event.clientY])

      /**
       * One fish over the page, in a layer of its own on `<body>`: it outlives the guide's page, because it swims
       * on to the main session's row after the guide has closed. `close()` takes everything away.
       */
      function createFish() {
        const query = window.matchMedia(calmQuery)
        const calm = () => query.matches
        const layer = document.createElement('div')
        layer.className = C.fx
        layer.setAttribute('aria-hidden', 'true')
        const F = FISH.follow
        const eye = [0, 1].map(() => shape('rect', { x: FISH.eye.x, y: FISH.eye.y, width: FISH.eye.size, height: FISH.eye.size, fill: FISH.accent }))
        const gazing = shape('g', {}, ...eye)
        const body = document.createElement('div')
        body.className = C.fish
        body.append(drawing(FISH.box, path(FISH.body, { fill: 'currentColor' }), gazing))
        const tail = Array.from({ length: TAIL.count }, () => { const t = document.createElement('div'); t.className = C.tail; return t })
        layer.append(...tail.toReversed(), body)
        document.body.append(layer)

        const f = {
          x: spring(0, F.x), y: spring(0, F.y), mx: spring(0, F.mx), my: spring(0, F.my), size: spring(1, F.size), pop: spring(1, F.pop), turn: spring(0, F.turn),
          gx: spring(0, F.gaze), gy: spring(0, F.gaze), glow: spring(0, F.glow), show: spring(1, F.show), eye: FISH.eyes.open.map((r) => r.map((v) => spring(v, F.eye))), phase: 0, spinUntil: 0, turnDue: false, turnFrom: -Infinity, px: 0, py: 0,
        }
        const trail = []
        const gifts = new Set()
        const friends = []
        const timers = new Set()
        let running = false
        let last = 0
        let quiet = 0
        let mood
        let swimming
        let arrival
        let closed = false
        const wait = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); fn() }, ms); timers.add(id); return id }
        const drop = (id) => { clearTimeout(id); timers.delete(id) }
        const wake = () => { if (!running && !closed) { running = true; last = 0; requestAnimationFrame(frame) } }

        function face(name, ms) {
          FISH.eyes[name].forEach((r, i) => r.forEach((v, j) => { f.eye[i][j].to = v }))
          drop(mood)
          if (ms) mood = wait(ms, () => face('open'))
          if (calm()) for (const p of f.eye.flat()) { p.v = p.to; p.s = 0 }
          wake()
        }
        const gaze = (x, y) => { f.gx.to = x; f.gy.to = y; wake() }
        const lookAt = (x, y) => { const dx = x - f.x.v; const dy = y - f.y.v; const d = Math.hypot(dx, dy) || 1; gaze(dx / d * FISH.gaze.x, dy / d * FISH.gaze.y) }
        /** Everything is at its end at once. */
        function settle() {
          for (const p of [f.mx, f.my, f.size, f.pop, f.turn, f.gx, f.gy, f.glow, ...f.eye.flat()]) { p.v = p.to; p.s = 0 }
          f.x.v = f.mx.v; f.y.v = f.my.v; f.x.s = f.y.s = 0
        }
        function swim([x, y], size) {
          if (calm()) {
            if (Math.hypot(f.mx.to - x, f.my.to - y) < 1 && f.size.to === size) return
            f.show.to = 0
            drop(swimming)
            swimming = wait(FADE_MS, () => { f.mx.to = x; f.my.to = y; f.size.to = size; settle(); f.show.to = 1; wake() })
          } else { f.mx.to = x; f.my.to = y; f.size.to = size }
          wake()
        }
        const dismiss = (p) => { if (!p.gone) { p.gone = true; p.o.to = 0; p.k.to = 0.2; wake() } }

        /** The light: a ribbon through the places where the tail has just been. */
        function drawTail(now, k, angle, facing) {
          trail.unshift({ at: now, x: f.px + Math.cos(angle) * TAIL.from * k * facing, y: f.py + Math.sin(angle) * TAIL.from * k })
          while (trail.length > 2 && now - trail.at(-1).at > TAIL.keepMs) trail.pop()
          let i = 0
          const spot = (t) => {
            while (i < trail.length - 2 && trail[i + 1].at > t) i++
            const p = trail[i]
            const q = trail[i + 1] ?? p
            const u = p.at === q.at ? 0 : clamp((p.at - t) / (p.at - q.at))
            return [p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u]
          }
          let from = spot(now)
          tail.forEach((node, n) => {
            const to = spot(now - (n + 1) * TAIL.stepMs)
            const dx = to[0] - from[0]
            const dy = to[1] - from[1]
            const length = Math.hypot(dx, dy)
            const age = n / TAIL.count
            node.style.transform = `translate(${from[0].toFixed(2)}px,${from[1].toFixed(2)}px) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scale(${((length + TAIL.overlap) / TAIL.segment).toFixed(4)},${(k * TAIL.width * (1 - age * TAIL.taper)).toFixed(4)})`
            node.style.opacity = length < 0.05 ? '0' : (Math.min(1, f.glow.v) * (1 - age) ** TAIL.fade).toFixed(3)
            from = to
          })
        }
        function drawGift(o, now, dt) {
          const age = now - o.at
          if (age > o.restMs) {
            const hurry = Math.min(GIFT.hurry, (age - o.restMs) / GIFT.hurryMs)
            o.mx.to = f.px; o.my.to = f.py; o.mx.w = 9 + hurry; o.my.w = 11 + hurry; o.x.w = o.y.w = 13 + hurry
          }
          for (const p of [o.mx, o.my, o.x, o.y, o.k, o.o]) step(p, dt)
          o.x.to = o.mx.v; o.y.to = o.my.v
          if (!o.taken && age > o.restMs && Math.hypot(o.x.v - f.px, o.y.v - f.py) < GIFT.reach) { o.taken = true; o.k.to = 0; o.k.w = 22; o.o.to = 0; o.take() }
          o.node.style.transform = `translate(${o.x.v.toFixed(2)}px,${o.y.v.toFixed(2)}px) scale(${Math.max(0, o.k.v).toFixed(4)})`
          o.node.style.opacity = clamp(o.o.v).toFixed(3)
          if (o.taken && o.o.v < LOOP.gone) { o.node.remove(); gifts.delete(o) }
        }
        function drawFriend(p, now, dt, place) {
          const t = now - p.start
          const angle = p.from + clamp((t - FRIEND.joinMs) / FRIEND.roundMs) * 2 * Math.PI
          if (t > 0 && !p.gone) {
            const hurry = Math.min(14, t / 60)
            p.mx.to = f.x.v + Math.cos(angle) * place.orbit; p.my.to = f.y.v + Math.sin(angle) * place.orbit; p.k.to = place.friend
            p.mx.w = p.my.w = 11 + hurry; p.x.w = p.y.w = 14 + hurry
          }
          if (t > FRIEND.joinMs + FRIEND.roundMs + FRIEND.afterMs) dismiss(p)
          for (const q of [p.mx, p.my, p.x, p.y, p.k, p.o]) step(q, dt)
          p.x.to = p.mx.v; p.y.to = p.my.v
          p.node.style.transform = `translate(${p.x.v.toFixed(2)}px,${p.y.v.toFixed(2)}px) scale(${Math.max(0, p.k.v).toFixed(4)})`
          p.node.style.opacity = clamp(p.o.v).toFixed(3)
          if (p.gone && p.o.v < LOOP.gone) { p.node.remove(); friends.splice(friends.indexOf(p), 1) }
        }
        function frame(now) {
          if (closed) return
          const dt = last ? Math.min(LOOP.maxStep, (now - last) / 1000) : LOOP.first
          last = now
          const still = calm()
          const place = layout()
          // The place it swims to is smoothed once more, so that it starts softly.
          const spin = now < f.spinUntil && !still
          const a = now / FRIEND.roundMs * 2 * Math.PI
          f.x.to = f.mx.v + (spin ? Math.cos(a) * place.circle : 0)
          f.y.to = f.my.v + (spin ? Math.sin(a) * place.circle : 0)
          for (const p of [f.mx, f.my, f.x, f.y, f.size, f.pop, f.turn, f.gx, f.gy, f.glow, f.show, ...f.eye.flat()]) step(p, dt)
          const speed = Math.hypot(f.x.s, f.y.s)
          const swims = speed > FISH.swimsAt && !still
          const effort = Math.min(1, speed / FISH.fullSwim)
          f.phase += dt * (FISH.wiggle.base + speed / FISH.wiggle.perSpeed)
          // It turns its head where it goes, on the axis it is drawn on, and straightens up when it slows down.
          const heading = swims ? Math.atan2(f.y.s, f.x.s) * 180 / Math.PI + FISH.nose : 0
          f.turn.to = f.turn.v + ((heading - f.turn.v) % 360 + 540) % 360 - 180
          f.glow.to = swims ? 1 : 0
          const side = Math.sin(f.phase) * effort * FISH.wiggle.side
          f.px = f.x.v + (speed ? -f.y.s / speed : 0) * side
          f.py = f.y.v + (speed ? f.x.s / speed : 0) * side
          const k = f.size.v * Math.max(0.5, f.pop.v)
          const turn = f.turn.v + Math.cos(f.phase) * effort * FISH.wiggle.turn
          // Its turn on arrival, about the upright axis of the screen, once it has come to rest; flat again at the end.
          if (f.turnDue && speed < ARRIVAL.slow && Math.hypot(f.x.v - f.mx.to, f.y.v - f.my.to) < ARRIVAL.nearPx) { f.turnDue = false; f.turnFrom = now; f.pop.s = CHIP.pop }
          const u = clamp((now - f.turnFrom) / ARRIVAL.turnMs)
          const turning = u < 1
          const yaw = turning ? u * u * (3 - 2 * u) * 360 : 0
          const upright = turning ? ` perspective(${ARRIVAL.deepPx}px) rotateY(${yaw.toFixed(2)}deg)` : ''
          body.style.transform = `translate(${f.px.toFixed(2)}px,${f.py.toFixed(2)}px)${upright} rotate(${turn.toFixed(2)}deg) scale(${k.toFixed(4)})`
          body.style.opacity = clamp(f.show.v).toFixed(3)
          gazing.style.transform = `translate(${f.gx.v.toFixed(3)}px,${f.gy.v.toFixed(3)}px)`
          eye.forEach((node, i) => { const [r, w, h, x, y] = f.eye[i].map((p) => p.v); node.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${w},${h})` })
          drawTail(now, k, (turn + TAIL.angle) * Math.PI / 180, Math.cos(yaw * Math.PI / 180))
          let busy = speed + Math.abs(f.turn.v % 360) / 9 + f.glow.v * 9 + between(f.mx, f.my) + (spin || turning ? LOOP.busy : 0) + (gifts.size + friends.length) * LOOP.busy
          for (const p of [f.size, f.pop, f.gx, f.gy, f.show, ...f.eye.flat()]) busy += Math.abs(p.s) * 3 + Math.abs(p.v - p.to) * 9
          for (const o of [...gifts]) drawGift(o, now, dt)
          for (const p of [...friends]) drawFriend(p, now, dt, place)
          quiet = busy > LOOP.still ? 0 : quiet + 1
          if (quiet > LOOP.frames) { running = false; quiet = 0; trail.length = 0; return }
          requestAnimationFrame(frame)
        }

        /** The chip of the chosen model from (x, y): the fish looks at it, takes it in, smiles, and it is gone. `then` runs once it is taken. */
        function give([x, y], then) {
          if (calm()) { face('smile', GIFT.smileMs); then?.(); return }
          const node = document.createElement('div')
          node.className = C.gift + ' ' + C.chip
          node.append(chipDrawing())
          layer.append(node)
          const ahead = [...gifts].filter((o) => !o.taken).length
          const o = {
            node, at: performance.now(), restMs: CHIP.restMs + ahead * GIFT.queueMs,
            x: spring(x, 13), y: spring(y, 13), mx: spring(x, 9), my: spring(y, 11), k: spring(0.2, 14), o: spring(0, 24),
            take() { f.pop.s = GIFT.pop; f.my.s -= GIFT.nod; face('smile', GIFT.smileMs); gaze(0, 0); then?.() },
          }
          o.k.to = 1.05; o.k.s = 9; o.o.to = 1
          gifts.add(o)
          lookAt(x, y)
          const d = Math.hypot(x - f.x.v, y - f.y.v) || 1
          face('wide', CHIP.wideMs)
          f.pop.s = CHIP.pop; f.mx.s -= (x - f.x.v) / d * CHIP.back; f.my.s -= (y - f.y.v) / d * CHIP.back
          wake()
        }
        /** A connected agent becomes a friend: its picture comes over, goes round the fish once, and is gone. */
        function befriend(picture, color, [x, y]) {
          const still = calm()
          const place = layout()
          const now = performance.now()
          const node = document.createElement('div')
          node.className = C.gift + ' ' + C.icon
          const ready = picture.startsWith('data:')
          if (ready) { node.className += ' ' + C.mark; node.style.backgroundImage = `url("${picture}")` } else node.style.background = color
          if (!ready) node.append(drawing('0 0 24 24', path(picture, { fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))
          layer.append(node)
          const before = friends.filter((p) => !p.gone)
          // Several at once start one after another, so that each stays readable.
          const start = Math.max(now + FRIEND.waitMs, ...before.map((p) => p.start + FRIEND.apartMs))
          const at = still ? [f.mx.to + (before.length - 0.5) * FRIEND.calmGapPx * place.friend, f.my.to + place.orbit] : [x, y]
          const p = { node, start: still ? Infinity : start, from: Math.atan2(y - f.y.v, x - f.x.v), x: spring(at[0], 14), y: spring(at[1], 14), mx: spring(at[0], 11), my: spring(at[1], 11), k: spring(still ? place.friend : 0.2, 12), o: spring(0, 20) }
          p.k.to = still ? place.friend : 1
          p.o.to = 1
          friends.push(p)
          if (still) { face('smile', FRIEND.calmMs); wait(FRIEND.calmMs, () => dismiss(p)); wake(); return }
          p.k.s = 9
          f.spinUntil = start + FRIEND.joinMs + FRIEND.roundMs
          lookAt(x, y)
          wait(FRIEND.lookMs, () => { if (gifts.size === 0) gaze(0, 0) })
          face('smile', f.spinUntil - now + FRIEND.smileMs)
        }

        const toStep = (n) => { const place = layout(); drop(arrival); f.turnDue = false; gaze(0, 0); swim(place.at[n], place.size) }
        /** To a place of the page itself, `px` large. */
        const rest = (at, px) => swim(at, px / FISH.px)
        /** The setup is done: where it comes to rest it turns once about its upright axis, like a coin, and smiles. */
        function arrive() {
          gaze(0, 0)
          face('smile', ARRIVAL.smileMs)
          if (!calm()) arrival = wait(ARRIVAL.waitMs, () => { f.turnDue = true; wake() })
        }
        /** Reduced motion switched on in the middle: the turn and its swelling are over, and do not come back. */
        function calmed() {
          if (!calm()) return
          drop(arrival)
          f.turnDue = false
          if (f.turnFrom > -Infinity) { f.turnFrom = -Infinity; f.pop.v = f.pop.to; f.pop.s = 0 }
          wake()
        }
        /** Puts it at a place at once: where the app's own page drew the same mark, else in the middle. */
        function appear({ x, y, size }) {
          f.mx.to = x; f.my.to = y; f.size.to = size / FISH.px
          settle()
          wake()
        }
        function close() {
          closed = true
          for (const id of timers) clearTimeout(id)
          window.removeEventListener('resize', moved)
          query.removeEventListener('change', calmed)
          layer.remove()
        }
        /** Swims to `find()` (the main session's picture in the sidebar), says where it lives, and goes. */
        function goHome(find, lang) {
          for (const p of friends) dismiss(p)
          drop(arrival)
          f.spinUntil = 0
          f.turnDue = false
          gaze(0, 0)
          face('open')
          const target = () => { const node = find(); const r = node?.getBoundingClientRect(); return r !== undefined && r.width > 0 && r.right > 0 ? node : null }
          home = () => { const node = target(); if (node !== null) swim(middle(node), HOME.px / FISH.px) }
          if (target() === null) { f.show.to = 0; wake(); wait(HOME.fadeMs * 2, close); return }
          f.size.w = F.home
          home()
          const land = () => {
            const node = target()
            if (node === null) return close()
            if (!calm() && Math.hypot(f.px - f.mx.to, f.py - f.my.to) > HOME.near) { home(); wait(HOME.checkMs, land); return }
            f.show.to = 0
            wake()
            if (!calm()) node.animate(HOME.pop, { duration: HOME.popMs, easing: 'ease-out' })
            say(node, lang)
          }
          wait(calm() ? HOME.calmMs : HOME.startMs, land)
        }
        function say(node, lang) {
          const note = document.createElement('button')
          note.type = 'button'
          note.className = C.note
          note.textContent = WORDS[lang].note
          layer.removeAttribute('aria-hidden')
          layer.setAttribute('role', 'status')
          layer.append(note)
          // Beside the whole row, so that its name stays readable.
          home = () => { const [, y] = middle(node); note.style.transform = `translate(${(node.closest('button') ?? node).getBoundingClientRect().right + C.noteGapPx}px,${y - note.offsetHeight / 2}px)` }
          home()
          requestAnimationFrame(() => { note.style.opacity = '1' })
          const leave = () => { note.style.opacity = '0'; wait(HOME.fadeMs, close) }
          note.onclick = leave
          // In a narrow window the note would lie on the reply, so it leaves before one can be there.
          wait(window.innerWidth < LAYOUT.narrow ? C.noteNarrowMs : C.noteMs, leave)
        }
        let home = () => {}
        const moved = () => home()
        window.addEventListener('resize', moved)
        query.addEventListener('change', calmed)
        return Object.freeze({ appear, toStep, rest, arrive, give, befriend, goHome, close, face, calm, wait, drop, pop() { f.pop.s = CHIP.pop; wake() } })
      }
      return Object.freeze({ createFish, middle, pressedAt, ACCENT: FISH.accent, FISH_PX: FISH.px })
    }
    return { part }
  },
})
