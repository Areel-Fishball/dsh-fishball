# Fishball's own sessions on a coding agent (1.6.0, beta)

Read this before you change `dsh-fishball/packages/core/src/own-agents/` or move to another DSH-NTR.

The owner can choose any agent from DSH-NTR, such as Claude Code, Codex or Antigravity, as the model of Everything and the Projects, or of the task sessions. To DSH such an agent is one more model (provider `fishball-agents`), so a session keeps its preset, tools, gates, cards and wakes. Without DSH-NTR, or without an agent in its list, no agent can be chosen.

**No agent's name stands in this code.** What an agent reports decides, so one that a later DSH-NTR brings works without a change here.

## Getting DSH-NTR

The model card in Settings > General has the line "External Agents" for Fishball's own DSH, with the button "Install DSH-NTR": the same line, words and rules as for a connected DSH (DESIGN §50), answered by core (`plugin.js`) instead of a connector, since Fishball's own DSH has none. The first-run guide has the same press and then connects single agents (`connect.js`, [the guide](../first-run-guide.md)). Both model lists are read again when DSH says that they may have changed.

The table DSH version -> tested DSH-NTR stands twice: `PLUGIN.tested` in the connector's `src/external-agents/constants.js` and in core's `src/own-agents/constants.js`. Change both in one release; `tests/connector-contract-drift.test.mjs` fails while they differ.

## A turn

The agent works in its own loop: one turn is one prompt of its own session, and the agent decides what comes next. DSH's steps only cut that prompt where the agent calls a tool of Fishball's, as DSH-NTR itself cuts one at the agent's cards. So each call stands in DSH's log as its own, which bubbles, cards and the owner's words in a task's brief are read from.

1. DSH asks the provider as it asks any model. `sessions.js` makes one message of it: Fishball's instructions if the agent lacks them, the conversation so far if the agent was not there, then the new messages. Words that are not the owner's stand in `<message from="…">`.
2. The message goes through DSH-NTR's provider `acp` to a copy of the agent's definition that belongs to this session alone.
3. The agent finds the session's tools on an MCP server of this computer (`tools-server.js`). Its token is the session's, so it sees what DSH offers that session and nothing else.
4. A call ends DSH's step as a tool call. DSH runs it with all its gates; the next step hands the result to the waiting call and reads the same prompt on (`conversation.js`).
5. A call open for more than 45 seconds is answered "still running" and waited for with `fishball_wait`. A result nobody waits for becomes a further prompt.
6. What the owner says meanwhile comes with the next result, or as a further prompt when the agent calls nothing more.

## Changing the model in a conversation

DSH's log is the one record, whoever answers.
- **To an agent,** also back to one that was there before another model answered: a new session of the agent, with Fishball's instructions, the newest part of the conversation (`EARLIER`: 120,000 characters, 2,000 of each tool result) and the new message.
- **To a model of DSH:** it reads on in the log. The agent's words and its calls of Fishball's tools stand there. What the agent only did or read with its own tools does not.
- **Another model or reasoning effort of the same agent:** its session goes on.
- **A message that failed before the agent answered anything,** or whose first answer after a switch broke off: the next one gets a new copy, with the whole conversation. So it has what the owner has repaired since, a sign-in or the agent's setting. The old copy goes.

## When a copy goes

Every copy is a row in DSH-NTR's settings, because DSH-NTR takes MCP servers for an agent and not for a conversation. So only a session that an agent runs has one:
- **It comes** with the session's first message to an agent, not with the session.
- **It goes at once** when the session is archived or deleted, or when a model of DSH has answered in it. A restored session, or one that goes back to an agent, gets a new copy and the conversation from DSH's log.
- **At the start,** as soon as DSH's lists of sessions are there, the copies go that an earlier start left and whose session is archived or no longer stored. A session that begins while the lists are read keeps its copy. A session that went back to a model of DSH under an earlier version loses its copy at its next answer.

Only copies of this Fishball are touched: their ids begin with `fishball-own-` and a hash of its home.

If DSH-NTR takes MCP servers and a folder for one conversation, the copies go altogether: `ntr.js` `save` and `remove` become that one call, and this section, the cleaning in `index.js` and the waiting for a copy's report are not needed any more.

## A turn without an answer

A turn that ends without a word and without a call of a tool is an error with the code `fishball_agent_no_answer`, for every agent: the owner would otherwise see a message with nothing under it. DSH-NTR writes a line of its own, in English, in the place of such an answer. It is not shown, and never taken for the agent's words; where it says that the agent refused, its reason stands in the error. A turn that called a tool and then says nothing is a normal end. So is a silent turn where Fishball itself asked for silence (`silence.js`): one that brought only its reminder of undecided requests, and in Everything and the Project sessions also one that brought only routine wakes. This goes by where the turn's messages come from. A refusal stays an error there too. The next message goes to the same session of the agent.

## Model and reasoning effort

Both are told to DSH-NTR before the prompt (`session/chat-model-set`, `session/chat-effort-set`), and DSH-NTR sets them on the agent's session before it sends the prompt. The request through DSH's provider `acp` names the model alone. DSH refuses an effort that it doesn't know of that very model, and of a copy's model DSH-NTR knows none until the copy has run on it. The choice was already checked against the owner's own agent, where the lists take it from. An agent that DSH-NTR has not asked yet since it was added has told no efforts there either, so the first look at its model waits for its report (at most `NTR.reportMs`); one that could not tell is asked again the next time.

