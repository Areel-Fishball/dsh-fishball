/**
 * The Fishball page's settings entry, browser half (requirements 1.34 item 4: "可以在fishball对外
 * 暴露的UI中打开dsh的自带设置，或者直接跳转到fishball core的设置。"; R-FB-02 as amended by 1.34). A
 * package-local chunk of fishball-ui's client (`client.js` loads it and starts `entriesPart`),
 * because DSH's client modules serve only `client.<name>.js` files beside `client.js` (CLIENT_CHUNK,
 * both SDKs).
 *
 * F-SETTINGS built these inside core's settings chunk; F-UI moved them here unchanged, because they
 * are UI changes inside Fishball (R-FB-14), while core keeps its plugin settings page:
 * - "Fishball Settings" opens core's settings page (its bundle page on DSH's Plugins page);
 * - DSH's own Settings has no button here (the owner, 2026-12-30): the sidebar's Settings opens it;
 * - the `view=settings` fragment continuation opens core's settings page.
 */
window.__ModuleLoader__.load({
  // A chunk of fishball-ui's client (client.js `UI.parts`): the owner id and this file's name.
  id: 'fishball-ui',
  chunk: 'client.entries.js',
  factory(require) {
    const React = require('react')
    const { Button, Tooltip, IconSlidersTwoOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    const ENTRIES = Object.freeze({
      name: 'fishball-ui: entries',
      locale: 'fishball-ui-entries',
      slot: 'conversation.session.header.actions',
      // The V2 panel's header order, so the action keeps its place beside the native ones.
      order: 90,
      id: 'fishball-core-settings',
      /** DSH's Plugins panel, where core's settings page (kit `openCoreSettings`) opens. */
      pluginsPanel: 'plugins',
      /**
       * PG-ORIGIN's fragment continuation, as fishball-page reads it (`view=settings`). The page's
       * one-time manager selection closes panels when the conversation first becomes ready
       * (`data-fishball-session` on <html>), so the page is opened at load and once more then.
       */
      continuation: Object.freeze({ name: 'view', value: 'settings' }),
      sessionReady: 'data-fishball-session',
      button: Object.freeze({ type: 'button', size: 'sm', variant: 'ghost' }),
      /**
       * UI-POLISH-F: icon-only, named by aria-label and DSH's Tooltip, as DSH's own header actions
       * (jobs, subagents) are: sliders, since the gear is the glyph of DSH's Settings trigger. Not the fish: on this page it means "back to Fishball" (the bar).
       */
      tooltip: Object.freeze({ side: 'bottom', align: 'end', portal: true }),
      icon: 16,
    })

    const en = { entryFishball: 'Fishball Settings' }
    const zh = { entryFishball: 'Fishball 设置' }

    /** Re-render on a locale change (the dictionaries are looked up at render time). */
    function useLocale(ctx) {
      React.useSyncExternalStore((listener) => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot())
    }

    /** The icon-only header entry: DSH's Button, named in aria-label and Tooltip. */
    function makeFishballEntry(ctx, t, kit) {
      return function FishballSettingsEntry() {
        useLocale(ctx)
        const label = t('entryFishball')
        return h(Tooltip, { ...ENTRIES.tooltip, label },
          h(Button, { ...ENTRIES.button, 'data-fishball-settings-entry': 'fishball', onClick: () => kit.openCoreSettings(ctx), className: kit.css.iconButton, 'aria-label': label }, h(IconSlidersTwoOutlineRegular, { size: ENTRIES.icon })))
      }
    }

    /**
     * `view=settings` opens core's settings page once at load, and once more when the Fishball page
     * first marks its conversation ready (its one-time manager selection closes panels). Nothing
     * reopens it after that, so the user's own navigation is never overridden.
     */
    function openFromContinuation(ctx, kit) {
      const wanted = new URLSearchParams(window.location.hash.slice(1)).get(ENTRIES.continuation.name) === ENTRIES.continuation.value
      if (!wanted) return () => {}
      const open = () => { try { kit.openCoreSettings(ctx) } catch { /* the Plugins panel is not registered yet */ } }
      // The second open only restores what the page's selection closed: when the user opened
      // another panel meanwhile, that choice stands.
      const reopen = () => { if ([null, ENTRIES.pluginsPanel].includes(ctx.layout.panelInfo.getSnapshot().activePanelId)) open() }
      queueMicrotask(open)
      const root = document.documentElement
      if (root.hasAttribute(ENTRIES.sessionReady)) return () => {}
      const observer = new MutationObserver(() => {
        if (!root.hasAttribute(ENTRIES.sessionReady)) return
        observer.disconnect()
        queueMicrotask(reopen)
      })
      observer.observe(root, { attributes: true, attributeFilter: [ENTRIES.sessionReady] })
      return () => observer.disconnect()
    }

    /** The part as a client plugin over fishball-ui's kit (client.js `kit`). */
    function entriesPart(kit) {
      function apply(ctx) {
        const t = ctx.locale.bind(ENTRIES.locale)
        ctx.effect(() => ctx.locale.register(ENTRIES.locale, { en, zh }), ENTRIES.name + ': dictionaries')
        ctx.effect(() => ctx.slots.inject(ENTRIES.slot, () => ctx.slots.register({
          name: ENTRIES.slot, id: ENTRIES.id, order: ENTRIES.order, locale: ENTRIES.locale,
        }, makeFishballEntry(ctx, t, kit))), ENTRIES.name + ': ' + ENTRIES.id)
        ctx.effect(() => openFromContinuation(ctx, kit), ENTRIES.name + ': view continuation')
      }
      return Object.freeze({ name: ENTRIES.name, inject: ['slots', 'layout', 'locale'], apply })
    }

    return { entriesPart }
  },
})
