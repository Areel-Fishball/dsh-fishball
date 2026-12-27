# Unreleased

Changes on the development branch after [1.4.0](<1.4.0.md>). Move them into `<version>.md` when a version is
released, and update the links to this file.

**Coming from 1.3.1 or older?** Before you update, read [What stops working](<1.4.0.md#what-stops-working>), and do the steps under
[Upgrade notes](<1.4.0.md#upgrade-notes>). Reminders, script watches, automatic approvals and Fishball's own model choice do not come
along.

## Still on DSH 0.3?

You can stay on Fishball 1.4.0: it keeps working, and DSH 0.3 refuses to install this version. To move on, in this order:

1. **Quit DSH and copy your whole DSH home** (`~/.dsh`, or your `$DSH_HOME`). DSH 0.4 rewrites its list of workspaces at its first
   start, and DSH 0.3 then no longer opens your sessions or Fishball. This copy is the only way back.
2. **Update DSH to 0.4.0-rc.1.** With npm: `npm install -g @deepseek-ai/dsh@0.4.0-rc.1`. Without a version, npm may still give you 0.3.
3. **Install this version of Fishball** as the [README](<../../README.md>) says, then start DSH. Until then DSH starts without
   Fishball; your chats, Projects and tasks are kept.

To go back, quit DSH, put the copy in place of the home and install the DSH version you had. What you did since the copy is lost.

## Changes

- **Fishball now needs DSH 0.4.0-rc.1** or a later 0.4.0 build. It no longer runs on DSH 0.3: see [Still on DSH 0.3?](#still-on-dsh-03).
  The connector alone (`dsh-agent-connector`) still runs on DSH 0.3.0, so Fishball keeps managing a DSH that you have not updated.
- **A workspace whose folder was deleted or moved no longer keeps Fishball from starting.**
- **Open a work session on Fishball's page.** Press a session on a task card, or a running one under its target in the
  sidebar, to read all of it while it runs: messages, thinking, commands with their output, file changes, plans,
  questions and approvals. It is read-only. Keys and passwords are masked on the device before anything is sent. Both
  sides need this version; with an older connector the page asks to update it.
- **Fishball can install plugins for you from the chat.** Name an npm package, give the folder of a plugin you made, or say what
  you need and it looks for one. Nothing is installed before you agree on a card. It can uninstall them the same way. This also
  works where Fishball runs on its own.
- **An archived Project stays in the sidebar's tree.** It keeps its place under its parent, folded and dimmed, and a click opens its
  page, where you can restore it. The separate list of archived Projects is gone. Until you restore it, no session sees it at all:
  Fishball can no longer look it up either, also not when you ask.
- **Archiving a Project in DSH's own sidebar tells the session above it too.** When you delete a Project that is already archived,
  no session is told, and its old tasks show on your page only.
- **The tag under the FISHBALL mark says "DSH"**, on the page and in the settings preview.
- **Replies can quote you.** When Fishball answers one particular sentence of yours, that sentence stands above its reply, always
  whole and in your own words. Click it to go back to your message. By
  [CrossTheOcean](https://github.com/CrossTheOcean), in pull request 4.
- **Fishball can hand work to Codex, Claude Code and Antigravity.** It uses the ones already installed and signed in on the computer
  Fishball runs on, with their own sign-in and quota; it does not install them or set them up. Each has a switch under **Settings →
  Fishball → Connections → Coding agents on this computer**, off at first, and the first-run guide shows the ones it finds. What they
  ask permission for is judged like a request of a DSH: a high-risk one comes to you on a card, unless you switched **Ask before
  high-risk** off. Reading files, tests, builds and local commits in the task's own folder are low risk, so Fishball decides on them,
  though no sandbox holds them. Each also has a **Full access** switch, off at first: sessions started while it is on run any command, change files
  anywhere and use the network without asking. Switched off again, a turn that runs ends as it began, and from the next one on it asks. Codex
  was tested in version 0.180.0, and Antigravity in version 1.6.4 on Linux. A newer version works only for sessions with full access until Fishball
  has been tested with it; the page says so. Antigravity on macOS and Windows does not work yet. On Windows, Codex needs its own
  sandbox set up for administrators (`sandbox = "elevated"` under `[windows]` in Codex's `config.toml`), or full access.
- **With high-risk operations allowed, Fishball also answers the cards already open.** Switch **Ask before high-risk** off while
  approval cards wait, and the sessions that filed them hear of it and may answer in your place. The card then says that Fishball
  allowed or rejected the call. What you rejected stays rejected, and a call that may hide something is still allowed by nobody.
- **A task session no longer asks for wider access of its own.** It manages its work sessions and runs its checks in its own folder.
  A command that has to work outside goes to a work session, whose requests are judged as before. A request of the old kind that still
  waited when you update is gone, with its card.
- **A new first-run guide.** In four steps it helps you choose a model, connect a DSH that is already running, add plugins and send the
  first message. Every step can be skipped, and **Settings → General → First-run guide** opens it again. It replaces the first-run wizard
  of the instance.
- **Fishball no longer sends its token or a task to a program that only holds a DSH's port.** On `http://127.0.0.1` the DSH must prove
  that it knows the token, or the browser sign-in, before each request. **Update the connector to 1.5.0 on every DSH that Fishball reaches over plain
  http**, or Fishball stays disconnected and says so. https targets are not affected. A target saved as `http://localhost` is now
  dialled as `http://127.0.0.1`. Its token still works, with nothing to paste; one that was connected in the browser needs **Connect** once
  more. If a DSH on a shared computer was off for long with an earlier
  version, delete its token and create a new one.
- **Fishball's settings in the main DSH are one card**: its state, **Open Fishball**, **Restart**, **Reconnect** when the
  connection is missing, on/off and the port. The Fishball tab there is gone: plugins are installed, updated and removed on
  Fishball's own Plugins page. **Install to Fishball** stays on the page of each plugin in the main DSH.
- **Disable third-party plugins.** When a plugin keeps Fishball from starting, this button on the card starts it once without the plugins you
  installed or turned on. Nothing is uninstalled, though a plugin that cannot be left out for one start is switched off. Open Fishball, remove the bad one on
  its Plugins page and restart. A plugin that DSH cannot load at all is now skipped and no longer blocks the start.
- **Models are copied once, at Fishball's first start.** The check and copy buttons for later changes are gone: add or change a provider in
  Fishball's own settings.
- **Fishball ships inside `dsh-instance`.** The first start and an update need no download and no registry. Data, plugins and switches
  stay.
- **Removed:** the `remoteEmbedUrl` setting of `dsh-instance`, which relayed the embedded Fishball through the main DSH's public address. To
  reach Fishball from another machine, set its own port and public address in Fishball's settings.
- **The connector is a separate plugin now.** `dsh-agent-connector` has [its own repository](https://github.com/Arrosam/dsh-agent-connector) and versions of its own.
  It does one thing: it lets other agents and your phone manage the sessions of a DSH. `dsh-fishball-bundle` still brings it, and needs
  version 1.5.0 or later.
- **The connector's settings are called "Agent connector"**, no longer "Fishball connector". Its **Sidebar** settings (display name, own
  address, order, show) are gone, and so are the sidebar pages of other agents. Fishball's own sidebar entry and window stay; the instance
  draws them.
- **One DSH can no longer sign in to another DSH's connector.** `dsh-connector-adapter` and its tool `dsh_connector_sign_in` are gone. Published
  versions stay on npm but are not maintained. Fishball still connects to other DSHs. Other plugins can no longer add tools to the
  connector.
- **Fishball and a separately installed connector work together.** With both in one DSH, no new token could be made and Fishball
  sometimes stayed disconnected. If you installed `dsh-agent-connector` yourself, update it to 1.5.0 as well.
- **Reinstalling Fishball keeps its agent and its sessions.** A Fishball token that you switched off in the connector stays off after a
  reinstall and after **Reconnect**, until you switch it on again.
