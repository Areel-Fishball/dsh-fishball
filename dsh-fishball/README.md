# Fishball

> **Looking to install Fishball or connect an agent via MCP?**
> This component documents the Fishball-side packages (`fishball-core`, its amenities, etc.) for **advanced users and developers**. For the one-click embedded bundle (`dsh-fishball-bundle`), standalone setup, and MCP integration guide, see **[`dsh-fishball-bundle`](https://github.com/Areel-Fishball/dsh-fishball/tree/main)**.

Fishball is an always-on personal assistant for DeepSeek Harness (DSH). It keeps one long-lived
main session plus one read-only Project session for each non-Default Project (and, unless
switched off, one task session per work task) that gather information from your other
sessions, from plugins and from you. It reads, sorts, decides and delegates, but does no work itself
and never writes local files (the presets, which it keeps for you, are the one exception).

Fishball is an ordinary MCP agent. A DSH exposes its sessions over MCP through `dsh-agent-connector`, and
Fishball is a set of plugins that turns another DSH into a single-session assistant that uses that
endpoint. The two sides never import each other; the connector's public MCP surface is the only
link between them, and it serves any agent, not only Fishball.

Every document is linked from the [documentation index](<docs/README.md>): each package's README (what
it does, its structure, how to test it), the design ([docs/planning/v3-design.md](<docs/planning/v3-design.md>),
§1.0 first, and [docs/planning/v3-requirements.md](<docs/planning/v3-requirements.md>)), the decisions in
force ([DESIGN.md](DESIGN.md)) and [testing](<docs/testing/README.md>). The original brief is
[SMART-PROMPT.md](SMART-PROMPT.md).

## Status

Release **1.6.0** (V3). The Fishball tarballs carry this version. An update or a
reinstall keeps your chats, Projects and tasks. Nothing is taken over from the previews before 1.0. The older "dsh-fishball (df)"
preview is archived at tag `archive/df-preview-2026-10-23`.

