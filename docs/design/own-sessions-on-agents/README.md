# Fishball's own sessions on a coding agent (1.6.0, beta)

Read this before you change `dsh-fishball/packages/core/src/own-agents/` or move to another DSH-NTR.

The owner can choose Claude Code, Codex or another agent from DSH-NTR as the model of Everything and the Projects, or of the task sessions. To DSH such an agent is one more model (provider `fishball-agents`), so a session keeps its preset, tools, gates, cards and wakes. Without DSH-NTR, or without an agent in its list, no agent can be chosen.

## Getting DSH-NTR

The model card in Settings > General has the line "External Agents" for Fishball's own DSH, with the button "Install DSH-NTR": the same line, words and rules as for a connected DSH (DESIGN §50), answered by core (`plugin.js`) instead of a connector, since Fishball's own DSH has none. Both model lists are read again when DSH says that they may have changed.

The table DSH version -> tested DSH-NTR stands twice: `PLUGIN.tested` in the connector's `src/external-agents/constants.js` and in core's `src/own-agents/constants.js`. Change both in one release; `tests/connector-contract-drift.test.mjs` fails while they differ.

## A turn

1. DSH asks the provider as it asks any model. `sessions.js` makes one message of it: Fishball's instructions if the agent lacks them, the conversation so far if the agent was not there, then the new messages. Words that are not the owner's stand in `<message from="…">`.
2. The message goes through DSH-NTR's provider `acp` to a copy of the agent's definition that belongs to this session alone.
3. The agent finds the session's tools on an MCP server of this computer (`tools-server.js`). Its token is the session's, so it sees what DSH offers that session and nothing else.
4. A call ends DSH's step as a tool call. DSH runs it with all its gates; the next step hands the result to the waiting call and reads the same prompt on (`conversation.js`).
5. A call open for more than 45 seconds is answered "still running" and waited for with `fishball_wait`. A result nobody waits for becomes a further prompt.

## Instructions

The text is the one of Fishball and the presets (`src/session-text/`, DESIGN §51.7), not DSH's request text; only a watch's check and the plugin search, which have no presets, get the latter (`text.js`).

Whole when the agent's session is new, when another model answered in between, when DSH-NTR lost the agent's session, and after a compaction the agent reports. Only what changed when they change. The agent can read them itself with `fishball_instructions`.

## Limits that code keeps, and those that words keep

- Code: Fishball's tools, roles, high-risk approvals. What an agent asks leave for is refused unless it is a Fishball tool by its whole name.
- Claude Code: `.claude/settings.json` in the session's folder denies its shell and its file writing. Its documentation says a deny wins over every allow; not tried with the real program.
- Words only: an agent's own tools that the owner already allowed elsewhere, for all other agents.

## The owner's account

A Fishball that an instance runs has a private home, and DSH-NTR starts agents in its DSH's environment. So an agent would not find the owner's sign-in. `owner.js` writes the account's own home, name, shell and the folders under the home (XDG, on Windows AppData) into each definition's `env` in DSH-NTR's list of that DSH, also for an agent added later (within a second). DSH-NTR uses that `env` for all it starts of the agent: a session, the model list, the look at the sign-in and the signing in, a compaction's summary. Nothing else is handed on, and what the owner set in a definition stands. The home of Fishball's DSH and DSH-NTR's own folder stay private. Without an instance the home is the owner's already and nothing is written. Whether an instance runs this DSH is read at each look and not once: after a restart its settings appear seconds later, and their event starts another look.

An agent then reads the owner's own settings as anywhere else. Fishball writes nothing there. For its sessions this means:
- Their lasting instructions (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) speak in them too, and their hooks run.
- Their own MCP servers are there. A call that needs leave is refused; one the owner has always allowed runs, without a card and unseen by DSH.
- Claude Code: the file in the session's folder outranks their mode (`default` instead of auto or bypass) and their allow rules for its shell and file writing.
- Codex: their approval and sandbox settings hold. Full access there is full access here.

## Not offered

Antigravity: its terms bar use as a model behind another program's loop. It stays good for working sessions.

An agent that cannot have Fishball's tools is not offered either, and no name decides that: it is what the agent reports (`mcpCapabilities.http` of ACP). DSH-NTR's list tells that only while a program of the agent runs, and nothing of it outlives a restart, so `ntr.js` keeps the last report for as long as DSH runs.
- **Nothing reported yet:** the agent is offered. Its first session waits until DSH-NTR has started it once; if it cannot have the tools, the turn ends with that reason before anything is sent, and from then on it is not offered.
- **Reported later,** by a newer version: it is offered as soon as a list is read while it runs, and after each start of DSH in any case.
- DSH-NTR takes the MCP servers out of the definition of a program it knows to take none. That counts as such a report.

## DSH-NTR 0.9.2: what is relied on

Only `ntrLlm` is promised to others. To be tried with each version:
- provider `acp`: model `<agent>@<model>`, a conversation id of ours, one message with `source.kind: user`, going on with a prompt when the last message is a tool's, cards as `tool-call` blocks, failures `session_init_failed`, the line `[dsh-ntr] context compaction …`
- `/acp/`: `agents/list`, `agent/catalog`, `agent/probe-models`, `agent/save`, `agent/delete`, `sessions/list`, `session/chat-model-set`, `session/chat-effort-set`, `pending/list`, `permission/respond`, `elicitation/respond`
- `agents.json` in `DSH_NTR_STATE_DIR` or `~/.dsh/dsh-ntr`: the fields of a definition, its environment included
