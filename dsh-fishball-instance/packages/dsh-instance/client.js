/**
 * dsh-instance's browser half: its own plugin settings page, and nothing else (I-HOST;
 * requirements 1.33 Q-D1 = B, R-ARCH-05: "It changes nothing in the host DSH's own UI; its only
 * browser code is its own plugin settings page"). It loads its package-local chunks (DSH serves a
 * package's `client.<name>.js` siblings of its `client.js`) and starts each as its own sub-plugin:
 * - client.card.js: the one settings card, on the Plugins page and in the Fishball section;
 * - client.fishball-settings.js: the Fishball section of DSH's Settings.
 * A chunk that fails to load is logged once and loses its part; a chunk that arrives after this row
 * stopped is not started (the rule dsh-connector-ui's client.js follows too, restated: the two
 * packages share no browser library).
 */
window.__ModuleLoader__.load({
  id: 'dsh-instance',
  factory(require) {
    const PAGE = Object.freeze({
      name: 'dsh-instance',
      card: './client.card.js',
      section: './client.fishball-settings.js',
      sectionOptions: Object.freeze({
        namespace: 'dsh-instance',
        // Instance owns the section in both standalone and all-in-one installations.
        bundledDetails: 'dsh-fishball-bundle',
        bundles: Object.freeze(['dsh-fishball-bundle', 'dsh-instance']),
        // The connector's editors moved to its own Settings section (settings redesign, Decision 5).
        editors: Object.freeze(['dsh-instance']),
      }),
      unavailable: 'dsh-instance: settings page unavailable',
    })

    function apply(ctx) {
      ctx.effect(() => {
        let live = true
        require.async(PAGE.section)
          .then(({ sectionPlugin }) => { if (live) ctx.plugin(sectionPlugin(PAGE.sectionOptions)) })
          .catch((error) => { ctx.logger?.warn?.(PAGE.unavailable, error) })
        require.async(PAGE.card)
          .then(({ cardPlugin }) => { if (live) ctx.plugin(cardPlugin) })
          .catch((error) => { ctx.logger?.warn?.(PAGE.unavailable, error) })
        return () => { live = false }
      }, PAGE.name + ': settings page')
    }

    // No inject of its own: the page declares the client services it needs and starts with them.
    return { name: PAGE.name, apply }
  },
})
/* Side-chunk stamp (DSH revisions client.*.js by client.js alone; scripts/client-stamps.mjs): e4b33b929f2cccb2 */
