# dsh-instance

The hosted child, on the DSH side. It runs Fishball in its own private DSH profile, attached to the
DSH it is installed in: started after that DSH is ready, stopped with it. It carries Fishball (`fishball-core`, a bundled dependency) and links it into the
child, gives the child a token from this DSH's connector once, copies your models there at the first
start, and has one settings card. The one Fishball module it imports is the link rule,
`fishball-core/host/profile`. It has no connector peer: it looks the connector's services up at
runtime (`dshConnectorTokens`).

Version `1.6.0`. Uninstall instructions and the instance index are in the
[instance README](<../../README.md>).

## Installation options

Use [`dsh-fishball-bundle`](https://github.com/Areel-Fishball/dsh-fishball/tree/main) for an all-in-one
install; do not install it alongside `dsh-instance`. To install the components manually, quit DSH,
then install the published `dsh-agent-connector@1.6.0` and `dsh-instance@1.6.0` in
the same profile through the Plugins page, or run (replace `web` with your profile name):

```bash
dsh plugin --profile web add dsh-agent-connector@1.6.0 dsh-instance@1.6.0
```

The published `dsh-instance` contains the Fishball of the same version, including the Fishball-only
task board. Nothing else is downloaded at the first start.

Missing peer warnings about DSH's own `@deepseek-ai/*` packages are expected; the host provides
these at runtime. For a source or offline install, pack Fishball (`npm run pack:v3` at the monorepo root) and the connector
(`npm run pack` in [its own repository](https://github.com/Areel-Fishball/dsh-agent-connector)) first. Then run `npm run pack` from `dsh-fishball-instance/`
and follow the generated release’s `INSTALL.md`.

The compatibility test SDKs are **0.4.0-rc.1** and **0.4.0-rc.2** (Web or DSH-X); older DSH is no longer supported. Use Node **22.14+**
for packing. DSH needs Node **24.22.3** or a later 24.x, or **26.13.1+**. After starting DSH, open Fishball from the sidebar or from
**DSH → Plugins → Fishball instance → Open Fishball** (the plugin's shown title) and choose a model when prompted.

## The child

- **Where:** `<DSH_HOME>/fishball/runtime`: the child's DSH home `dsh-home` (profile `fishball`),
  `workspace`, `os-home`, `agents-home`, `tmp`, `launches`, the owner marker, the lifecycle secret
  and logs. The DSH home must be a canonical real path, else `INVALID_MAIN_HOME`.
- **How it starts:** with the main process's own executable and arguments (debugger flags
  dropped), `127.0.0.1` with an OS port, DSH's own configuration reload on; modules are watched only in live
  development. The launch overlay carries that, the two instance rows (the lifecycle row and the child-side row `dsh-instance-child`, whose config holds
  the target URL) and the isolation of the child's instructions and skills from yours. No guard row
  and no token: the guards are fishball-core's own patch.
- **Placement:** at every start, before the profile loads, the child's profile is linked to `fishball-core`
  (`link:` in its dependencies, a link in its `node_modules`), last in its bundles. No package manager or
  registry is needed for it. The rule is core's own [host/profile.js](<../../../dsh-fishball/packages/core/host/profile.js>),
  which the desktop app can use too.
  - A released instance copies the core it carries to `<runtime>/core/<version>-<digest>/` and links that
    copy, so updating or removing this package never changes a running Fishball. One copy is kept.
  - In a checkout, the workspace's core is linked itself, with heartbeat, shared and taskboard beside it.
    `FISHBALL_REPO` selects another checkout: the monorepo root, or a legacy Fishball checkout root.
  - After an update, pnpm's lockfile in the profile still names the former core. One offline
    `pnpm install` corrects that; if it fails, Fishball starts all the same and the next start tries again.
  - What earlier versions placed goes: copies and tarballs of Fishball in `vendor/`, and `fishball-amenities`,
    `fishball-board` and `fishball-consultant` with their declarations and bundle entries. Their saved
    settings continue under core's rows. Going back to 1.4.0 or 1.3.1 works: it installs its own core again.
  - The record `fishball-placement.json` keeps your switch: core is on the first time a profile gets it, and
    a later disable survives. An enabled plugin the child cannot load is skipped; only a bundle of
    Fishball's own blocks the start (`PROFILE_INCOMPATIBLE`).
- **Ready:** the child's base services are mounted, its `appReady` has fired and its web server
  listens with the admission route registered. States: `disabled`, `waiting`, `starting`, `ready`,
  `stopping`, `stopped`, `failed`.

## Live Fishball development (opt-in)

Set `fishballLiveRepo` on the `dsh-instance` row in the **parent** DSH's profile patch (for Web,
`<DSH_HOME>/profiles/web/cordis.patch.yml`). Merge into the existing row override if there is one:

```yaml
- id: dsh-instance
  config:
    fishballLiveRepo: /absolute/path/to/monorepo
```

Use the absolute path to a trusted monorepo root (not its `dsh-fishball/` component directory),
or to a trusted legacy Fishball checkout root. Start Fishball after the parent loads this setting; an already-running
child needs one restart to change placement. Its Fishball packages (core,
shared, heartbeat and taskboard) are then links to that checkout. Bundle selections and data are kept.
Remove the setting and start again to return to the carried Fishball. `FISHBALL_REPO` links a checkout
too, without watching its files.

Set up the checkout's own `node_modules`: Fishball workspace dependencies (including
`fishball-shared`) must resolve to that checkout's package directories, and the MCP client pinned
by the core manifest must resolve from core for connector features. DSH provides its own
peers. Placement does not install or modify dependencies inside the checkout.

With DSH 0.2.2-rc.3, live mode watches the linked roots for edits to loaded server modules. Web
client HMR independently polls each mounted plugin's exported `./client` entry. If you change only
a browser chunk, regenerate or touch its exported entry too so DSH issues a new revision. DSH does
not compile source or generically reload loose assets or state already captured by a session.
Verify prompt edits in a new session. Restart the hosted child for startup configuration or
resolution changes DSH cannot apply in process.

## The hosted token

The actual parent DSH is the hosted child's reserved first target (`id: parent`, `kind: parent`).
Its URL comes only from `dsh-instance-child.targetUrl`; Fishball keeps it read-only and non-removable.
The instance has no remote-target override. Add other targets inside Fishball instead.

The instance keeps its own id and the entry's key in `<DSH_HOME>/fishball/hosted.json`, and no token value:
the child holds the value in its own DSH's credential store. On every start the instance asks the child, over
the authenticated child lifecycle wire, which values it holds, asks the connector (`dshConnectorTokens.open`)
for the entry's working value, and hands the child the current URL, the entry key, the value and the agent id.
When the child's value still works nothing changes; when it was lost the same entry gets a new value. So a
port change, a restart or a reinstall keeps the same connector entry, agent id, name and managed sessions.
Manually added targets still lose their old credentials when retargeted to another port.

- **A switched-off entry stays off**, after a reinstall too. Switch it on in the connector, then press
  **Reconnect** or restart Fishball.
- **A deleted entry** is not made again by a start or by **Start Again**; the page shows the notice
  `hosted-entry-deleted`. **Reconnect** makes a new one, which does not get the old pairing or its sessions.
  A child that holds nothing at all (a new installation) gets an entry without asking.
- **Reconnect** does the same handover and waits a few seconds for Fishball to come online. The page
  distinguishes **Reconnected** (re-bound to its entry), **Paired** (a new token stored and paired) and
  **Token Saved, pairing not confirmed**.

Needs `dsh-agent-connector` 1.6.0 or later in the main DSH; with an older one Fishball starts, but without its
own DSH as a target.

## Settings card

One card (`client.card.js`), on DSH → Plugins → `dsh-instance` and in the Fishball section of DSH's
Settings:

- **State:** a tag with the child's state, the code and reason of a failed start, its detail, and the
  hosted token's notice.
- **Open Fishball:** the same trusted panel as the sidebar while its row `dsh-instance-ui` is on; otherwise the child's
  Fishball page in a new tab. Use `127.0.0.1` or `localhost`; another hostname answers `hostname-refused`.
- **Restart:** after a confirmation, which also offers **Disable Third-Party Plugins**. Shown while the
  child is ready or stopped; disabled while it starts or stops.
- After a failed start, **Start Again** and **Disable Third-Party Plugins** take the place of the other buttons.
- **Reconnect:** only while Fishball has run for 5 seconds without a confirmed connection to this DSH
  (`linked` in the status is not `true`).
- **Enabled** and **Fishball port** (`childPort`, 1–65535, empty = automatic), with one Save. Saving
  Enabled off stops the child at once, on starts it; private data is kept. The port applies at the next
  start (below); **Restart Needed** shows while the saved port differs from the running start's.

Routes, owner-only and page-relative: `GET api/dsh-instance/status` → `{state, code, detail, notice,
withoutPlugins, linked, launch: {requestedPort, port, busy, configuredPort}}` (`busy` is always false:
below); `POST restart` `{withoutPlugins?: true}` → the status after it, with `refused: 'instance-disabled'`
while the instance is off; `POST reconnect`; `POST open` `{lang}` → `{ok, url}`.

### Disable Third-Party Plugins

`withoutPlugins` leaves every plugin the user installed or turned on, DSH's own optional ones included, out
of that one start, for when one keeps Fishball from starting or breaks its page. Their rows are switched
off, and what they changed in Fishball's own rows is put back, in the launch overlay alone
(`src/native-runtime/overlay.js` `rowsOff`). The plugins stay installed and selected, Fishball's Plugins
page can switch off or uninstall the bad one, and the next ordinary restart loads the rest. Changes made in
the profile's or home's own `cordis.patch.yml` still apply. A plugin that inserts a row without an `id`
cannot be left out this way, since no patch can name the row: it is switched off in the profile instead. It
stays installed; switch it on again on the Plugins page.

A plugin DSH itself cannot load (a damaged or incompatible package, a folder that was moved) is skipped,
and Fishball starts without it. Only one of Fishball's own bundles blocks the start
(`PROFILE_INCOMPATIBLE`).

## Fishball port and public URL

Fishball's own port may be published and bound (settings redesign, Decision 2).

- **Fishball port** is this DSH's setting (the owner, 2026-12-06): the instance row's config key
  `childPort` (1–65535, absent = automatic), set in the instance's settings card beside
  **Enabled** (Plugins → Fishball instance, or Settings → Fishball). It applies at the next Fishball
  start: the instance reads it at each launch, checks that `127.0.0.1:<port>` is free and starts
  Fishball on it. If the port is busy, or is a low port this user may not bind, the start fails:
  the card shows `failed` with the code `CHILD_PORT_BUSY`, its reason and the port in the
  detail, and **Start Again** works once the port is free or changed. Fishball never moves to
  another port then: a tunnel pointed at the fixed port would publish whatever process holds it, and
  the framed Quick access URL, which may carry `?token=`, would reach that process (Decision 1, revised
  by the owner on 2026-12-08 after security finding I-01; it used to fall back to an automatic port
  with a warning). Without a saved port Fishball starts on an automatic port, as before. While the
  saved port differs from the running start's, the
  card shows **Restart Needed**. Fishball's own settings do not show the
  port: Fishball is a complete DSH the instance manages.
- **Public URL** is Fishball's **Quick access URL** (`quickAccessUrl` in core's row; the main DSH's
  Fishball entry frames it). The child-side row reads it through DSH's settings and reports it to this DSH over the authenticated lifecycle wire (channel
  `child-exposure`); this DSH keeps it in `<home>/fishball/runtime/exposure.json` and, at the next
  start, passes a non-loopback host as the child's `--trusted-host`. It is checked with Fishball's
  Quick access rule (http(s), no user or password; a query such as `?token=` is kept); an invalid one counts as unset, so a report is always kept. A `port` field an older child reports
  or an older file holds is ignored.

