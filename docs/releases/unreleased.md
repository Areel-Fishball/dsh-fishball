# Unreleased

Changes on the development branch after [1.4.0](<1.4.0.md>). Move them into `<version>.md` when a version is
released, and update the links to this file.

## Changes

- **Open a work session on Fishball's page.** Press a session on a task card, or a running one under its target in the
  sidebar, to read all of it while it runs: messages, thinking, commands with their output, file changes, plans,
  questions and approvals. It is read-only. Keys and passwords are masked on the device before anything is sent. Both
  sides need this version; with an older connector the page asks to update it.
- **Fishball can install plugins for you from the chat.** Name an npm package, give the folder of a plugin you made, or say what
  you need and it looks for one. Nothing is installed before you agree on a card. It can uninstall them the same way. This also
  works where Fishball runs on its own.
- **Archiving a Project in DSH's own sidebar tells the session above it too.** When you delete a Project that is already archived,
  no session is told, and its old tasks show on your page only.
- **The tag under the FISHBALL mark says "DSH"**, on the page and in the settings preview.
- **Replies can quote you.** When Fishball answers one particular sentence of yours, that sentence stands above its reply, always
  whole and in your own words. Click it to go back to your message. By
  [CrossTheOcean](https://github.com/CrossTheOcean), in pull request 4.
- **A new first-run guide.** In four steps it helps you choose a model, connect a DSH that is already running, add plugins and send the
  first message. Every step can be skipped, and **Settings → General → First-run guide** opens it again. It replaces the first-run wizard
  of the instance.
- **Fishball no longer sends its token or a task to a program that only holds a DSH's port.** On `http://127.0.0.1` the DSH must prove
  that it knows the token, or the browser sign-in, before each request. **Update the connector to 1.5.0 on every DSH that Fishball reaches over plain
  http**, or Fishball stays disconnected and says so. https targets are not affected. A target saved as `http://localhost` is now
  dialled as `http://127.0.0.1`. Its token still works, with nothing to paste; one that was connected in the browser needs **Connect** once
  more. If a DSH on a shared computer was off for long with an earlier
  version, delete its token and create a new one.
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
