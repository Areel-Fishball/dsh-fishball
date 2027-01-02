# The first-run guide

One guide for the desktop app and for an instance's page. The owner confirmed the design on 2026-12-26, its first step on 2027-01-02, and asked for the test of the chosen model the same day. Its code is
[`client.guide*.js`](../../dsh-fishball/packages/core/ui); it replaces the instance's own first-run wizard.

## The way through

One fish swims through all four pages, and what it meets is what is set up there. The owner approved the picture on 2027-01-02 (「按这个写」, 「后面的引导页也都按这种风格做的有趣一些吧」): the page's own ground, light or dark, with Fishball's pink as the only accent.

| Page | What it does | What swims |
| --- | --- | --- |
| Agents | For Fishball's own sessions, in place of an API: one press puts DSH-NTR into the DSH that hosts Fishball, then a press on an agent lets it join. Until the plugin is there, the page says in two sentences what it is for. Beside that stands the pink button **Or by API** (「API 接入」), which opens the form that adds a provider | The fish leads a school of agents' marks. A quick pointer scatters it, as another fish would. Once DSH-NTR has answered, only the agents that were found stay, with their names, and nothing runs from the pointer while one has to choose. Each keeps its place: one that joined only grows brighter and larger, since that comes seconds after the press, when one may be aiming at the next. They gather behind the fish on the way to the next page |
| Model | Two models, one after the other: the default one of the DSH that hosts Fishball, which Fishball itself and Project sessions use, and then the task sessions' own (`taskModel`), which may stay with the default. Each with its reasoning effort, one square for each step that the model has. A connected agent's models stand in the same list, so nobody who has one needs an API key. A provider is added with DSH's own form, in the page. DSH's auxiliary model is left out, since nothing in Fishball uses it | Up to five models swim ahead; all are in the list. The chosen one waits at the mouth under a ring while it is tested. If it answers, it is eaten: the eye goes to the middle of the face, and only there it smiles. If not, a cross, and it is spat out, with the reason |
| DSH | One DSH at a time: in the desktop app its local DSH, installed with one press; or one that exists already, connected with its connector's address and token | A second, small fish is built in four pieces, one for each step of the real installation. Copies of the agents swim over to it. An existing DSH looks in from the edge, comes over, and goes back under a cross when it cannot be connected |
| First message | Sends the first message of the manager session, or opens Fishball without one. While no model is chosen it says that instead and leads back to the model page | All swim into the picture of the Everything row; a note beside it says that Fishball is found there |

