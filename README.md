<div align="center">

<img src="assets/fishball-icon.svg" alt="Fishball for DSH" width="88">

<h1>Fishball for DSH</h1>

<p><b>A highly extensible personal agent that runs on your own machine and looks after your other AI sessions for you.</b></p>

<p>
  <a href="#why-fishball"><b>Why Fishball</b></a> ·
  <a href="#features"><b>Features</b></a> ·
  <a href="#quick-start-embedded-edition"><b>Quick start</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#for-integrators-mcp--oauth-21"><b>MCP &amp; OAuth</b></a> ·
  <a href="README.zh-CN.md"><b>中文</b></a>
</p>

<p>
  <a href="https://www.npmjs.com/package/dsh-fishball-bundle"><img alt="npm" src="https://img.shields.io/npm/v/dsh-fishball-bundle?label=npm&color=22d3ee&labelColor=0c1219"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-5eead4?labelColor=0c1219"></a>
  <img alt="DSH 0.2.2 line" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.2.2--rc.3%20(0.2.2%20line)-a78bfa?labelColor=0c1219">
  <img alt="DSH 0.3.0 line" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.3.0--rc.2%20(0.3.0%20line)-a78bfa?labelColor=0c1219">
  <img alt="DSH 0.4.0 line" src="https://img.shields.io/badge/DSH-%E2%89%A5%200.4.0--rc.1%20(0.4.0%20line)-a78bfa?labelColor=0c1219">
  <br>
  <img alt="Protocol" src="https://img.shields.io/badge/protocol-MCP%20%2B%20OAuth%202.1-38bdf8?labelColor=0c1219">
  <img alt="Node" src="https://img.shields.io/badge/node-24.22.3%2B%20%7C%2026.13.1%2B-3c873a?logo=nodedotjs&logoColor=white&labelColor=0c1219">
  <a href="https://github.com/Areel-Fishball/dsh-fishball/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/Areel-Fishball/dsh-fishball?color=eab308&labelColor=0c1219"></a>
</p>

</div>

---

## At a glance

Fishball is a personal agent for DeepSeek Harness (DSH). It looks after your other DSH sessions so that you only step in when a session really needs you.

- **Fewer interruptions.** Hand a session to Fishball and it settles routine permission requests, questions and plan reviews within what you asked for.
- **One place to answer.** Whatever needs you arrives as question cards above the composer of Fishball's chat: questions are yellow, notices blue, approvals red. Pick an option or type your answer.
- **A Task Board.** Fishball keeps work and watching tasks in Projects, together with the sessions working on them, so you see what is running, blocked or waiting for you. A Project's session checks each result for you, and the code of each task stays on a branch of its own until you have it merged.
- **Project sessions.** Every Project has a session of its own that you can talk to, and each task is led by its own session. When a Project grows, its session opens sub-Projects for its themes.
- **Reach it from other agents and your phone.** Claude Code, your own scripts or a Fishball in another DSH connect over MCP with OAuth 2.1, and a phone pairs by scanning a QR code.

