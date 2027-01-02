# dsh-instance-ui

Fishball in the main DSH's own UI. It is a part of [`dsh-instance`](<../README.md>), shipped inside its
tarball (`./ui/`): it has no npm release and no workspace of its own. The instance's `cordis.patch.yml`
inserts its row (`dsh-instance-ui`, loaded from `./ui/index.js`) beside the instance's, so the instance
keeps running with this row switched off. It needs no connector.

## What it does

- **The Fishball entry and its window.** The sidebar entry and **Plugins → Fishball instance → Open
  Fishball** open the same window. With a **Quick access URL** in Fishball's settings the window frames
  that URL on every page name, with the view and language in its fragment. That page must sign its
  visitor in itself (for example `https://fishball.example.com/?token=…`, redeemed by your edge) and
  permit framing by your DSH address. A change applies without a restart. Without a URL the frame opens
  through a one-time local admission, so it works only on a DSH page opened under `127.0.0.1`,
  `localhost` or `[::1]`. **Open in New Window** in the header opens a framed URL in its own window
  (Safari, or a site that refuses framing). Use an `https:` address when DSH itself is served over
  HTTPS: browsers block an `http:` frame there as mixed content, and the entry shows "Fishball didn't
  load" after 15 s.
- **A restart.** When Fishball restarts, an open window moves to the new launch's page by itself, also
  when its browser tab was hidden meanwhile. Its header says running again only once that page has
  loaded, or failed when it can't be opened (Refresh tries again).
- **Name and look.** The entry is called by Fishball's own **Name** setting, else "Fishball". Its icon and
  theme colour are drawn as Fishball's own page draws them, light or dark with this DSH. The drawing code
  is Fishball's own, copied in by `scripts/client-stamps.mjs`. Until the page has heard from DSH the icon
  is an empty seat of the same size, so a refresh never shows the fish first; the fish comes when the
  stream is refused, or after 5 s of a visible page without an answer. The look stays while Fishball
  restarts. An older Fishball that sends only a drawn icon gets that icon.
- **The light and the notice.** A dot on the fish while Fishball has lit it or a notice is waiting; an
  important one animates the fish. A notice shows as a bubble beside the fish until you click it or open
  the window.

Without a usable `dshInstanceChild` it logs one `instance-missing` warning and the window shows a hint.

## How Fishball reaches it

Fishball's core uses the tools `embed-ui.notify`, `embed-ui.attention.signal`, `embed-ui.attention.state`
and `embed-ui.identity.set`. The instance carries their calls from Fishball's process over its own
authenticated channel (`../src/child/ui-tools.js`, `../src/host/ui-port.js`) to this row, which answers
them through the locator's `serveUi`. Fishball's page and name come from the locator's `exposure()`. The
row keeps its state in memory only.

## Structure

```
packages/dsh-instance/ui/
  index.js                        host half: the row's apply
  src/host/constants.js           fixed values: services, routes, admission rule, icon and look rules, log lines
  src/host/services.js            finds dshInstanceChild and serves Fishball's calls while it is there
  src/host/state.js               the light, the notice, the look and the snapshot
  src/host/tools.js               answers Fishball's sidebar tools
  src/host/icon.js                checks a drawn icon and a look
  src/host/routes.js              owner-only routes under /api/dsh-instance-ui/
  src/host/stream.js              the snapshot stream
  src/client/client.js            browser half: loads the two parts below
  src/client/client.shell.js      the sidebar entry, the window, the style sheet and dictionary
  src/client/client.attention.js  the light and the notice
  assets/instance-ui-icon.svg     the row's icon
  locale/                         the Plugins page title
  tests/                          the part's suites
```

## Testing

Its suites run with the instance package, from the monorepo root:

```bash
node scripts/test.mjs dsh-instance --file=look-draw
```

| `tests/` | What it checks |
| --- | --- |
| `host` | the routes, the stream and the tools of the host half |
| `draw` | what the page draws, in a scripted page ([use cases](<tests/draw/USE-CASES.md>)) |
| `layout` | sizes and paint in a real DSH drawn by a headless Chromium (`FBTEST_CHROME`); skipped without one |
| `acceptance-hosted-sidebar.test.mjs` | the entry from Fishball's settings to the open window |
| `support` | shared fixtures |

## Licence

MIT. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.
