# The first-run guide

One guide for the desktop app and for an instance's page. The owner confirmed the design on 2026-12-26. Its code is
[`client.guide*.js`](../../dsh-fishball/packages/core/ui); it replaces the instance's own first-run wizard.

## The way through

| Step | What it does | What the fish does |
| --- | --- | --- |
| Model | Adds a provider with DSH's own form, and chooses two models: the default one of the DSH that hosts Fishball, which Fishball itself and Project sessions use, and the task sessions' own (`taskModel`), which follows the default until it is chosen. DSH's auxiliary model is left out, since nothing in Fishball uses it | A chip flies from the pointer into the fish, which is surprised and then smiles |
| Coding assistant | In the desktop app, installs its local DSH with one click. Shows the DSHs that Fishball already reaches, and Codex, Claude Code and Antigravity: one that is not on this computer says so and has no button. On a DSH of its own and in the desktop app it also connects an existing DSH, with its connector's address and token | One friend for each DSH circles the fish once and leaves |
| Arrival | Says that all is ready, in a page of its own look: no progress marks, one greeting in the middle, a field like the composer of the main session. Sends the first message of the manager session, or opens Fishball without one. While no model is chosen it says that instead and leads back to the model step | Comes to rest over the greeting, turns once about its upright axis and smiles, once. When the guide closes it flies to the Everything row; a note beside it says that Fishball is found there |

- Between steps the fish swims to its new place with a red trail. What it has taken is gone; only the fish stays.
- The first message never touches what is unsent in the main session. While its composer holds text or files, the guide sends nothing, keeps its own
  words, says so and offers to show that message.
- Every step can be passed over, and the guide can be left at any time. **Settings → General → First-run guide** opens it again, as does the line
  under the composer while no model is chosen.
- Inside the owner's DSH (`dsh-instance`) nothing is connected by hand: the instance connects that DSH by itself, and its row says whether it is connected, with a button
  to try again when it is not. The guide knows it by core's own mark, the `parent` entry in the list of DSHs. More DSHs are added in Fishball's settings, under Connections.
- With reduced motion nothing flies: the fish stands in its place and only its face changes.
- The guide is shown once per Fishball. The main row's `guideDone` setting records that it was finished or left.

## What it does not do

- It signs in to no Codex, Claude Code or Antigravity: it only switches on the ones that are ready.
- It has no DSH of its own to install. The desktop app has one, behind the route `api/fishball-local-dsh` (fishball-desktop, docs/LOCAL-DSH.md); where that route is missing, as in an instance, the row is missing too. That DSH gets a copy of Fishball's models once and then has its own, so where it has none that it can use, the row opens its page. The row says the step that is under way and why something failed, and is the same row as that DSH's own in Fishball's list.
- It offers no plugins: Fishball recommends none (the owner, 2026-12-30). They are installed on DSH's own Plugins page.
- It asks for no key of a coding assistant and explains no installation of one. Only what is already set up can be connected.

## The desktop app

The app's own page, which shows the first download, lies over the window until the guide is ready. It loads Fishball with `#cover=1` in the address.
The guide then waits and says so with `data-fishball-guide="cover"` on `<html>`. The app tells it where its own fish stands with the window event
`fishball:uncover` (`{x, y, size}`), and takes its page away once the guide has drawn the fish in the same place. The app sends the event also when no guide waits, so that one that is opened
later does not. Should an app say nothing, the guide starts by itself after five seconds of drawn frames: a page that is covered draws none.