**Install in three steps** (macOS or Linux for now; on Windows, please use the [desktop app](https://github.com/Areel-Fishball/fishball-desktop/releases/latest))

1. Add the bundle version for your DSH release. With DSH quit, in the terminal:
   - **DSH 0.2.2 line (from `0.2.2-rc.3`):** `dsh plugin --profile web add dsh-fishball-bundle@1.3.0`
   - **DSH 0.3.0 line (from `0.3.0-rc.2`):** `dsh plugin --profile web add dsh-fishball-bundle@1.4.0`
   - **DSH 0.4.0 line (from `0.4.0-rc.1`):** `dsh plugin --profile web add dsh-fishball-bundle@1.6.0`

   Or with DSH running, open **Plugins → Add plugin** and enter the same `package@version`.
2. Start DSH if it is not running, and click **Fishball** in the sidebar.
3. Choose the model in Fishball's first-run guide, then hand a session over from its menu (**Hand over to Fishball**).

**Safety**

- **Local first:** Fishball runs in a private child DSH on your own machine. What it reads goes to the model provider you choose, unless that model runs on your machine. Watches and remote targets can also send data out.
- **No direct file edits:** Fishball reads and passes on information. What it writes of its own are its presets. Files are changed by the sessions it starts, each task in a Git worktree of its own.
- **Scoped access:** an agent reaches only the sessions it started or that you handed over, and you can take a session back at any time.
- **Secure transport:** plain HTTP is accepted only on loopback addresses, and each access token is shown once.

### Which package do I need?

| You want | Install | Catalog entry |
| --- | --- | --- |
| Fishball on the DSH you work in (most people) | [`dsh-fishball-bundle`](https://www.npmjs.com/package/dsh-fishball-bundle) only. It already contains the connector and places `fishball-core` in its child DSH, so do not install those two as well. | `dsh-fishball` |
| Other agents (Claude Code, scripts, a phone) to drive this DSH, without Fishball | [`dsh-agent-connector`](https://github.com/Areel-Fishball/dsh-agent-connector/blob/main/packages/dsh-connector/README.md) only | None: install `dsh-agent-connector` from npm |
| Fishball in its own dedicated DSH that manages one or more other DSHs (advanced) | [`fishball-core`](dsh-fishball/packages/core/README.md) on the dedicated DSH, and `dsh-agent-connector` on each managed DSH. Never install `fishball-core` on the DSH you work in. | `dsh-fishball#core` |

### Screenshots

![Screenshot: Fishball's question deck above the composer, with a yellow question card open in front of two red approval cards and a blue notice](assets/screenshots/a1-question-deck.png)
![Screenshot: Fishball's wrap-up of the sessions it looked after, and the two things that still need you](assets/screenshots/a2-fishball-chat.png)
![Screenshot: the Task Board home with its four counts and the shop-api release and docs Projects](assets/screenshots/a3-task-board.png)
![Screenshot: a session menu open on Hand over to Fishball or Claude Code, beside a session managed by Fishball with Take back](assets/screenshots/a4-hand-over.png)
![Screenshot: the first-run guide on its model step](assets/screenshots/a5-first-run.png)
![Screenshot: the question deck in dark theme](assets/screenshots/a7-question-deck-dark.png)

---

## Why Fishball

### The problem

- **Running many AI sessions drains you.** Every session stops to ask for a permission, an answer or a plan review. Keeping track of all of them costs more attention and energy than the work itself.
- **Proprietary personal agents lock you in.** Their assistant only works inside their framework, with their models and their cloud.
- **AI and tools from different platforms can't work together.** Each agent lives in its own silo, with no common way to hand work across.

### The solution

- **Fishball handles the small stuff.** A dedicated assistant session watches your other DSH sessions. It sums up their progress, passes on or answers routine permission requests, questions and plan reviews, and starts work for you. Your attention goes only where it is needed.
- **A highly extensible framework that connects to what you want.**
  - **Open to DSH plugins:** Fishball is built from DeepSeek Harness (DSH) plugins and can use the wide range of DSH plugins already out there.
  - **Open through MCP:** sessions are exposed over MCP with OAuth 2.1, so almost any agent can manage them: Claude Code, your own bots, scripts, or a Fishball in another DSH.
  - **Plugin-based all the way down:** every part, from the core to each amenity, is a separate plugin. You can add, swap or write your own, so there's no fixed limit on what it can do.

### Make your personal agent truly personal

Fishball is a highly extensible personal agent that **stays on your machine**. Your sessions and tasks are stored there. It sends what it needs to the model you choose, which can be **your own local AI** model. It only reads and passes on information: it never edits your project files directly.

---

## Features

| | What it does for you |
| --- | --- |
| **Hand over / Take back** | Hand any DSH session to Fishball from the session menu, and take it back whenever you want. |
| **Approvals and questions** | Permission requests, questions and plan reviews go from the session to Fishball, and on to you only when they need you. |
| **Supervision** | The session hierarchy supervises: a task’s own session supervises its workers, and the Project session supervises its Project’s tasks through their reports and run events, never their transcripts. |
| **Progress updates** | Fishball’s final replies and useful worker updates appear directly in chat. The sidebar calls attention to key task changes and new Fishball cards. |
| **Task board and memo pad** | `fishball-taskboard` keeps Fishball's tasks in Projects (folders), with the sessions working on them, in a sidebar tab. A Project's session accepts the results of its tasks; you can drop or reopen any task, and decide on what it brings to you. To accept every result yourself, switch **Let Project sessions mark tasks as finished** off in Fishball's settings, under **Add-ons**. |
| **Always warm** | `fishball-heartbeat` keeps Fishball's prompt cache warm with useful turns while it is idle. |
| **A Git worktree for each task** | In a Git repository every task works on its own branch, in a folder of its own, so tasks don't get in each other's way or in yours. A finished task's work is merged when you say so, or as a step of the task. |
| **Persona, schedules, presets** | Shape how your assistant behaves, what it does at set times and what it remembers. Say a lasting wish in a Project's chat and it holds for that Project and everything below it; say it in Everything and it holds everywhere. Every session starts with the presets that apply to it. |
| **Many DSH instances** | Manage several DSH targets, on this computer or on remote servers. |
| **External agents** | Through the third-party plugin DSH-NTR, which Fishball installs at a press, Codex, Claude Code, Antigravity and others can run the working sessions of a task. They can also run Fishball's own sessions (beta): Everything and the Projects, or the task sessions. |
| **Any agent, any platform** | The same MCP + OAuth 2.1 endpoint works for external agents as well as Fishball. |

---

## Choose an edition

| | **Embedded** (recommended) | **Standalone** |
| --- | --- | --- |
| Where Fishball runs | A private child DSH started and supervised by your main DSH | Its own separate DSH, on the same computer or a server |
| Install | One package: `dsh-fishball-bundle` | `dsh-agent-connector` on each managed DSH, `fishball-core` on the Fishball DSH |
| Best for | One DSH, the simplest setup | Managing several DSH instances, or remote machines |

---

## Quick start (Embedded edition)

### Prerequisites

| Requirement | Detail |
| --- | --- |
| **System** | The plugin version supports macOS and Linux for now. On Windows, please use the [desktop app](https://github.com/Areel-Fishball/fishball-desktop/releases/latest). |
| **DSH** | DSH Web or DSH-X on one of the supported release lines below. Older DSH, 0.2.3, 0.3.1 and 0.4.1 builds are not supported. |
| **Node.js** | DSH 0.3.0 and 0.4.0 lines: `24.22.3` or a later 24.x, or `26.13.1+`. DSH 0.2.2 line: `24.9+`. Package tooling: `22.14+`. |
| **`$DSH_HOME`** | Default `~/.dsh` must be a **real, non-symlink** directory (otherwise `dsh-instance` refuses with `INVALID_MAIN_HOME`). |

| DSH release line | Supported `engines.dsh` range | Fishball version |
| --- | --- | --- |
| 0.2.2 | `>=0.2.2-rc.3 <0.2.3-0` | `1.3.0` |
| 0.3.0 | `>=0.3.0-rc.2 <0.3.1-0` | `1.4.0` |
| 0.4.0 | `>=0.4.0-rc.1 <0.4.1-0` | `1.6.0` |

This page describes Fishball 1.6.0. For an older version, read the README of [1.5.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.5.0/README.md), [1.4.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.4.0/README.md) or [1.3.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.3.0/README.md).

**Upgrading from 1.3.1?** Back up the whole DSH profile and data folder and read the [1.4.0 upgrade notes](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.4.0/docs/releases/1.4.0.md#upgrade-notes) first: without a full backup there is no way back.

**Coming from 1.5.0?** Read [what changes with 1.6.0](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.6.0/docs/releases/1.6.0.md#before-you-update) first.

**Coming from DSH 0.3?** Read the [1.5.0 upgrade notes](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.5.0/docs/releases/1.5.0.md#still-on-dsh-03) first. The same holds: no way back without a full backup.

### 1. Install

In DSH, open **Plugins → Add plugin**, enter the `dsh-fishball-bundle@version` for your DSH release and switch it on. Or quit DSH and run one of these commands in your terminal (replace `web` with your DSH profile name). Keep the version, so that you don't get a release for another DSH line.

```bash
# DSH 0.2.2 line, from 0.2.2-rc.3
dsh plugin --profile web add dsh-fishball-bundle@1.3.0

# DSH 0.3.0 line, from 0.3.0-rc.2
dsh plugin --profile web add dsh-fishball-bundle@1.4.0

# DSH 0.4.0 line, from 0.4.0-rc.1
dsh plugin --profile web add dsh-fishball-bundle@1.6.0
```

*(pnpm may print missing-peer warnings for `@deepseek-ai/*` packages. DSH provides those at runtime, so the warnings are expected.)*

> **Updating Fishball?** With DSH quit, use the terminal command above, or open **Plugins → Fishball** in DSH and press **Update to 1.6.0**. **Add plugin** refuses a plugin that is already installed. Do not run the first command under **Uninstall** below: it deletes your chats, Projects and tasks. From DSH 0.3, read [Still on DSH 0.3?](https://github.com/Areel-Fishball/dsh-fishball/blob/v1.5.0/docs/releases/1.5.0.md#still-on-dsh-03) first.

> **Upgrading from an old preview?** Only for previews from before 1.0 (pre-V3: `dsh-fishball`, `fishball-connector`, `fishball-instance`, `fishball-embed-ui`): remove those packages and delete `<DSH_HOME>/fishball/`. **Never delete that folder if you have had any 1.x version, alphas included: it holds all of Fishball's chats, Projects and tasks, and they cannot be recovered.**

> **Installed the parts one by one?** Remove `dsh-agent-connector`, `dsh-connector-amenities` and `dsh-instance` first, and delete no folder. The bundle already contains them, so installing them separately creates duplicate plugin entries. Fishball's child needs nothing: `dsh-instance` withdraws an old `fishball-amenities` there by itself.

### 2. First start

1. Start DSH and open it at `http://127.0.0.1:<port>` or `http://localhost:<port>` (non-loopback hostnames are restricted for local security).
2. Click the **Fishball** icon in the sidebar (or **Plugins → Fishball → Open Fishball**).
3. Follow Fishball's first-run guide (you can skip it):
   - **Agents:** connect an external agent that Fishball itself runs on, or press **Or by API** to add a provider instead. It installs the third-party plugin DSH-NTR for Fishball.
   - **Model:** your API-key model providers are synced once and you pick the default model and reasoning effort for Fishball's DSH, and if you like another for the task sessions; Fishball always follows that DSH's current default model. OAuth/login providers and non-HTTPS endpoints (such as a local model server) are not copied automatically. Add them inside Fishball. The guide sends the chosen model one short test message and says whether an answer came back.
   - **DSH:** this DSH is connected by itself. To let external agents such as Codex or Claude Code do work in it, install DSH-NTR there later, in Fishball's settings. More DSHs can be added later in Fishball's settings, under **Connections**.
   - **First message:** tell Fishball what to do.
4. Manage everything later from **Plugins → Fishball**:
   - **Fishball** tab: runtime status, **Open Fishball**, **Restart** (also with third-party plugins disabled), **Reconnect**, the port and auto-launch.
   - **MCP connector** tab: MCP tokens (`dsht_...`), phone pairing, approval page port (default `47615`), this DSH's name and safety limits. The same page is under **Settings → MCP connector**.

<details>
<summary><b>Uninstall</b></summary>

1. Quit DSH (this stops the embedded Fishball).
2. **Only to delete everything in Fishball**: all its chats, Projects, tasks, settings and plugins. This cannot be undone. Skip this step to keep them for a later install. It removes `<DSH_HOME>/fishball/runtime` (add `--home <path>` if you don't use `~/.dsh`):

   ```bash
   node ~/.dsh/profiles/web/node_modules/dsh-instance/uninstall.js
   ```

3. Remove the bundle:

   ```bash
   dsh plugin --profile web remove dsh-fishball-bundle
   ```

</details>

### Developer channel

The newest code from the branch `staging`, before it is released. **It is an untested preview: it may break, and the release may not be able to read what it has saved.** It comes from GitHub, not npm, and needs the DSH 0.4.0 line.

Quit DSH and give the preview a home of its own, so that your chats, Projects and tasks stay as they are. You choose a model there again.

```bash
# Install. The first line holds for this terminal window only
export DSH_HOME=~/.dsh-staging
dsh plugin --profile web add "https://github.com/Areel-Fishball/dsh-fishball/releases/download/staging-build/dsh-fishball-staging.tgz?$(date +%s)"
dsh web

# Update, with DSH quit. The time at the end of the address makes pnpm download it again
export DSH_HOME=~/.dsh-staging
dsh plugin --profile web remove dsh-fishball-bundle
dsh plugin --profile web add "https://github.com/Areel-Fishball/dsh-fishball/releases/download/staging-build/dsh-fishball-staging.tgz?$(date +%s)"
```

**Back to the release:** quit DSH and start it in a new terminal window, where your own home is in use as before. If you installed the preview in your own home, remove it first, as above, then run `dsh plugin --profile web add dsh-fishball-bundle`, and put your backup of that home back if Fishball does not open your data.

DSH offers no updates for the preview. Its version on the **Plugins** page, such as `<version>-staging.20270102093000.1a2b3c4-5d6e7f8`, names the time and the commits of Fishball and the connector; please add it to a report.

---

## Standalone edition

Run Fishball in its own DSH and point it at one or more DSH instances you want it to manage.

**1. On each managed DSH:** quit it, then install the connector:

```bash
# Managed by Fishball 1.3.0 (DSH 0.2.2 line)
dsh plugin --profile web add dsh-agent-connector@1.3.0

# Managed by Fishball 1.4.0 (DSH 0.3.0 line)
dsh plugin --profile web add dsh-agent-connector@1.4.0

# Managed by Fishball 1.6.0 (DSH 0.3.0 or 0.4.0 line)
dsh plugin --profile web add dsh-agent-connector@1.6.0
```

The connector is a plugin of its own, with [its own repository](https://github.com/Areel-Fishball/dsh-agent-connector). It only lets other agents drive this DSH. Since 1.5.0 it no longer brings `dsh-connector-adapter`, with which one DSH signed in to another DSH's connector, and since 1.4.0 no `dsh-connector-watchdog`. If you added one of them on its own, it keeps loading until you remove it (`dsh plugin --profile web remove <name>`). Neither is maintained any more.

Start it, open **Settings → MCP connector**, and click **New token** under **Access tokens**. Enter a name and click **Create**. Copy the `dsht_...` token now, because it is shown only once.

**2. On the Fishball DSH:** quit it, then install Fishball:

```bash
# DSH 0.2.2 line, from 0.2.2-rc.3
dsh plugin --profile fishball add fishball-core@1.3.0

# DSH 0.3.0 line, from 0.3.0-rc.2
dsh plugin --profile fishball add fishball-core@1.4.0

# DSH 0.4.0 line, from 0.4.0-rc.1
dsh plugin --profile fishball add fishball-core@1.6.0
```

`fishball-core` brings and loads `fishball-heartbeat` and `fishball-taskboard`.

> **Consultant removed.** Since 1.4.0, `fishball-consultant` is no longer part of Fishball. If you installed `fishball-consultant` on its own, remove it (`dsh plugin --profile <profile> remove fishball-consultant`); a stale saved setting of it is ignored.

> **Upgrading?** If you installed `dsh-connector-amenities` or `fishball-amenities`, remove them **before** upgrading (`dsh plugin --profile <profile> remove dsh-connector-amenities` / `fishball-amenities`). `fishball-core` inserts the same plugin rows as `fishball-amenities`, so DSH would not start with both; saved settings carry over. The plugins in `dsh-connector-amenities` have no successor.

**3. Link them:** open **Plugins → fishball-core** on the Fishball DSH:

1. Set **Target** to the managed DSH's MCP endpoint, for example `http://127.0.0.1:<port>/api/agent/mcp` or `https://<host>/api/agent/mcp`.
2. Authenticate in one of two ways:
   - **Token:** paste `dsht_...` into **Token for connecting a DSH** and click **Save**.
   - **Browser Connect (OAuth PKCE + CIMD):** enter a hosted [Client ID Metadata Document](#method-b-browser--public-clients-pkce-s256--cimd) URL in **Client metadata URL**, click **Connect**, and enter `dsht_...` on the approval page (default `http://127.0.0.1:47615/authorize`).

> **Loopback vs. remote:** plain HTTP is accepted only on `127.0.0.1`, `localhost` and `[::1]`. Anything else needs **HTTPS**, for example behind a reverse proxy or tunnel with `--trusted-host`.

---

## How it works

```
Main DSH (your workspace & sessions)
  │
  ├── dsh-agent-connector        MCP (/api/agent/mcp) + OAuth 2.1 (/api/agent/oauth), Hand over / Take back
  └── dsh-instance               Launches & bridges the isolated child DSH; sidebar Fishball entry and window
        │
        └── Child DSH (~/.dsh/fishball/runtime)
              └── fishball-core        Assistant runtime, persona, schedules, presets
                    ├── fishball-heartbeat    Keeps the prompt cache warm while idle
                    └── fishball-taskboard    Task board tab
```

Requests flow **session → its managing agent → you**. Fishball never imports the connector's code. It talks to your DSH only through the public MCP surface, which is the same one any other agent uses.

| Package | Role |
| --- | --- |
| `dsh-instance` | Runs Fishball in its own private DSH profile attached to the main DSH, syncs API-key model providers, sets up the hosted token, and draws Fishball's sidebar entry and window. |
| `dsh-agent-connector` | Exposes this DSH's sessions over MCP with OAuth, and adds the **Hand over / Take back** controls. [Its own repository](https://github.com/Areel-Fishball/dsh-agent-connector), released separately; the bundle needs 1.6.0 or later. |
| `fishball-core` | The Fishball manager session: preset, persona, schedules, presets, linking and the ask cards. |
| `fishball-heartbeat`, `fishball-taskboard` | Fishball's amenities, each its own package, installed with `fishball-core`. |

---

## For integrators: MCP + OAuth 2.1

Any MCP-compatible agent can manage sessions on a DSH running `dsh-agent-connector`. Create a dedicated `dsht_...` token in **Plugins → Fishball → MCP connector** (embedded) or **Settings → MCP connector** (standalone).

| Purpose | Path |
| --- | --- |
| MCP Streamable HTTP (`2026-07-28`) | `/api/agent/mcp` |
| OAuth 2.1 issuer / token endpoint | `/api/agent/oauth` (`/api/agent/oauth/token`) |
| Protected Resource Metadata (RFC 9728) | `/.well-known/oauth-protected-resource/api/agent/mcp` |
| Authorization Server Metadata (RFC 8414) | `/.well-known/oauth-authorization-server/api/agent/oauth` |
| Browser approval page (PKCE) | `http://127.0.0.1:47615/authorize` *(port configurable)* |

### Method A: headless agents (`client_credentials`)

1. `POST <origin>/api/agent/oauth/token` with `grant_type=client_credentials`, `client_id=<agent-id>` (`1–64` chars of `[A-Za-z0-9_-]`), `client_secret=<dsht_token>` (Basic or form body) and `resource=<origin>/api/agent/mcp`. You get a 1-hour access token.
2. Connect to `/api/agent/mcp` with `Authorization: Bearer <access_token>`. Do **not** send a browser `Origin` header, because those requests are rejected.
3. The first token has `agent:pair` scope. Call the MCP tool `pair` once (optional `name`) to bind `<agent-id>` to the token. Later tokens for that agent get full `agent` scope.

### Method B: browser / public clients (PKCE `S256` + CIMD)

1. Host a Client ID Metadata Document over public `https://` (no redirects, max 5 KiB, no private or loopback host):

   ```json
   {
     "client_id": "https://example.com/dsh/client.json",
     "client_name": "My Agent",
     "redirect_uris": ["http://127.0.0.1/callback"],
     "token_endpoint_auth_method": "none"
   }
   ```

   `client_id` must match the document URL. `http://127.0.0.1/callback` allows any loopback port.
2. Run OAuth 2.1 Authorization Code + PKCE (`S256`) with your CIMD URL as `client_id`, and approve with your `dsht_...` token. Refresh tokens rotate on use.

### Sessions and events

- **Scoped access:** an agent sees only sessions it started (`session_start`) or that you handed over.
- **Mailbox:** subscribe to `dsh-agent://events` for change hints, read with `inbox_poll`, acknowledge with `inbox_ack`.
- **Control:** `session_message`, `session_read`, `session_stop`, `session_redirect`, `session_release`, `approval_answer`, `question_answer`, `prompt_answer`. Subscribe to `dsh-agent://identity` for live DSH name updates.
- **Remote exposure:** route both DSH's web port and the approval port (`47615`) over `https://` behind your reverse proxy or tunnel, and pass `--trusted-host` to DSH.

---

## Privacy and safety

- **Local first:** Fishball runs in a child DSH on your own machine. What it reads goes to the model provider you choose, unless that model runs on your machine. Watches and remote targets can also send data out.
- **No direct file edits:** Fishball reads and passes on information. What it writes of its own are its presets. Files are changed by the sessions it starts, each task in a Git worktree of its own.
- **Scoped access:** agents only reach sessions they started or that you handed over, and you can take a session back at any time.
- **Secure transport:** plain HTTP is allowed only on loopback addresses. Tokens are shown once.

---

## Status

The current release is Fishball 1.6.0. Expect changes between releases. Please report problems on [GitHub](https://github.com/Areel-Fishball/dsh-fishball).

## Repository

This repository holds the bundle at its root and the components below. The npm packages keep their own names and are published separately.

| Directory | What lives there |
| --- | --- |
| [`dsh-fishball/`](dsh-fishball) | Fishball core, UI and shared library |
| [`dsh-fishball-instance/`](dsh-fishball-instance) | Hosted Fishball child runtime |
| [`amenities/`](amenities) | Amenities for the parent and child profiles |

The connector, `dsh-agent-connector`, is in [its own repository](https://github.com/Areel-Fishball/dsh-agent-connector) and comes from npm.

See the [workspace and release guide](docs/layout.md) and [Testing](TESTING.md) for development.

## The Fishball family

Everything is at [github.com/Areel-Fishball](https://github.com/Areel-Fishball).

| Repository | What it is | Who needs it |
| --- | --- | --- |
| [fishball-desktop](https://github.com/Areel-Fishball/fishball-desktop) | Fishball as an app for Windows, Linux and Mac | You want Fishball and have no DSH |
| [dsh-fishball](https://github.com/Areel-Fishball/dsh-fishball) | Fishball as a plugin for DeepSeek Harness (DSH) | You already work in DSH |
| [dsh-agent-connector](https://github.com/Areel-Fishball/dsh-agent-connector) | A DSH plugin that lets other agents and your phone manage its sessions over MCP | You want to drive a DSH from outside, with or without Fishball |

## License

[MIT](LICENSE)
