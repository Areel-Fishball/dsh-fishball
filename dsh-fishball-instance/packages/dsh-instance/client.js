/**
 * dsh-instance's browser half: its own plugin settings page (I-HOST; requirements 1.33 Q-D1 = B, R-ARCH-05)
 * and, the owner's choice of 2026-12-27, one button on the pages of the main DSH's plugins. Fishball's sidebar entry and window
 * are a row of their own with their own browser half (ui/). It loads its package-local chunks (DSH serves a
 * package's `client.<name>.js` siblings of its `client.js`) and starts each as its own sub-plugin:
 * - client.card.js: the one settings card, on the Plugins page and in the Fishball section;
 * - client.install.js: Install to Fishball, on a plugin's page;
 * - client.fishball-settings.js: the Fishball section of DSH's Settings.
 * A chunk that fails to load is logged once and loses its part; a chunk that arrives after this row
 * stopped is not started (ui/src/client/client.js follows the same rule).
 */
window.__ModuleLoader__.load({
  id: 'dsh-instance',
  factory(require) {
    const PAGE = Object.freeze({
      name: 'dsh-instance',
      card: './client.card.js',
      install: './client.install.js',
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
        require.async(PAGE.install)
          .then(({ installPlugin }) => { if (live) ctx.plugin(installPlugin) })
          .catch((error) => { ctx.logger?.warn?.(PAGE.unavailable, error) })
        return () => { live = false }
      }, PAGE.name + ': settings page')
    }

    // No inject of its own: the page declares the client services it needs and starts with them.
    return { name: PAGE.name, apply }
  },
})
/* Side-chunk stamp (DSH revisions client.*.js by client.js alone; scripts/client-stamps.mjs): 35665e1769456e81 */
