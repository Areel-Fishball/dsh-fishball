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
- **A new first-run guide.** In four steps it helps you choose a model, connect a DSH that is already running, add plugins and send the
  first message. Every step can be skipped, and **Settings → General → First-run guide** opens it again. It replaces the first-run wizard
  of the instance.
