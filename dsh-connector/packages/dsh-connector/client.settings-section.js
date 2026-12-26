/**
 * The connector's section of DSH's Settings window: a title, a Plugin details link and the settings page
 * registered in the section's editor slot. client.js passes its id, title, order and slot. It starts as its own
 * plugin, so a host without that window keeps the page on DSH's Plugins page.
 */
window.__ModuleLoader__.load({
  id: 'dsh-agent-connector',
  chunk: 'client.settings-section.js',
  factory(require) {
    const React = require('react')
    const { Button, IconRightUpOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement
    const PAGE = Object.freeze({
      section: 'settings.section', scope: 'root', kind: 'list',
      bundleChanged: 'plugin-manager/changed', reset: 'connection/reset',
      navigation: 'pluginNavigation', remoteManager: 'remote.pluginManager', remote: 'remote', missing: 'missing',
      link: Object.freeze({ type: 'button', size: 'sm', variant: 'outline' }), iconSize: 14,
      pageStyle: Object.freeze({ display: 'grid', gap: '16px', minWidth: 0 }),
      headStyle: Object.freeze({ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }),
      titleStyle: Object.freeze({ margin: 0, font: 'var(--dsw-font-l-strong-20, 500 20px/28px sans-serif)' }),
    })
    const words = (title) => ({ en: { title: title.en, details: 'Plugin details' }, zh: { title: title.zh, details: '插件详情' } })

    /** `namespace` is the settings row the section waits for; `editor` the page in it; `bundles` the packages Details may open. */
    function sectionPlugin({ namespace, editor, bundles, id, title, order, editorSlot, locale }) {
      return {
        name: locale,
        inject: ['slots', 'locale', 'configForms'],
        apply(ctx) {
          const t = ctx.locale.bind(locale)
          ctx.effect(() => ctx.locale.register(locale, words(title)), locale)

          function Settings({ close, renderSlot }) {
            const [bundle, setBundle] = React.useState(undefined)
            React.useSyncExternalStore((listener) => ctx.locale.subscribe(listener), () => ctx.locale.getSnapshot())
            React.useEffect(() => {
              let mounted = true
              const activation = ctx.inject([PAGE.navigation, PAGE.remoteManager, PAGE.remote], (scope) => scope.effect(() => {
                let generation = 0
                const refresh = async () => {
                  const requested = ++generation
                  let found
                  try {
                    const result = await scope.remote.pluginManager.listBundles({})
                    if (result.ok) found = bundles.find((name) => result.value.some((item) => item.name === name && item.installed && item.availability !== PAGE.missing))
                  } catch { /* Details is optional when the inventory is inaccessible. */ }
                  if (mounted && requested === generation) setBundle(found)
                }
                const offChanged = scope.remote.$on(PAGE.bundleChanged, refresh)
                const offReset = scope.on(PAGE.reset, refresh)
                void refresh()
                return () => {
                  generation++
                  offChanged()
                  offReset()
                  if (mounted) setBundle(undefined)
                }
              }, locale))
              return () => { mounted = false; void activation.dispose() }
            }, [])
            const open = () => {
              const navigation = ctx.get(PAGE.navigation)
              if (!navigation || !bundle) return
              navigation.openBundle(bundle)
              close()
            }
            return h('div', { style: PAGE.pageStyle, 'data-dsh-connector-section': true },
              h('header', { style: PAGE.headStyle },
                h('h2', { style: PAGE.titleStyle }, t('title')),
                bundle ? h(Button, { ...PAGE.link, onClick: open }, h(IconRightUpOutlineRegular, { size: PAGE.iconSize }), t('details')) : null),
              renderSlot(editorSlot, { close }, { only: editor }))
          }

          const register = () => ctx.slots.inject(PAGE.section, () => ctx.slots.register({
            name: PAGE.section, id, order, label: () => t('title'), locale,
            children: { [editorSlot]: { kind: PAGE.kind, scope: PAGE.scope } },
          }, Settings))
          ctx.effect(() => ctx.configForms.whileServed([namespace], register), locale)
        },
      }
    }

    return { sectionPlugin }
  },
})
