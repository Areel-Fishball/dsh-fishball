# The first-run guide

One guide for the desktop app and for an instance's page. The owner confirmed the design on 2026-12-26, its first step on 2027-01-02, and asked for the test of the chosen model the same day. Its code is
[`client.guide*.js`](../../dsh-fishball/packages/core/ui); it replaces the instance's own first-run wizard.

## The way through

| Step | What it does | What the fish does |
| --- | --- | --- |
| Agents | For Fishball's own sessions, in place of an API: one press puts DSH-NTR into the DSH that hosts Fishball, then each agent that it could start here has a line with **Connect**. Until the plugin is there, the step says in two sentences what it is for, over a few agents' marks. Without an agent, the button at the bottom says that it skips to the API setup | One friend for each connected agent circles the fish once and leaves |
| Model | Adds a provider with DSH's own form, and chooses two models: the default one of the DSH that hosts Fishball, which Fishball itself and Project sessions use, and the task sessions' own (`taskModel`), which follows the default until it is chosen. A connected agent's models stand in the same lists, so nobody who has one needs an API key. Each chosen model gets one test message by itself, and only its answer makes the setup complete. DSH's auxiliary model is left out, since nothing in Fishball uses it | A chip flies from the pointer into the fish, which is surprised and then smiles |
| DSH | In the desktop app, installs its local DSH with one click. Shows the DSHs that Fishball already reaches; under each connected one stands the line of its external agents, with the button that puts the plugin DSH-NTR there (DESIGN §50). Next goes on without it. On a DSH of its own and in the desktop app it also connects an existing DSH, with its connector's address and token | One friend for each DSH circles the fish once and leaves |
| Arrival | Says that all is ready, in a page of its own look: no progress marks, one greeting in the middle, a field like the composer of the main session. Sends the first message of the manager session, or opens Fishball without one. While no model is chosen it says that instead and leads back to the model step | Comes to rest over the greeting, turns once about its upright axis and smiles, once. When the guide closes it flies to the Everything row; a note beside it says that Fishball is found there |

- **Connecting an agent** (`src/own-agents/connect.js`): Fishball adds DSH-NTR's own definition of it to DSH-NTR's list and waits until it has started once and told its models; they are in the model lists at once, without a restart of DSH. The line then says Connected, Not Signed In (the agent's own error says so), Not Responding (it did not start, or told nothing for DSH-NTR's minute) or Not Supported (it takes no MCP servers over HTTP). Retry saves the same definition again, which ends the agent's program, so that it finds a sign-in made meanwhile. The states last as long as DSH runs; afterwards an agent that is in the list counts as connected.
- **The introduction** (the owner, 2027-01-02: 「这一步需要说明这个插件是干什么的……说如果你希望用非API提供的订阅就需要安装这个。然后弄几个AI Agents的图标放那堆在一起」) stands until DSH-NTR's agents are listed, also while it is being installed and when that fails. It speaks of subscriptions in general: no vendor is said to allow it. Its picture has one accessible name, the agents it shows.
- **The marks** (「用更直观的Logo，并配上颜色。Antigravity就用紫色」; `client.guide-agents.js`) are looked up by DSH-NTR's id of an agent, for the picture beside its name and for the friend that circles the fish, and nothing else hangs on them. They keep their makers' shapes and colours, which several makers ask for, so every tile is white in light and dark, and black marks stay legible. Claude Code and Antigravity have signs of our own; Gemini CLI, Kiro, Kimi Code, Oh My Pi and any agent that is not known have the neutral picture. Sources and terms: [THIRD_PARTY_NOTICES](../../dsh-fishball/packages/core/THIRD_PARTY_NOTICES.md). With a new version of DSH-NTR, look at its list again.
- Which agents have a line is DSH-NTR's answer alone, and nothing an agent does depends on its name. Those it starts with npx have one wherever there is npx, used before or not; the first start of one downloads it from npm. An agent may start without saying that it is not signed in: then the first conversation says it.
- **The test message** (`src/model/test.js`, route `api/fishball/model/test`; the owner: 「在配置好模型之后会自动发一个消息测试一下，如果连通了才显示配置成功，否则就在这一步提示去正确配置」): every model takes the same way, behind an API or an external agent.
  - Core sends "Reply with OK." through DSH's model service, as a conversation's request goes, with the chosen effort. It belongs to no session and has no tools, so DSH keeps nothing of it. An external agent answers in a hidden session of DSH-NTR's own, in an empty folder, where DSH-NTR lets it do no more than read; the agent's program may keep that session in its own history.
  - The line under the model says Testing…, then Setup Complete, or in one sentence what is wrong, with **Test Again**. What is known of the cause comes from DSH's own failure code: no sign-in or key, a model that is not available, a used-up quota, too many requests, no connection, no answer; anything else says only that the test failed.
  - Core keeps the result while DSH runs, so opening the page again, reloading it or pressing twice starts no second test. Choosing another model ends a running test of the first. A changed provider, address or key makes every result void. So does a sign-in, but not for a test that runs: a provider may renew one in the middle of a request. Coming back to the step asks a failed model again.
  - It waits 90 seconds: DSH-NTR gives an agent 60 to start, and then it still has to answer.
  - An agent that says it is not signed in is started anew and asked once more, since its program may run since before the sign-in.
  - **Next** waits for the answer. **Skip** does not, so nobody without a network is held here; the choice is saved either way.
  - Not found out: whether a model can use Fishball's tools, and an agent that answers although it is not signed in.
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

- It has no DSH of its own to install. The desktop app has one, behind the route `api/fishball-local-dsh` (fishball-desktop, docs/LOCAL-DSH.md); where that route is missing, as in an instance, the row is missing too. That DSH takes over once what is set up in Fishball's DSH, and then has its own. While its plugins are copied, and where one failed, the row says so. Under it stands its default model, one of its own or one of its external agents (`api/fishball-local-dsh/models`). Where there is nothing to choose, the row opens its page. The row says the step that is under way and why something failed, and is the same row as that DSH's own in Fishball's list.
- It offers no plugins: Fishball recommends none (the owner, 2026-12-30). They are installed on DSH's own Plugins page.
- It asks for no key of an external agent and signs in to none, installs no agent, and adds none with a command of the owner's own. In Fishball's own DSH that is in Settings > NTR; for a connected DSH the owner adds the agents there, in that DSH's Settings > NTR.

## The desktop app

The app's own page, which shows the first download, lies over the window until the guide is ready. It loads Fishball with `#cover=1` in the address.
The guide then waits and says so with `data-fishball-guide="cover"` on `<html>`. The app tells it where its own fish stands with the window event
`fishball:uncover` (`{x, y, size}`), and takes its page away once the guide has drawn the fish in the same place. The app sends the event also when no guide waits, so that one that is opened
later does not. Should an app say nothing, the guide starts by itself after five seconds of drawn frames: a page that is covered draws none.