- **Places and movement.** `client.guide-scene.js` says where everything is to be, from the page and the size of the scene alone; `client.guide-motion.js` lets it swim there, by transforms and opacity only. With more agents than two rows beside the fish can hold, or in a narrow window, they stand in a grid under it and the page scrolls. Nothing is drawn while the window is hidden, and with reduced motion everything is at its place at once and no frame is asked for.
- **What is pressed.** One white main button for the next step; the pink one only for the API, beside it (「跳过改为接入API模型的按钮要高亮」). **Skip guide** leads to the last page, where **Open Fishball** leaves. A narrow window keeps the buttons at its bottom.
- **Connecting an agent** (`src/own-agents/connect.js`): Fishball adds DSH-NTR's own definition of it to DSH-NTR's list and waits until it has started once and told its models; they are in the model lists at once, without a restart of DSH. The agent then joins, or says Not Signed In (the agent's own error says so), Not Responding (it did not start, or told nothing for DSH-NTR's minute) or Not Supported (it takes no MCP servers over HTTP). Retry saves the same definition again, which ends the agent's program, so that it finds a sign-in made meanwhile. The states last as long as DSH runs; afterwards an agent that is in the list counts as connected.
- **The introduction** (the owner: 「这一步需要说明这个插件是干什么的……说如果你希望用非API提供的订阅就需要安装这个」) stands until DSH-NTR's agents are listed, also while it is being installed and when that fails. It speaks of subscriptions in general: no vendor is said to allow it.
- **The marks** (「所有的Coding Agent的图标都做成品牌粉」; `client.guide-agents.js`) are looked up by DSH-NTR's id of an agent, for the picture alone. They are shapes, all filled with one variable. Claude Code and Antigravity have signs of our own; Gemini CLI, Kiro, Kimi Code, Oh My Pi and any agent that is not known have the neutral picture. Several makers ask for their own colours, which is the owner's decision to take. Sources and terms: [THIRD_PARTY_NOTICES](../../dsh-fishball/packages/core/THIRD_PARTY_NOTICES.md). With a new version of DSH-NTR, look at its list again.
- Which agents can join is DSH-NTR's answer alone, and nothing an agent does depends on its name. Those it starts with npx can wherever there is npx, used before or not; the first start of one downloads it from npm. An agent may start without saying that it is not signed in: then the first conversation says it.
- **The test message** (`src/model/test.js`, route `api/fishball/model/test`; the owner: 「在配置好模型之后会自动发一个消息测试一下，如果连通了才显示配置成功，否则就在这一步提示去正确配置」): every model takes the same way, behind an API or an external agent.
  - Core sends "Reply with OK." through DSH's model service, as a conversation's request goes, with the chosen effort. It belongs to no session and has no tools, so DSH keeps nothing of it. An external agent answers in a hidden session of DSH-NTR's own, in an empty folder, where DSH-NTR lets it do no more than read; the agent's program may keep that session in its own history.
  - The page says Testing…, then Setup Complete, or in one sentence what is wrong, and the main button becomes **Test Again**. A model that failed stays chosen. What is known of the cause comes from DSH's own failure code: no sign-in or key, a model that is not available, a used-up quota, too many requests, no connection, no answer; anything else says only that the test failed.
  - Core keeps the result while DSH runs, so opening the page again, reloading it or pressing twice starts no second test. Choosing another model ends a running test of the first. A changed provider, address or key makes every result void. So does a sign-in, but not for a test that runs: a provider may renew one in the middle of a request. Coming back to the step asks a failed model again.
  - It waits 90 seconds: DSH-NTR gives an agent 60 to start, and then it still has to answer.
  - An agent that says it is not signed in is started anew and asked once more, since its program may run since before the sign-in.
  - **Next** waits for the answer. **Skip guide** does not, so nobody without a network is held here; the choice is saved either way.
  - Not found out: whether a model can use Fishball's tools, and an agent that answers although it is not signed in.
- No default model is chosen for the owner.
- DSH ends the step as soon as the main session has its first message. What was drawn stays until all have swum home.
- The first message never touches what is unsent in the main session. While its composer holds text or files, the guide sends nothing, keeps its own
  words, says so and offers to show that message.
- Every step can be passed over, and the guide can be left at any time. **Settings → General → First-run guide** opens it again, as does the line
  under the composer while no model is chosen.
- Inside the owner's DSH (`dsh-instance`) nothing is connected by hand: the instance connects that DSH by itself, and the page says whether it is connected, with a button
  to try again when it is not. So it does for a DSH that was connected before and is not reached now. The guide knows it by core's own mark, the `parent` entry in the list of DSHs. More DSHs are added in Fishball's settings, under Connections.
- The guide is shown once per Fishball. The main row's `guideDone` setting records that it was finished or left.

## What it does not do

- It has no DSH of its own to install. The desktop app has one, behind the route `api/fishball-local-dsh` (fishball-desktop, docs/LOCAL-DSH.md); where that route is missing, as in an instance, the page begins with the form for an existing one. That DSH takes over once what is set up in Fishball's DSH, and then has its own. While its plugins are copied, and where one failed, the page says so. Below stands its default model, one of its own or one of its external agents (`api/fishball-local-dsh/models`). Where there is nothing to choose, a button opens that DSH's own page. The page says the step that is under way and why something failed.
- It offers no plugins: Fishball recommends none (the owner, 2026-12-30). They are installed on DSH's own Plugins page.
- It asks for no key of an external agent and signs in to none, installs no agent, and adds none with a command of the owner's own. In Fishball's own DSH that is in Settings > NTR; for a connected DSH, Settings > Connections puts DSH-NTR there, and the owner adds the agents in that DSH's Settings > NTR.

## The desktop app

The app's own page, which shows the first download, lies over the window until the guide is ready. It loads Fishball with `#cover=1` in the address.
The guide then waits and says so with `data-fishball-guide="cover"` on `<html>`. The app tells it where its own fish stands with the window event
`fishball:uncover` (`{x, y, size}`), and takes its page away once the guide has drawn the fish in the same place. The app sends the event also when no guide waits, so that one that is opened
later does not. Should an app say nothing, the guide starts by itself after five seconds of drawn frames: a page that is covered draws none.
