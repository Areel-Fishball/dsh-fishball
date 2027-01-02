/**
 * What moves in the guide (docs/design/first-run-guide.md): one frame loop swims everything to the places that client.guide-scene.js names, by
 * transform and opacity with critically damped springs. A spring starts from the value and the speed on the screen, so any change in the middle
 * goes on without a jump, and nothing waits for an animation. The loop ends while the window is hidden, and with reduced motion as soon as all
 * stand in their places, where they are at once. A part of client.guide.js.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.guide-motion.js',
  factory() {
    const SVG = 'http://www.w3.org/2000/svg'
    const CALM = '(prefers-reduced-motion: reduce)'
    const ACCENT = 'var(--fb-accent)'
    /** What the app's own page and the sidebar draw of the fish: a square of the drawing, `box` units wide, and where its middle is from the fish's own. */
    const MARK = Object.freeze({ box: 17.8, off: Object.freeze([0.4, -0.4]), turn: -45, px: 88 })
    const EYE = Object.freeze({
      square: Object.freeze({ x: 14.6, y: 7.4, width: 2, height: 2, fill: ACCENT }),
      smile: Object.freeze({ d: 'M14.05 9.2L15.6 7.65L17.15 9.2', fill: 'none', stroke: ACCENT, 'stroke-width': 0.85 }),
      /** How far it goes from its own place, in the drawing's units, and its place for a smile: in the middle of the face, a little up. */
      middle: '15.6 8.4', reach: 0.62, happy: Object.freeze([-0.3, -0.75]), there: 0.1,
    })
    /** What turns over the head while something is tried, and what stands there when it failed. */
    const SIGN = Object.freeze({ ring: 'M0-11A11 11 0 1 1-10.46 3.4', cross: 'M-8-8L8 8M8-8L-8 8', width: 3, turns: 300 })
    /** How fast each spring follows (1/s). */
    const FOLLOW = Object.freeze({ fish: 4.2, size: 6, turn: 9, gaze: 12, kid: 4, kidSize: 7, piece: 7, tile: 4.6, copy: 3.4, pellet: 3.2, hold: 5.5, eaten: 11, scale: 7, show: 7, home: 5, startled: 11, calmed: 3.2 })
    const LOOP = Object.freeze({ longest: 0.04, first: 1 / 60, still: 0.4 })
    /** The way home into the sidebar: how long it takes, how near something is when it goes in, and how large the picture there is. */
    const HOME = Object.freeze({ ms: 1100, near: 70, px: 18, pop: Object.freeze([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }]), popMs: 420 })
    const NOTE = Object.freeze({ narrow: 720, narrowMs: 2400, ms: 9000, fadeMs: 240, gapPx: 12 })

    const spring = (v) => ({ v, to: v, s: 0 })
    const settle = (p) => { p.v = p.to; p.s = 0 }
    /** One step of `dt` seconds; answers how fast it still moves. */
    function step(p, w, dt) {
      const d = p.v - p.to
      const k = (p.s + w * d) * dt
      const e = Math.exp(-w * dt)
      p.s = (p.s - w * k) * e
      p.v = p.to + (d + k) * e
      return Math.abs(p.s)
    }
    function shape(tag, attributes, ...children) {
      const node = document.createElementNS(SVG, tag)
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
      node.append(...children)
      return node
    }
    const middle = (node) => { const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }

    function part({ GUIDE_CSS: C, FB, WORDS, SCENE, PAGE, SCHOOL, KID }) {
      const { place, needs, fishAt, wag, ribbon, sway, flee, FISH } = SCENE
      const eye = () => {
        const [square, smile] = [shape('rect', EYE.square), shape('path', { ...EYE.smile, opacity: 0 })]
        return { node: shape('g', {}, square, smile), /** A smile stands upright, however the fish is `turned`. */
          smiles(on, turned = 0) { square.setAttribute('opacity', on ? 0 : 1); smile.setAttribute('opacity', on ? 1 : 0); smile.setAttribute('transform', `rotate(${(-FISH.turned - turned).toFixed(2)} ${EYE.middle})`) } }
      }
      /** Where the first paint finds everything, before a page has said anything. */
      const NOWHERE = Object.freeze({ page: PAGE.agents, school: SCHOOL.around, known: Object.freeze([]), found: Object.freeze([]), joined: Object.freeze([]), pellets: Object.freeze([]), kid: KID.away, pieces: 0 })

      /**
       * The scene. React draws what can be pressed or read, `node(kind, id)` is the `ref` by which one of them is moved here; the two fish are drawn
       * here. `scene` and `sea` are the refs of the whole scene and of the part whose pixels the places count. `show(at)` says where all are to be
       * (client.guide-scene.js `place`), with `sign: {who, what}`, the ring or the cross over the `fish` or the `kid`, and `watches`, whether the
       * fish looks at the kid.
       */
      function createStage() {
        const query = window.matchMedia(CALM)
        const calm = () => query.matches
        const leaves = () => gone || home !== undefined
        const timers = new Set()
        const wait = (ms, then) => { const id = setTimeout(() => { timers.delete(id); then() }, ms); timers.add(id) }
        const bodies = new Map()
        const refs = new Map()
        const fish = { x: spring(0), y: spring(0), k: spring(1), turn: spring(0), o: spring(1), gx: spring(0), gy: spring(0) }
        const kid = { x: spring(-160), y: spring(0), k: spring(1), o: spring(0), pieces: [...FISH.pieces, ''].map(() => spring(0)) }
        const [own, other] = [eye(), eye()]
        const tail = shape('path', { fill: ACCENT })
        const sign = shape('path', { fill: 'none', stroke: ACCENT, 'stroke-width': SIGN.width, opacity: 0 })
        const pieces = [...FISH.pieces.map((d) => shape('path', { d, fill: 'currentColor', stroke: 'currentColor' })), other.node]
        const small = shape('g', {}, ...pieces)
        const large = shape('g', {}, shape('path', { d: FISH.body, fill: 'currentColor' }), own.node)
        const drawing = shape('svg', { class: `${C.drawing} ${FB.over}`, 'aria-hidden': 'true' }, tail, small, large, sign)

        let at = NOWHERE
        let size = [1, 1]
        let origin = [0, 0]
        let scene = null
        let sea = null
        /** Whether it was put somewhere by hand and waits there: the app's own page shows it there. */
        let held = false
        let born = false
        let happy = false
        /** They have left: where to, or `gone`, out to the side. */
        let gone = false
        let home
        let pointer = null
        const hand = { vx: 0, vy: 0, at: 0 }
        let closed = false
        let running = false
        let last = 0

        const everything = () => [fish.x, fish.y, fish.k, fish.turn, fish.o, fish.gx, fish.gy, kid.x, kid.y, kid.k, kid.o, ...kid.pieces, ...[...bodies.values()].flatMap(({ x, y, k, o, fx, fy }) => [x, y, k, o, fx, fy])]
        const wake = () => { if (!running && !closed && sea !== null && !document.hidden) { running = true; last = 0; requestAnimationFrame(frame) } }
        const send = (body, [x, y, k, o]) => { body.x.to = x; body.y.to = y; body.k.to = k; body.o.to = o }
        /** Something that was not there comes from somewhere: a copy out of its original, a model from ahead, an agent from behind. */
        function enter(body, [x, y, k, o]) {
          if (body.o.to > 0 || body.o.v > 0.02 || o === 0) return
          const original = body.kind === 'copy' ? bodies.get('tile:' + body.id) : undefined
          const from = original ?? { x: { v: body.kind === 'pellet' ? size[0] + 80 : x - 160 }, y: { v: y }, k: { v: k } }
          for (const axis of ['x', 'y', 'k']) { body[axis].v = from[axis].v; body[axis].s = 0 }
        }
        function aim(now = false) {
          const places = place(at, ...size)
          if (!held) { [fish.x.to, fish.y.to, fish.k.to] = places.fish; fish.turn.to = 0 }
          send(kid, places.kid)
          kid.pieces.forEach((piece, n) => { piece.to = at.pieces > n ? 1 : 0 })
          const of = { tile: places.tiles, copy: places.copies, pellet: places.pellets }
          for (const body of bodies.values()) {
            if (calm()) body.fx.to = body.fy.to = 0
            const to = of[body.kind]?.[body.id]
            if (to === undefined) { body.o.to = 0; continue }
            enter(body, to)
            // A name keeps its size, whatever the tile's is.
            body.node.style.setProperty('--fb-guide-k', to[2])
            send(body, held ? [...to.slice(0, 3), 0] : to)
          }
          if (home !== undefined) goHome()
          if (now || calm()) for (const p of everything()) settle(p)
          wake()
        }
        /** All swim to the main session's picture, each in its own time; the fish looks where it goes. */
        function goHome() {
          const [x, y] = home.map((value, axis) => value - origin[axis])
          fish.x.to = x
          fish.y.to = y
          fish.k.to = HOME.px / MARK.box
          fish.turn.to = Math.atan2(y - fish.y.v, x - fish.x.v) * 180 / Math.PI
          for (const body of [kid, ...bodies.values()]) if (body.o.v > 0.02 || body === kid) { body.x.to = x; body.y.to = y; body.k.to = 0.3 }
        }

        const homeSpeed = (n) => FOLLOW.home - (n % 6) * 0.3
        function move(body, n, t, dt, much, shy) {
          const still = calm()
          const follow = home !== undefined ? homeSpeed(n) : body.kind === 'copy' ? FOLLOW.copy : body.kind === 'tile' ? FOLLOW.tile : body.id === at.eaten ? FOLLOW.eaten : body.id === at.hold ? FOLLOW.hold : FOLLOW.pellet
          if (home !== undefined) body.o.to = Math.hypot(body.x.v - body.x.to, body.y.v - body.y.to) > HOME.near ? body.o.to : 0
          const speed = step(body.x, follow, dt) + step(body.y, follow * 1.1, dt) + step(body.k, FOLLOW.scale, dt) + step(body.o, FOLLOW.show, dt)
          const wave = still ? [0, 0, 0] : sway(n, body.x.v, t, much)
          const [fx, fy] = shy ? flee(body.x.v - pointer[0], body.y.v - pointer[1], hand.vx, hand.vy) : [0, 0]
          const quick = Math.hypot(fx, fy) > Math.hypot(body.fx.v, body.fy.v) ? FOLLOW.startled : FOLLOW.calmed
          body.fx.to = fx; body.fy.to = fy
          step(body.fx, quick, dt); step(body.fy, quick, dt)
          // A model is read while it swims, so it stays upright.
          const turn = body.kind === 'tile' || body.kind === 'copy' ? wave[2] + Math.max(-16, Math.min(16, (body.fx.s + body.fy.s) * 0.05)) : 0
          body.node.style.transform = `translate(${(body.x.v + wave[0] + body.fx.v).toFixed(2)}px,${(body.y.v + wave[1] + body.fy.v).toFixed(2)}px) rotate(${turn.toFixed(2)}deg) scale(${Math.max(0, body.k.v).toFixed(4)})`
          body.node.style.opacity = Math.max(0, body.o.v).toFixed(3)
          return speed
        }
        /** What the fish looks at, in the scene: the model that comes, the DSH's fish, the field in which one writes, or the pointer. */
        function looksAt() {
          if (calm() || home !== undefined) return null
          const prey = bodies.get('pellet:' + (at.hold ?? at.eaten))
          if (prey !== undefined) return [prey.x.v, prey.y.v]
          if (at.watches) return [kid.x.v, kid.y.v]
          return document.activeElement?.matches?.('input,textarea') ? [fish.x.v - 40, size[1] + 80] : pointer
        }
        function gaze(dt) {
          const seen = looksAt()
          const [dx, dy] = seen === null ? [0, 0] : [seen[0] - fish.x.v, seen[1] - fish.y.v]
          const distance = Math.hypot(dx, dy) || 1
          const [x, y] = happy ? EYE.happy : [dx / distance * EYE.reach, dy / distance * EYE.reach]
          // The eye is moved in the drawing, which is turned.
          const a = (FISH.turned + fish.turn.v) * Math.PI / 180
          fish.gx.to = x * Math.cos(a) + y * Math.sin(a)
          fish.gy.to = y * Math.cos(a) - x * Math.sin(a)
          return step(fish.gx, FOLLOW.gaze, dt) + step(fish.gy, FOLLOW.gaze, dt)
        }
        function drawFish(t, rest) {
          const swims = (v, more = 0) => Math.min(1, Math.abs(v) / 90 + more) * rest
          const swim = swims(Math.hypot(fish.x.s, home === undefined ? 0 : fish.y.s), at.page === PAGE.agents && at.school === SCHOOL.busy && !held ? 1 : 0)
          const waves = held ? 0 : rest
          const y = fish.y.v + Math.sin(t * 1.15) * 3 * waves
          large.setAttribute('transform', fishAt(fish.x.v, y, Math.max(0, fish.k.v), fish.turn.v + wag(t) * swim + Math.sin(t * 1.15 - 0.6) * 1.6 * waves * (1 - swim)))
          large.style.opacity = Math.max(0, fish.o.v).toFixed(3)
          tail.setAttribute('d', ribbon(fish.x.v, y, fish.k.v, t, swim))
          tail.setAttribute('transform', `rotate(${fish.turn.v.toFixed(2)} ${fish.x.v.toFixed(2)} ${y.toFixed(2)})`)
          tail.style.opacity = (0.85 * swim * Math.max(0, fish.o.v)).toFixed(3)
          own.node.setAttribute('transform', `translate(${fish.gx.v.toFixed(3)} ${fish.gy.v.toFixed(3)})`)
          // The eye goes to its place first, and only there turns into a smile.
          own.smiles(happy && Math.hypot(fish.gx.v - fish.gx.to, fish.gy.v - fish.gy.to) < EYE.there, fish.turn.v)
          const ky = kid.y.v + Math.sin(t * 1.15 - 1) * 2.4 * rest
          const ks = swims(kid.x.s) * kid.pieces.at(-1).v
          small.setAttribute('transform', fishAt(kid.x.v, ky, Math.max(0, kid.k.v), wag(t - 0.3) * ks + Math.sin(t * 1.15 - 1.6) * 2 * rest * (1 - ks)))
          small.style.opacity = Math.max(0, kid.o.v).toFixed(3)
          other.smiles(happy && at.page > PAGE.model)
          // What is not there yet is a faint shape; each piece comes from a little outside into its place.
          kid.pieces.forEach((piece, n) => {
            const out = piece.to * (1 - piece.v)
            pieces[n].setAttribute('transform', `translate(${(FISH.from[n][0] * out).toFixed(3)} ${(FISH.from[n][1] * out).toFixed(3)})`)
            if (n === kid.pieces.length - 1) { pieces[n].style.opacity = Math.max(0, piece.v).toFixed(3); return }
            pieces[n].setAttribute('fill-opacity', (0.13 + 0.87 * piece.v).toFixed(3))
            // It covers the seam between two pieces.
            pieces[n].setAttribute('stroke-width', piece.v > 0.97 ? 0.12 : 0)
          })
          const who = at.sign?.who === 'kid' ? { body: kid, y: ky } : { body: fish, y }
          const what = at.sign?.what
          sign.setAttribute('opacity', what !== undefined && Math.abs(who.body.x.s) < 30 && home === undefined ? 1 : 0)
          if (what !== undefined) {
            sign.setAttribute('d', SIGN[what])
            sign.setAttribute('transform', `translate(${(who.body.x.v + 2.2 * who.body.k.v).toFixed(1)} ${(who.y - 5 * who.body.k.v - 26).toFixed(1)}) rotate(${what === 'ring' ? (t * SIGN.turns % 360).toFixed(1) : 0})`)
          }
          const label = bodies.get('label:fed')
          if (label !== undefined) label.node.style.transform = `translate(${(fish.x.v + fish.k.v).toFixed(1)}px,${(y + 6.6 * fish.k.v).toFixed(1)}px) translateX(-50%)`
        }
        function frame(now) {
          running = false
          if (closed || sea === null) return
          const dt = last ? Math.min(LOOP.longest, (now - last) / 1000) : LOOP.first
          const t = now / 1000
          const still = calm()
          const rest = still ? 0 : 1
          last = now
          const fast = home === undefined ? FOLLOW.fish : FOLLOW.home
          let busy = step(fish.x, fast, dt) + step(fish.y, fast, dt) + step(fish.k, FOLLOW.size, dt) + step(fish.turn, FOLLOW.turn, dt) + step(fish.o, FOLLOW.show, dt) + step(kid.x, FOLLOW.kid, dt) + step(kid.y, FOLLOW.kid, dt) + step(kid.k, FOLLOW.kidSize, dt) + step(kid.o, FOLLOW.show, dt)
          for (const piece of kid.pieces) busy += step(piece, FOLLOW.piece, dt)
          busy += gaze(dt)
          hand.vx *= Math.exp(-dt * 6)
          hand.vy *= Math.exp(-dt * 6)
          // Where one has to choose, nothing runs from the pointer.
          const scares = pointer !== null && !still && home === undefined && (at.page > PAGE.model || (at.page === PAGE.agents && at.school !== SCHOOL.choose))
          const much = at.page === PAGE.model || (at.page === PAGE.agents && at.school === SCHOOL.choose) ? 0.45 : 1
          if (home !== undefined && Math.hypot(kid.x.v - kid.x.to, kid.y.v - kid.y.to) < HOME.near) kid.o.to = 0
          let n = 0
          for (const body of bodies.values()) if (body.kind !== 'label') busy += move(body, n++, t, dt, much, scares && body.kind !== 'pellet')
          drawFish(t, rest)
          if (!still || busy > LOOP.still) { const from = last; wake(); last = running ? from : 0 }
        }

        function measure() {
          if (sea === null) return
          const box = sea.getBoundingClientRect()
          origin = [box.left, box.top]
          size = [box.width, box.height]
          const room = at.page === PAGE.agents && at.school === SCHOOL.choose ? needs(at.found.length, box.width, box.height) : 0
          scene.style.minHeight = room === 0 ? '' : room + 'px'
          const { room: wide } = place(at, ...size)
          if (wide !== undefined) scene.style.setProperty('--fb-guide-room', wide + 'px')
          if (!born) { born = true; aim(true); return }
          aim()
        }
        const resized = new ResizeObserver(measure)
        const moved = (event) => {
          const to = [event.clientX - origin[0], event.clientY - origin[1]]
          const now = performance.now()
          const dt = (now - hand.at) / 1000
          const follows = pointer !== null && dt > 0 && dt < 0.15
          hand.vx = follows ? hand.vx + ((to[0] - pointer[0]) / dt - hand.vx) * 0.35 : 0
          hand.vy = follows ? hand.vy + ((to[1] - pointer[1]) / dt - hand.vy) * 0.35 : 0
          hand.at = now
          pointer = to
          wake()
        }
        const left = () => { pointer = null; wake() }
        /** A page that scrolls takes the scene along. */
        const scrolled = () => { if (sea !== null) { const box = sea.getBoundingClientRect(); origin = [box.left, box.top] } }
        const turned = () => aim()
        document.addEventListener('visibilitychange', wake)
        document.addEventListener('scroll', scrolled, true)
        query.addEventListener('change', turned)

        const stage = {
          calm, wait,
          // What is taken from the page while they leave still swims home.
          scene(node) {
            if (node === null && leaves()) return
            scene?.removeEventListener('pointermove', moved)
            scene?.removeEventListener('pointerleave', left)
            scene = node
            node?.addEventListener('pointermove', moved)
            node?.addEventListener('pointerleave', left)
          },
          sea(node) {
            if (node === null && leaves()) return
            if (sea !== null) resized.unobserve(sea)
            sea = node
            if (node === null) return
            node.prepend(drawing)
            resized.observe(node)
          },
          node(kind, id) {
            const key = kind + ':' + id
            if (!refs.has(key)) refs.set(key, (node) => {
              if (node === null) { if (!leaves()) bodies.delete(key); return }
              bodies.set(key, { kind, id, node, x: spring(0), y: spring(0), k: spring(1), o: spring(0), fx: spring(0), fy: spring(0) })
              if (born) aim()
            })
            return refs.get(key)
          },
          show(next) {
            at = { ...NOWHERE, ...next, gone }
            if (born) measure()
          },
          /** Puts it where the app's own page shows the same mark, or in the middle of the window, and keeps it there until `go`. */
          appear({ x, y, size: px = MARK.px } = { x: window.innerWidth / 2, y: window.innerHeight / 2 }) {
            held = true
            scrolled()
            const k = px / MARK.box
            fish.x.to = x - origin[0] + MARK.off[0] * k
            fish.y.to = y - origin[1] + MARK.off[1] * k
            fish.k.to = k
            fish.turn.to = MARK.turn
            for (const p of [fish.x, fish.y, fish.k, fish.turn]) settle(p)
            // The app's own page ends with a smile.
            happy = true
            gaze(0)
            for (const p of [fish.gx, fish.gy]) settle(p)
            wake()
          },
          go() { held = false; aim() },
          /** It smiles for `ms`, from `after` on; the small one too, where it is there. */
          smile(ms, after = 0) { wait(after, () => { happy = true; wake(); wait(ms, () => { happy = false; wake() }) }) },
          /** The fish, or the kid, swells for a moment: it took something in. */
          gulp(who = 'fish', much = 14) { if (!calm()) { (who === 'kid' ? kid : fish).k.s += much; wake() } },
          /** What it does not like flies back from the mouth. */
          spit(id) { const body = bodies.get('pellet:' + id); if (body !== undefined && !calm()) { body.x.s += 900; fish.x.s -= 130; wake() } },
          /** All swim to the picture `find` answers, or out to the side where there is none; `then(picture)` once they are there. */
          leave(find, then) {
            const found = find()
            const there = found !== null && found !== undefined && found.getBoundingClientRect().width > 0 && found.getBoundingClientRect().right > 0 ? found : undefined
            if (calm()) { then(there); return }
            if (there === undefined) { gone = true; at = { ...at, gone }; aim() } else { home = middle(there); goHome(); wake() }
            wait(HOME.ms, () => {
              fish.o.to = 0
              wake()
              there?.animate(HOME.pop, { duration: HOME.popMs, easing: 'ease-out' })
              then(there)
            })
          },
          close() {
            closed = true
            scene?.removeEventListener('pointermove', moved)
            scene?.removeEventListener('pointerleave', left)
            for (const id of timers) clearTimeout(id)
            resized.disconnect()
            document.removeEventListener('visibilitychange', wake)
            document.removeEventListener('scroll', scrolled, true)
            query.removeEventListener('change', turned)
          },
        }
        return Object.freeze(stage)
      }

      /** Beside the main session's row, once the guide is gone: here the fish lives. A press or some time takes it away. */
      function sayHome(picture, lang) {
        const note = document.createElement('button')
        note.type = 'button'
        note.className = C.note
        note.textContent = WORDS[lang].note
        note.setAttribute('role', 'status')
        document.body.append(note)
        const stand = () => {
          const [, y] = middle(picture)
          note.style.transform = `translate(${(picture.closest('button') ?? picture).getBoundingClientRect().right + NOTE.gapPx}px,${y - note.offsetHeight / 2}px)`
        }
        let id
        const leave = () => {
          clearTimeout(id)
          window.removeEventListener('resize', stand)
          note.removeAttribute('data-on')
          setTimeout(() => note.remove(), NOTE.fadeMs)
        }
        stand()
        window.addEventListener('resize', stand)
        requestAnimationFrame(() => note.setAttribute('data-on', ''))
        note.onclick = leave
        // In a narrow window the note would lie on the reply, so it leaves before one can be there.
        id = setTimeout(leave, window.innerWidth < NOTE.narrow ? NOTE.narrowMs : NOTE.ms)
      }
      return Object.freeze({ createStage, sayHome })
    }
    return { part }
  },
})
