/**
 * dsh-instance-ui, browser half: Fishball in this DSH's own UI. It loads its parts and runs each as its own
 * sub-plugin of this row, so each keeps its name, injects and effects:
 * - client.shell.js: the sidebar row, the window, the style sheet and dictionary, and the kit the parts share;
 * - client.attention.js: the fish's light and the notify prompt.
 * The parts draw the host half's snapshot and call its routes; they keep no state.
 *
 * They are package-local chunks, not folders, because DSH's client modules serve a package's `client.js` and only
 * `client.<name>.js` files beside it (CLIENT_CHUNK in dsh-client-modules), and this repository has no build step.
 *
 * Each part loads on its own: a chunk that fails to load loses only its part, logged once, never the other. A part
 * that arrives after this row stopped is not started. The attention part needs the shell's kit, so it starts once the
 * shell's chunk arrived; without it, it is logged as unavailable with it.
 */
window.__ModuleLoader__.load({
  id: 'dsh-instance-ui',
  factory(require) {
    const UI = Object.freeze({
      name: 'dsh-instance-ui',
      shell: './client.shell.js',
      attention: './client.attention.js',
      /**
       * What the host half reports usable (src/host/constants.js ROUTE.services, page-relative; this classic script
       * cannot import it): `{ok, page, routes}`. Read here, not in a part, so every part waits only on this one read.
       * Without a usable instance (`page` false), or unreadable, nothing registers and no chunk is requested.
       */
      servicesPath: 'api/dsh-instance-ui/services',
      read: Object.freeze({ method: 'GET', cache: 'no-store', credentials: 'same-origin' }),
      unavailable: 'fishball sidebar: part unavailable',
    })

    /**
     * Start one loaded part as a sub-plugin while this row still runs (a load that resolves to nothing starts
     * nothing). The load is held by an effect: once the row stops, the cleanup marks it dead and a late arrival starts
     * nothing, since a stopped context refuses new effects. A failed load and a failed start are logged the same way.
     */
    function start(ctx, label, load) {
      ctx.effect(() => {
        let live = true
        load().then((plugin) => { if (live && plugin !== undefined) ctx.plugin(plugin) })
          .catch((error) => { ctx.logger?.warn?.(UI.unavailable, label, error) })
        return () => { live = false }
      }, UI.name + ': ' + label)
    }

    /** One read of the host half's availability (UI.servicesPath); undefined without a usable instance. */
    async function readAvailability() {
      try {
        const response = await fetch(new URL(UI.servicesPath, document.baseURI).toString(), UI.read)
        const value = await response.json()
        return response.ok && value?.ok === true && value.page === true ? value : undefined
      } catch { return undefined }
    }

    function apply(ctx) {
      const available = readAvailability()
      const shell = available.then((flags) => (flags === undefined ? undefined : require.async(UI.shell)))
      start(ctx, UI.shell, async () => { const module = await shell; return module?.shellPlugin(await available) })
      start(ctx, UI.attention, async () => {
        // A shell that failed to load has already logged the one 'part unavailable': this part logs nothing more.
        const module = await shell.catch(() => undefined)
        return module === undefined ? undefined : (await require.async(UI.attention)).attentionPart(module.kit, await available)
      })
    }

    // No inject of its own: each part declares the client services it needs and starts with them.
    return { name: UI.name, apply }
  },
})
/* Side-chunk stamp (DSH revisions client.*.js by client.js alone; scripts/client-stamps.mjs): e5b653ae4b6479f0 */
