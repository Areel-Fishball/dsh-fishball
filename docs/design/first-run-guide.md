# The first-run guide

One guide for the desktop app and for an instance's page. The owner confirmed the design on 2026-12-26 and its first step on 2027-01-02. Its code is
[`client.guide*.js`](../../dsh-fishball/packages/core/ui); it replaces the instance's own first-run wizard.

## The way through

| Step | What it does | What the fish does |
| --- | --- | --- |
| Agents | For Fishball's own sessions, in place of an API: one press puts DSH-NTR into the DSH that hosts Fishball, then each agent that it could start here has a line with **Connect**. Without one, the button at the bottom says that it skips to the API setup | One friend for each connected agent circles the fish once and leaves |
| Model | Adds a provider with DSH's own form, and chooses two models: the default one of the DSH that hosts Fishball, which Fishball itself and Project sessions use, and the task sessions' own (`taskModel`), which follows the default until it is chosen. A connected agent's models stand in the same lists, so nobody who has one needs an API key. DSH's auxiliary model is left out, since nothing in Fishball uses it | A chip flies from the pointer into the fish, which is surprised and then smiles |
| DSH | In the desktop app, installs its local DSH with one click. Shows the DSHs that Fishball already reaches; under each connected one stands the line of its external agents, with the button that puts the plugin DSH-NTR there (DESIGN §50). Next goes on without it. On a DSH of its own and in the desktop app it also connects an existing DSH, with its connector's address and token | One friend for each DSH circles the fish once and leaves |
| Arrival | Says that all is ready, in a page of its own look: no progress marks, one greeting in the middle, a field like the composer of the main session. Sends the first message of the manager session, or opens Fishball without one. While no model is chosen it says that instead and leads back to the model step | Comes to rest over the greeting, turns once about its upright axis and smiles, once. When the guide closes it flies to the Everything row; a note beside it says that Fishball is found there |

- **Connecting an agent** (`src/own-agents/connect.js`): Fishball adds DSH-NTR's own definition of it to DSH-NTR's list and waits until it has started once and told its models; they are in the model lists at once, without a restart of DSH. The line then says Connected, Not Signed In (the agent's own error says so), Not Responding (it did not start, or told nothing for DSH-NTR's minute) or Not Supported (it takes no MCP servers over HTTP). Retry saves the same definition again, which ends the agent's program, so that it finds a sign-in made meanwhile. The states last as long as DSH runs; afterwards an agent that is in the list counts as connected.
- Which agents have a line is DSH-NTR's answer alone, and no agent is known by its name. Those it starts with npx have one wherever there is npx, used before or not; the first start of one downloads it from npm. An agent may start without saying that it is not signed in: then the first conversation says it.
- No default model is chosen for the owner.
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

- It has no DSH of its own to install. The desktop app has one, behind the route `api/fishball-local-dsh` (fishball-desktop, docs/LOCAL-DSH.md); where that route is missing, as in an instance, the row is missing too. That DSH gets a copy of Fishball's models once and then has its own, so where it has none that it can use, the row opens its page. The row says the step that is under way and why something failed, and is the same row as that DSH's own in Fishball's list.
- It offers no plugins: Fishball recommends none (the owner, 2026-12-30). They are installed on DSH's own Plugins page.
- It asks for no key of an external agent and signs in to none, installs no agent, and adds none with a command of the owner's own. In Fishball's own DSH that is in Settings > NTR; for a connected DSH the owner adds the agents there, in that DSH's Settings > NTR.

## The desktop app

The app's own page, which shows the first download, lies over the window until the guide is ready. It loads Fishball with `#cover=1` in the address.
The guide then waits and says so with `data-fishball-guide="cover"` on `<html>`. The app tells it where its own fish stands with the window event
`fishball:uncover` (`{x, y, size}`), and takes its page away once the guide has drawn the fish in the same place. The app sends the event also when no guide waits, so that one that is opened
later does not. Should an app say nothing, the guide starts by itself after five seconds of drawn frames: a page that is covered draws none.
