/**
 * Relayed work sessions, browser half (fishball-shared `SEAM_WORK_SESSION`; DESIGN §45): the client service
 * that opens one session Fishball manages, on a connected DSH or with an agent on this computer, in DSH's own
 * conversation page.
 *
 * - Opening asks core to make the session one of this DSH (its src/work-session/), waits until DSH lists it, and
 *   has fishball-page show it. The page draws nothing of it; DSH does.
 * - Core keeps it while this page says that it is shown, and deletes it once the page left it.
 * - fishball-page's line over the composer sends, stops and forgets through `request`, and says a refusal
 *   with `explain`, so the route and its words are here alone.
 * - The key of the one on screen or opening is `kit.openedSession`, which the sidebar marks its rows by.
 */
window.__ModuleLoader__.load({
  id: 'fishball-ui',
  chunk: 'client.work-session.js',
  factory(require) {
    const React = require('react')
    const { Toast } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    /** `route`, `action`, `renewMs`, `client` and the refusals' codes restate fishball-shared's `SEAM_WORK_SESSION`: a chunk imports no module. `page` is fishball-page's client service. */
    const WORK = Object.freeze({
      name: 'fishball-ui: work session',
      client: 'fishballWorkSession', page: 'fishballPageView',
      route: 'api/fishball/work-session',
      action: Object.freeze({ open: 'open', keep: 'keep', leave: 'leave' }),
      renewMs: 25_000,
      readerWords: 2,
      keyOf: ({ endpointEpoch, sessionId }) => `${endpointEpoch}/${sessionId}`,
      /** How long DSH may take to list the session core just made, and how long an opening goes on before it is said. */
      listedMs: 10_000, slowMs: 1_000,
      toast: Object.freeze({ slot: 'shell.overlay', id: 'fishball-work-session' }),
      /** The refusals with words of their own; any other is said as such with its code. */
      refusal: Object.freeze({
        disconnected: 'offline', 'unknown-target': 'gone', forbidden: 'gone', 'not-managed': 'gone', 'unknown-session': 'gone',
        'record-unsupported': 'unsupported', 'relay-closed': 'ended', 'send-unsure': 'unsure',
      }),
    })
    const TEXT = Object.freeze({
      en: Object.freeze({
        opening: 'Reading the session…', offline: 'This device is not connected', gone: 'Fishball no longer manages this session', unsupported: 'Update the connector on this device first',
        ended: 'This page has ended. Open the session again from its task', unopened: 'The session did not open. Try again', unsure: 'No answer came, so the message may have arrived. Look at the conversation before you send it again',
        unanswered: 'Fishball did not answer. Try again', other: (code) => `That did not go through. Try again (${code})`,
      }),
      zh: Object.freeze({
        opening: '正在读取会话…', offline: '这台设备没有连接', gone: '鱼丸已不再管理这个会话', unsupported: '请先更新这台设备上的连接器',
        ended: '这个页面已经失效，请从任务里重新打开', unopened: '没有打开，请再试一次', unsure: '没有收到回应，消息可能已经送到，请先看看对话再决定要不要重发',
        unanswered: '鱼丸没有回应，请再试一次', other: (code) => `没有完成，请再试一次（${code}）`,
      }),
    })

    function workSessionPart(kit) {
      function apply(ctx) {
        /** The work session on screen, and the one last asked for while it is on its way: `{key, reader}` or null. */
        let shown = null
        let opening = null
        const mark = () => kit.openedSession.set((opening ?? shown)?.key ?? null)
        /** What is said at the top of the page: `{text, seq}` or null. */
        let said = null
        const listeners = new Set()
        const say = (text) => { said = text === null ? null : Object.freeze({ text, seq: (said?.seq ?? 0) + 1 }); for (const listener of [...listeners]) listener() }
        const words = () => TEXT[ctx.locale.getLocale().active.startsWith(kit.chinese) ? 'zh' : 'en']

        /** One request to core: `{ok: true, ...}` or `{ok: false, code}`, without a code when no answer came. */
        async function request(body, options) {
          const { body: answer } = await kit.press(WORK.route, body, options)
          return answer?.ok === true ? answer : { ok: false, ...(typeof answer?.code === 'string' ? { code: answer.code } : {}) }
        }
        function explain(code) {
          const text = words()
          if (code === undefined) return text.unanswered
          return Object.hasOwn(WORK.refusal, code) ? text[WORK.refusal[code]] : text.other(code)
        }
        /** Core may let go of what `mine` showed. */
        function leave(mine) {
          void request({ action: WORK.action.leave, reader: mine.reader }, { keepalive: true })
          if (shown === mine) shown = null
          mark()
        }
        const isListed = (sessionId) => ctx.sessions.list.getSnapshot().byId[sessionId] !== undefined
        /** Whether DSH lists `sessionId`, now or within `listedMs`. */
        const listed = (sessionId) => new Promise((resolve) => {
          const settle = () => { off(); clearTimeout(late); resolve(isListed(sessionId)) }
          const off = ctx.sessions.list.subscribe(() => { if (isListed(sessionId)) settle() })
          const late = setTimeout(settle, WORK.listedMs)
          if (isListed(sessionId)) settle()
        })

        /** Shows one session of a target in DSH's conversation page; whatever was opened last wins. Answers whether it shows. */
        async function open({ targetId, endpointEpoch, sessionId, title }) {
          // getRandomValues also works on an HTTP LAN origin.
          const mine = Object.freeze({ key: WORK.keyOf({ endpointEpoch, sessionId }), reader: globalThis.crypto.getRandomValues(new Uint32Array(WORK.readerWords)).join('-') })
          opening = mine
          mark()
          const slow = setTimeout(() => { if (opening === mine) say(words().opening) }, WORK.slowMs)
          const answer = await request({ action: WORK.action.open, reader: mine.reader, targetId, endpointEpoch, sessionId, title })
          const wanted = () => opening === mine
          let shows = false
          let left = false
          if (answer.ok && wanted() && await listed(answer.relayId) && wanted()) {
            const onLeave = () => { left = true; leave(mine) }
            shows = await ctx.get(WORK.page)?.openWorkSession({ sessionId: answer.relayId, taskId: answer.taskId, onLeave }) === true && !left
          }
          clearTimeout(slow)
          const last = wanted()
          if (last) opening = null
          if (shows) shown = mine
          else {
            if (answer.ok) leave(mine)
            if (last) say(answer.ok ? words().unopened : explain(answer.code))
          }
          if (shows && last) say(null)
          mark()
          return shows
        }

        const Said = () => {
          const now = React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener) }, () => said)
          return now === null ? null : h(Toast, { key: now.seq, text: now.text, onDone: () => { if (said === now) say(null) } })
        }
        ctx.effect(() => ctx.slots.inject(WORK.toast.slot, () => ctx.slots.register({ name: WORK.toast.slot, id: WORK.toast.id }, Said)), WORK.name + ': toast')
        ctx.effect(() => {
          const timer = setInterval(() => { if (shown !== null) void request({ action: WORK.action.keep, reader: shown.reader }) }, WORK.renewMs)
          const away = () => { if (shown !== null) leave(shown) }
          addEventListener('pagehide', away)
          return () => { clearInterval(timer); removeEventListener('pagehide', away); opening = null; away() }
        }, WORK.name + ': lease')
        ctx.provide(WORK.client, Object.freeze({ open, request, explain }))
      }
      return Object.freeze({ name: WORK.name, inject: ['slots', 'sessions', 'locale'], apply })
    }
    return { workSessionPart }
  },
})