The hosted Fishball gets exactly these permissions beyond before (the minimal set):

1. it binds a fixed loopback port;
2. it accepts the Quick access URL's host on DSH's /api trust fence.

Unchanged: the child binds `127.0.0.1` only (the tunnel connects to it); DSH's token sign-in is
required on every page (no unauthenticated page is added); debugger flags are still dropped (the
inspector stays off); it has no TLS of its own.

In the child, two authenticated routes (page-relative, on DSH's Connection fetch registry) serve
Fishball's settings: `GET api/dsh-instance-child/launch` → `{version: 1, requestedPort, port, busy,
trustedHost}` (the running start's port, for Fishball's read-only display; `trustedHost`: the
authority this start passed as `--trusted-host`, or null), and `POST api/dsh-instance-child/restart`
→ `{ok: true}` or `{ok: false, code}`, which carries the current Quick access URL (kept first, so the
restart never reads an older report) and asks this DSH to restart Fishball as the instance page's
**Restart** does (same refusals). This DSH's own `GET /api/dsh-instance/status` answers `launch` as
`{requestedPort, port, busy, configuredPort}` (`configuredPort`: the saved `childPort` the next start
uses). In both answers `busy` is always false since a busy port fails the start; it is kept so older
readers of version 1 keep working.

## Plugins for Fishball

Plugins are installed, updated, switched and uninstalled on Fishball's own Plugins page, which is DSH's page for
the child profile. It runs the same pnpm with the same settings as this DSH: at each start the instance hands the
child this DSH's pnpm command and the environment its plugin manager gives it (`package-manager.json` in the launch
directory, `mainPackageManager`), and the child uses them for package operations only. With its own private home, the
child's pnpm refused the store of earlier installs (`ERR_PNPM_UNEXPECTED_STORE`). That page lists Fishball's
own bundles read-only (`protectOwnBundles`): they are updated with the instance, and without them there is no Fishball
to open. A change there applies at once.

**Install to Fishball** (`client.install.js`) is on the page of every plugin you have in the main DSH, so a plugin you
know needs no typing. It asks Fishball's own plugin manager to do it, signed in as the page is
(`src/host/fishball-installs.js`), so it is the same install as on Fishball's Plugins page. The dialog names the
package, the version and where it comes from, and starts only when you press Install; it shows a failure with what
DSH or pnpm said. The package is the one this DSH lists as the plugin's source, never one the browser sends, and
this DSH's own copy does not change. A plugin that DSH ships reads **Use in Fishball** and is only turned on there. A plugin
Fishball has already shows a tag instead, and the button is disabled while Fishball does not run. Updating,
switching off and uninstalling stay on Fishball's Plugins page, and so does a plugin whose install scripts need your
permission. Routes, owner-only: `POST api/dsh-instance/plugins/look`, `check`, `install` and `cancel`.

A plugin installed from a local folder is a link to that folder: Fishball loads the code directly
from there, and an edit applies at the next restart. If the folder is moved or deleted, Fishball
starts without the plugin. Links of folder plugins that are no longer installed are removed at every
start, never what they point to. At an install pnpm
makes a file the plugin names under `bin` executable, with Unix line endings in its first line. Before
you install a tarball or Git copy of the same name, uninstall the folder plugin and restart Fishball, or pnpm removes the
`node_modules` in your folder, because DSH's own uninstall leaves the link until the next start. Uninstalling a folder plugin removes the
`node_modules` in your folder too when another installed package depends on a published copy of the same name. The start does
not inspect installed plugins, their number or their size, as DSH doesn't. If you make
`node_modules/@scope` itself a link to a folder of yours, pnpm works through it, in Fishball as in DSH:
uninstalling a plugin of that scope then deletes that plugin's folder there.

## Model sync

The instance copies the main DSH's API-key providers and model lists into a new child. Fishball
always follows its hosting child DSH's current default model (set on startup/restart and on every
change). Choose it and its reasoning effort in Fishball's own first-run guide, or later in
Fishball's settings (DSH default model); the instance itself has no part in that choice.

- **Once, automatically, at first install:** when a newly created child first becomes ready, the
  instance adds every provider Fishball lacks (`src/host/initial-sync.js`). The marker
  `initial-model-sync.json` sits in the runtime folder, so a reinstall syncs again. A refused copy
  writes no marker and is tried at the next start. It never affects the start.
- **After that the two sides are set separately.** Add or change providers in Fishball's own
  settings. Login providers, providers with custom headers and non-https endpoints are not copied.
  Keys never reach the logs or the chat.

## Without the connector

The child still starts, retaining its reserved parent entry as not set/failed rather than replacing
it with an arbitrary remote. Install `dsh-agent-connector` in the parent and press Reconnect; it answers
`connector-missing` while there is none. Additional targets can still be configured inside Fishball.

## Uninstall

Removing the package keeps Fishball's data, and a later install finds it again. **Only to delete everything in Fishball**, its chats, Projects
and tasks included (this cannot be undone), run the package's `uninstall.js` with DSH quit before removing the package: DSH has no
uninstall hook. It removes `<DSH_HOME>/fishball/runtime` and nothing else. See the [instance README](../../README.md#install-and-uninstall) for the
command and its refusal codes (`CHILD_RUNNING`, `CHILD_STATE_UNKNOWN`, `UNSAFE_DIRECTORY`, `UNOWNED_RUNTIME`,
`INVALID_MAIN_HOME`).

## Testing

`npm test --workspace dsh-instance` from the monorepo root (or `npm test` in this folder) runs this
package's own tests (`tests/`). The compatibility suites run on DSH 0.4.0-rc.1 and 0.4.0-rc.2. Pass a
path to run one area: `node ../../scripts/test-package.mjs . tests/placement`.

| Area | What it covers |
| --- | --- |
| `tests/host` | the hosted token (first start, restarts, Retry, Reconnect, disable and delete), the locator, the admission ticket and route, the credential wire, the status and Open routes, the hosted record, the host row itself |
| `tests/hosted-entry` | the hosted entry across starts, reinstalls and upgrades, on the real record file and credential channel |
| `tests/placement` | `shippedFiles` (the `!` exclusions), placement through `composedProfile` into a scratch home, the launch overlay |
| `tests/manifest` | the package's manifest, shipped files and imports (no Fishball-side package) |
| `tests/ready` | readiness of the child, the first model sync, the published surface |
| `tests/pages` | the settings card, on a scripted DSH page |
| `tests/fishball-dir-perms` | directory permission checks and host and UI notices |
| `tests/package-manager` | the main DSH's pnpm and environment handed to the child's plugin manager; the instance's own bundles protected in it |
| `tests/hmr-barrier` | host reload and child shutdown ordering |
| `tests/stderr-log` | the child's stderr log: line buffering through redaction, one rotation, the cut |
| `tests/uninstall` | `uninstall.js` and `runtime.uninstall()`: removes only a tree proven dead and this home's |

Fakes shared by several areas are in `tests/support/`; generic tools are
[@dsh-instance/test-helpers](<../test-helpers/README.md>). Behaviour that needs a real host DSH, the
real connector, the real fishball-core or a packed release is in the integration packages, run
before a release. How tests are written: [docs/testing/writing-tests.md](<../../docs/testing/writing-tests.md>).