After each prompt the values of the agent's session are read. If the effort isn't among them, DSH's logger gets a warning (0.4.0-rc.2 keeps its lines in memory only) and the next message tells it again. An agent that tells its efforts only some time after its start answers the first message on its own effort.

A choice without an effort tells nothing, so a running session stays on the effort it had if the model has it.

## Instructions

The text is the one of Fishball and the presets (`src/session-text/`, DESIGN §51.7), not DSH's request text; only a watch's check and the plugin search, which have no presets, get the latter (`text.js`).

Whole when the agent's session is new, when another model answered in between, when DSH-NTR lost the agent's session, and after a compaction the agent reports. Only what changed when they change. The agent can read them itself with `fishball_instructions`.

## Limits that code keeps, and those that words keep

- Code: Fishball's tools, roles, high-risk approvals. What an agent asks leave for is refused unless it is a Fishball tool by its whole name, in whichever way the agent writes it (`mcp__fishball__board`, `fishball: board`, `mcp_fishball_board`). A request that carries only the call's id, as Codex sends it, is judged by the title under which the agent announced that call, as ACP means it.
- The tools list says nothing about how harmless a tool is (MCP's `annotations`), though Codex asks less for tools that call themselves harmless: a session's tools run commands, write files and install plugins, so that would not be true. DSH judges each call. Codex therefore lets its own review look at each call first or asks, and where its owner has set `approval_policy` to `never` without full access, it is said to refuse them itself.
- Words only, for every agent alike: its own tools that its owner has allowed in the agent itself. An agent that never asks, by its settings or the way DSH-NTR starts it, is not held back.

## The owner's account

A Fishball that an instance runs has a private home, and DSH-NTR starts agents in its DSH's environment. So an agent would not find the owner's sign-in. `owner.js` writes the account's own home, name, shell and the folders under the home (XDG, on Windows AppData) into each definition's `env` in DSH-NTR's list of that DSH, also for an agent added later (within a second). DSH-NTR uses that `env` for all it starts of the agent: a session, the model list, the look at the sign-in and the signing in, a compaction's summary. Nothing else is handed on, and what the owner set in a definition stands. The home of Fishball's DSH and DSH-NTR's own folder stay private. Without an instance the home is the owner's already and nothing is written. Whether an instance runs this DSH is read at each look and not once: after a restart its settings appear seconds later, and their event starts another look.

An agent then reads the owner's own settings as anywhere else. Fishball writes nothing there. For its sessions this means:
- Their lasting instructions (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) speak in them too, and their hooks run.
- Their own MCP servers are there. A call that needs leave is refused; one the owner has always allowed runs, without a card and unseen by DSH.
- Their approval, mode and sandbox settings hold. Full access there is full access here. Only the mode chosen in DSH-NTR for its own sessions is not taken over.

## Not offered

An agent that cannot have Fishball's tools. No name decides that: it is what the agent reports (`mcpCapabilities.http` of ACP). DSH-NTR's list tells that only while a program of the agent runs, and nothing of it outlives a restart, so `ntr.js` keeps the last report for as long as DSH runs.
- **Nothing reported yet:** the agent is offered. Its first session waits until DSH-NTR has started it once; if it cannot have the tools, the turn ends with that reason before anything is sent, and from then on it is not offered.
- **Reported later,** by a newer version: it is offered as soon as a list is read while it runs, and after each start of DSH in any case.
- DSH-NTR takes the MCP servers out of the definition of a program it knows to take none. That counts as such a report. It does so for Doubao, whatever Doubao reports.

An agent's own terms and account rules apply, and the risk is its owner's; no agent is left out for them. Nothing here says that any vendor allows this use. Antigravity's is unclear: its terms and its team's answers allow its unmodified program behind another interface, and not as a model behind another program's loop; of a setup in which another program runs the tools, as DSH does here, they did not approve (read 2027-01-02). An account may be suspended.

## DSH-NTR 0.9.2: what is relied on

Only `ntrLlm` is promised to others. Each `/acp/` call takes a connection of its own: DSH's listener closes a kept one after a few seconds, and when the process stood still meanwhile, a call just sent on it ended as "fetch failed". To be tried with each version:
- provider `acp`: model `<agent>@<model>`, a conversation id of ours, one message with `source.kind: user`, going on with a prompt when the last message is a tool's, cards as `tool-call` blocks, failures `session_init_failed`, the line `[dsh-ntr] context compaction …` and the lines that stand for an answer that did not come (`NTR.quiet`, `NTR.nothing`; `turn-stream.ts` and `ntr-llm-service.ts` there)
- `/acp/`: `agents/list`, `agents/detect` (the agents it could start, with their commands), a saved definition ending the agent's running program, the error text `Authentication required…` of a start without a sign-in, `agent/catalog`, `agent/probe-models`, `agent/save`, `agent/delete`, `sessions/list`, `session/chat-model-set`, `session/chat-effort-set`, `pending/list`, `transcript/get`, `permission/respond`, `elicitation/respond`
- `sessions/list`: `configOptions` with the values in force. An effort set before the first prompt is put on the session that the prompt opens, and on one that is resumed
- `agents.json` in `DSH_NTR_STATE_DIR` or `~/.dsh/dsh-ntr`: the fields of a definition, its environment included. DSH-NTR writes the file in place, in one step of this same process; `ntr.js` reads it in one step too, since a read in parts finds it half written when many sessions start together