`npm run pack:v3` from the monorepo root builds the four release tarballs (`fishball-shared`,
`fishball-heartbeat`, `fishball-taskboard`, `fishball-core`)
into `dsh-fishball/.runtime/release/1.6.0/`, with `SHA256SUMS`, an offline pnpm store, `INSTALL.md`
(install and uninstall, from npm or offline) and `PUBLISH.md` (the publish commands). When published,
packages go to npm under the `latest` tag by the maintainer only. The connector,
**`dsh-agent-connector`**, is released from [its own repository](https://github.com/Areel-Fishball/dsh-agent-connector); its plugin row id
in DSH is `dsh-connector`.

## Packages

These are the **Fishball-side** packages (installed in a Fishball DSH: either a standalone DSH you set up yourself, or the hosted child managed by [`dsh-fishball-instance`](../dsh-fishball-instance/README.md)):

| Package | What it does |
| --- | --- |
| [`fishball-core`](packages/core) | One plugin with 2 components: **`fishball-core`** (manager session, Project/task session roles and handoff, these sessions on an external agent through DSH-NTR, presets of each Project, persona, creator-only own schedules, MCP link, Connect, interception, status, viewer-scoped ask cards, guard rows, bundle settings page) and **`fishball-ui`** (`./ui/`, Fishball page with main and Project conversations, sidebar targets & pairing views, ask cards, brand row). |
| [`fishball-heartbeat`](../amenities/heartbeat/README.md) | Amenity: keeps Fishball's prompt cache warm with useful heartbeat turns while it is idle; its own settings page. Its own bundle; installed with `fishball-core`. |
| [`fishball-taskboard`](../amenities/taskboard/README.md) | Amenity: Fishball's task board, Projects with their own Project sessions, task moves and review panels, and main-only memo pad, with the right sidebar's **Task board** tab. Its own bundle; installed with `fishball-core`. |
| [`fishball-shared`](packages/shared) | A library inside the Fishball-side tarballs (the core/ui seam and the amenities' instance follower). Not a plugin. |

### Related projects

The hosted runner is in this [monorepo](../README.md), and the user-facing bundle is at its root. The connector is a repository of its own.

- **[`dsh-fishball-bundle`](https://github.com/Areel-Fishball/dsh-fishball/tree/main)** — All-in-one embedded Fishball bundle (`dsh-fishball-bundle`) and main user-facing project page.
- **[`dsh-agent-connector`](https://github.com/Areel-Fishball/dsh-agent-connector)**: the connector. It exposes a DSH's sessions over MCP to any agent, and does nothing else.
- **[`dsh-fishball-instance`](../dsh-fishball-instance/README.md)** — Hosted Fishball bridge plugin (`dsh-instance`) that installs and runs a Fishball child (`fishball-core`, with its amenities) inside a main DSH with `dsh-agent-connector`.

Not in this release: fold-notify (Fishball's sidebar notices come from `dsh-instance`) and the
hosted settings bundle. Watchdog (`dsh-connector-watchdog`) was removed (the owner, 2026-12-22, PS1-ADVISOR):
the session hierarchy supervises (a task's own session its workers; a Project its tasks through reports and run events,
never transcripts; [DESIGN.md](DESIGN.md), "Watchdog: removed"). The amenities (`fishball-heartbeat`,
`fishball-taskboard`) ship in this release inside `fishball-core`, which
depends on and bundles them (the owner, 2026-12-05), and come into the hosted child with it. The repository root is not a
plugin. The Consultant (`fishball-consultant`) was removed (the owner, 2026-12-22, PS1-ADVISOR): engineering
decisions belong to the responsible Task, business decisions to the owner ([DESIGN.md](<DESIGN.md#fishball-consultant-removed-2026-12-22>)).
See [docs/package-layout.md](<docs/package-layout.md>).

## Supported DSH versions

- DSH **0.4.0-rc.1** up to the end of the 0.4.0 line (`>=0.4.0-rc.1 <0.4.1-0`), either the DSH Web build or the one bundled with DSH-X.
  Before a release the tests also run on the DSH this machine's launcher runs (`npm run test:release -- --component=dsh-fishball`
  from the monorepo root; the list is `SUPPORTED` in `packages/test-helpers/dsh.mjs`).
- Node: whichever one runs your DSH. The instance starts its child with DSH's own executable and
  arguments. Release packing needs Node 22.14 or later; DSH itself needs Node 24.22.3 or a later 24.x, or 26.13.1 or later.

## Install (hosted: Fishball runs inside your DSH)

This is the usual set-up. The commands use the profile `web`; use your own profile after
`--profile`. Quit DSH before you use the terminal.

1. **Only when you come from a preview from before 1.0** (pre-V3: `dsh-fishball`, `fishball-connector`,
   `fishball-instance`, `fishball-embed-ui`, or standalone `fishball-ui` / `dsh-connector-ui`): remove those
   packages and delete `<DSH_HOME>/fishball/`. Nothing of them is migrated.

   **Never delete that folder if you have had any 1.x version, alphas included.** It holds all of Fishball's
   chats, Projects and tasks, and they cannot be recovered. Go straight to step 2.

2. **Install Fishball into your main DSH profile.** You do not install `fishball-core` or its amenities separately: `dsh-instance` automatically installs `fishball-core` (including `fishball-ui`, and bundling `fishball-heartbeat`, `fishball-taskboard`) into its private child DSH.

   - **Option A — From npm (the usual way):** install the bundle `dsh-fishball-bundle`, as the
     [root README's install step](../README.md#1-install) shows. That page is the one source for the
     command and the version. The bundle already holds `dsh-agent-connector` and `dsh-instance`.
     Do not install those packages separately
     beside it: that creates duplicate plugin entries.

     When offline from npm, `dsh-instance` embeds `fishball-core` (with its amenities) in
     `bundled/`. pnpm may list DSH's own packages as missing peers; DSH provides them when it runs,
     so that warning is expected.

   - **Option B — From GitHub source (pack & install offline when needed):**

     Use a checkout of this monorepo and run the following from its root (pack Fishball before
     `dsh-fishball-instance` so `dsh-instance` automatically embeds `fishball-core-1.6.0.tgz`
     into `bundled/`):

     ```bash
     npm run pack:v3
     (cd dsh-fishball-instance && npm run pack)
     ```

     Install `dsh-agent-connector` 1.6.0 or later first, from npm or packed in
     [its own repository](https://github.com/Areel-Fishball/dsh-agent-connector). Then install `dsh-instance` from its
     generated release folder (named after its version; the packer prints it) using the
     offline store helper. Use these installs instead of the bundle, never beside it:

     ```bash
     (cd dsh-fishball-instance/.runtime/release/1.6.0 &&
       FISHBALL_INSTANCE_STORE="$(node "$PWD/offline-store.mjs" "$PWD/pnpm-store" "$(dsh plugin --profile web root --silent)" "$(dsh plugin --profile web store path --silent)")" &&
       dsh plugin --profile web add "$PWD/dsh-instance-1.6.0.tgz" --offline --store-dir="$FISHBALL_INSTANCE_STORE" --cache-dir="$PWD/pnpm-cache" --registry=https://registry.npmjs.org)
     ```

3. **Start DSH.** The instance starts Fishball once DSH is ready. On its first start it creates the
   child under `<DSH_HOME>/fishball/runtime`, gives the child a token from this DSH's connector,
   and copies your DSH model list into the child once (see
   [Fishball's model](#fishballs-model)). The DSH home must be a canonical real path, not a path
   through a symbolic link such as `/tmp` (`/private/tmp` on macOS); otherwise the instance reports
   `INVALID_MAIN_HOME` and does not start.

4. **Open Fishball** with the fish in the sidebar, or with **Open Fishball** on the instance's
   settings page (DSH → Plugins → **Fishball instance**, the `dsh-instance` plugin). Open DSH at `127.0.0.1` or `localhost`: the
   window refuses other host names. The first-run guide opens there: it lets you connect
   external agents, choose the default model Fishball's DSH follows and connect a DSH. Every step can be skipped.

## Install (standalone: Fishball in its own DSH)

Use a separate DSH (on this machine or another one) as Fishball, and link it to the DSH you want it
to manage:

1. In the **managed DSH**, install `dsh-agent-connector`
   (`dsh plugin --profile web add dsh-agent-connector@1.6.0`).
2. In the **Fishball DSH**, install `fishball-core` (which already includes `fishball-ui`):

   - **From source release folder** (`npm run pack:v3` at the monorepo root):

     ```bash
     (cd dsh-fishball/.runtime/release/1.6.0 &&
       FISHBALL_STORE="$(node "$PWD/offline-store.mjs" "$PWD/pnpm-store" "$(dsh plugin --profile web root --silent)" "$(dsh plugin --profile web store path --silent)")" &&
       dsh plugin --profile web add "$PWD/fishball-core-1.6.0.tgz" --offline --store-dir="$FISHBALL_STORE" --cache-dir="$PWD/pnpm-cache" --registry=https://registry.npmjs.org)
     ```

   - **From npm (published under `alpha`):**

     ```bash
     dsh plugin --profile web add fishball-core@1.6.0
     ```

   As in the hosted install, remove any earlier Fishball packages first, and expect pnpm's missing-peer warning.
3. In **fishball-core**'s settings, set **Target** to the managed DSH's connector endpoint, for
   example `http://127.0.0.1:<port>/api/agent/mcp`.
4. Link it in one of two ways. Either way the token comes from **New token** on the managed DSH's
   connector settings page, and Fishball's id is sent for you.
   - **With a token:** paste the token into **Token for connecting a DSH** in fishball-core's
     settings and press **Save**. It is used at the next connection and saved once the target
     accepts it.
   - **With Connect:** host a Client ID Metadata Document (below), put its https URL in
     **Client metadata URL**, press **Connect**, open the approval page and enter the token there.
     The grant is saved and refreshed; a restart needs no new sign-in.

A target on another machine must be **https** (only loopback may use plain http), for example
through your own tunnel. Connect from a browser on another machine also needs Fishball's own page
served over https.

## Amenities (standalone installs)

`fishball-core` depends on and bundles `fishball-heartbeat` and `fishball-taskboard`, and its patch
inserts their rows. The connector has no amenities.

- **All-in-one embedded bundle (`dsh-fishball-bundle`):** already includes `dsh-agent-connector` and `dsh-instance` (which installs `fishball-core`, with its amenities, in its child DSH)—do not install any of those packages separately alongside it.
- **Manual hosted mode (`dsh-instance` + `dsh-agent-connector`):** nothing more to install on either side.
- **Standalone Fishball DSH (`fishball-core`):** core
  brings its amenities. Do not also install a member directly beside core: both would insert the
  same rows. A member can still be installed alone, without core. See
  `dsh-fishball/.runtime/release/1.6.0/INSTALL.md` after packing for exact offline/online commands.
- **Upgrading a standalone install:** remove an older `fishball-amenities`
  **before** upgrading (`dsh plugin --profile <profile> remove fishball-amenities`);
  otherwise both patches insert the same rows and DSH does not start. The row
  ids are unchanged, so saved settings carry over. On a managed DSH, remove an older
  `dsh-connector-amenities` too: its plugins have no successor. Embedded installs need nothing: `dsh-instance`
  withdraws `fishball-amenities` from an existing child.

## Fishball's model

- **The list:** the instance copies your DSH's API-key providers and their model lists into the
  child **once, automatically**, when the child is first created. After that, sync is manual: on the
  instance's settings page, **Model for Fishball** → **Check for new models** lists only providers
  the child lacks, and **Add selected** adds what you tick. OAuth/login providers, providers with
  custom headers and non-https endpoints are not offered; log in to those inside Fishball. Keys
  never reach the page, the logs or the chat. Providers Fishball already has are kept.
- **The choice:** sync only copies the list. Fishball has no model setting of its own: it always
  follows its hosting DSH's current default model (startup/restart and every change included).
  Fishball's first-run guide or **fishball-core's settings** (DSH default model)
  sets that DSH default model; task-board model choices stay independent.

## Connecting without pasting a token

### The Client ID Metadata Document

Connect (fishball-core) is a browser OAuth client without a secret. You host its
client document yourself on a public https URL with a path (not `/`). The connector fetches it with
no redirects, at most 5 KiB, and refuses private and loopback addresses. A template:

```json
{
  "client_id": "https://example.com/dsh/client.json",
  "client_name": "My Fishball",
  "redirect_uris": ["http://127.0.0.1/callback"],
  "token_endpoint_auth_method": "none"
}
```

`client_id` must equal the document's own URL. Clients use `http://127.0.0.1:<any port>/callback`;
a loopback redirect may differ from a registered one in its port only (`localhost` is a different
host). For Connect from a browser on another machine, also register
`https://<Fishball's own host>/api/fishball/connect/callback`.

### One departure from the MCP specification

The specification asks for https on every authorization-server URL. DSH's listener and the
connector's approval page are plain http on loopback, so on loopback the connector serves them
over http. Every non-loopback host must be https. The connector's own tunnel is for phones only; to reach it
from outside, put both listeners (DSH's port and the approval port, default 47615) behind your own
tunnel and start DSH with `--trusted-host`. Hosted MCP clients (for example Claude's hosted
connectors) call from their provider's servers and need such a tunnel.

## Uninstall

DSH runs no plugin code when a plugin is removed: removing it on the Plugins page stops it as
Disable does, and `dsh plugin remove` only runs pnpm. So the instance ships a cleanup command.

### `dsh-instance`

1. Quit DSH. That also stops Fishball's child.
2. **Only to delete everything in Fishball**, its chats, Projects and tasks included (this cannot be undone; skip it to keep them), run the
   cleanup command from the installed package:

   ```bash
   node ~/.dsh/profiles/web/node_modules/dsh-instance/uninstall.js
   ```

   It works on `$DSH_HOME` if set, else `~/.dsh`. For another home, add `--home <DSH_HOME>`.
3. Remove what you installed: `dsh plugin --profile web remove dsh-fishball-bundle`, or `dsh-instance` in its place if you
   installed that. You can also start DSH and remove it on the Plugins page.

**What it removes:** the whole `<DSH_HOME>/fishball/runtime` tree and nothing else: the child's
DSH home (its profile, every chat, Project and task, settings, model keys, presets and
placed plugins), its workspace and other folders, the owner marker, secret and logs. It keeps
`<DSH_HOME>/fishball/hosted.json` (the instance's id and the key of its token entry), so a
reinstalled Fishball is the same agent with the same sessions. It never touches the connector's token
entry; an entry you switched off stays off. If you will not reinstall, delete the entry yourself on the
connector's settings page. A symbolic link inside the tree is removed as a
link; what it points to is never touched.

**When it refuses**, it removes nothing and prints a code (exit code 1):

| Code | Meaning |
| --- | --- |
| `CHILD_RUNNING` | Fishball's child is still running. Quit DSH, wait a few seconds and run it again. |
| `CHILD_STATE_UNKNOWN` | Whether Fishball's child runs cannot be checked. The message names the cause. If `/bin/ps` cannot be run here (in a sandbox, say), quit DSH and run the command where it works. If the child's launch record is missing, its state cannot be confirmed: stop DSH, check that no Fishball child process is left running, then delete `<DSH_HOME>/fishball/runtime` yourself. This deletes all chats, Projects and tasks, as the command would. |
| `UNSAFE_DIRECTORY` | A folder on the way (`fishball`, `runtime` or one inside it) is a symbolic link, not private to you, or not a folder. |
| `UNOWNED_RUNTIME` | The tree belongs to another DSH home: its owner marker names a different home. |
| `INVALID_MAIN_HOME` | The home is not an absolute real path. Pass the real path with `--home`. |

"Nothing to remove" (exit code 0) means that home has no tree.

**Only to delete everything in Fishball** after the package is gone and the command with it: quit DSH and delete
`<DSH_HOME>/fishball/runtime` yourself. All chats, Projects and tasks are lost, and this cannot be undone. To keep them for a
later install, leave the folder where it is.

### `dsh-agent-connector`

Remove it like any plugin (`dsh plugin --profile web remove dsh-agent-connector`, or on the Plugins page).
Its data is kept, as for any DSH plugin. Agents using a removed connector lose their access. An older
`dsh-connector-adapter` or `dsh-connector-watchdog` that you added on its own is removed the same way.

### Fishball plugins in a standalone DSH

Remove `fishball-core` (its amenities go with it; remove an amenity installed on its own separately) like any plugin.

### Reinstall

Do step 2 of [Install (hosted)](#install-hosted-fishball-runs-inside-your-dsh) again and start DSH. Delete no folder. Without
the cleanup command, every chat, Project, task and setting is there again. After it, the instance starts with a fresh child and
syncs the model list once more. Fishball keeps its agent in the connector and the sessions it managed.

## Testing

Run the changed package’s tests from the monorepo root, on the current DSH:

```bash
npm run test:changed                         # the packages your changes touch
npm test --workspace fishball-heartbeat      # or one package: fishball-core, fishball-ui, fishball-taskboard, …
```

There is no day-to-day whole-repository run. Before a Fishball release only,
`npm run test:release -- --component=dsh-fishball` runs the Fishball packages and integration packages in parallel, one worker each, over every
supported DSH version. See [Testing](../TESTING.md) and [docs/testing/README.md](<docs/testing/README.md>).

## Licence

[MIT](../LICENSE). Each package carries its own `LICENSE` and, where it has third-party code,
`THIRD_PARTY_NOTICES.md`. The repository is public on GitHub, and the packages are on npm under the
`latest` tag (earlier prereleases under `alpha`).
