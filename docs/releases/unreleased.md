# Fishball 1.6.0

Not released yet. It follows [1.5.0](<1.5.0.md>) and runs on the same DSH: **0.4.0-rc.1 up to the end of the 0.4.0 line**.

In short: a Project's session accepts the results of its tasks for you, every task works on a Git branch of its own, and a lasting wish you say once holds for
every session it concerns.

## Before you update

1. **Update the connector on your other computers first.** Fishball now starts work only through `dsh-agent-connector` 1.6.0 or later. The DSH that Fishball is installed in
   gets it with the update. On every other DSH that you connected, update the connector there; until then no work session starts on it, and the task says why.
2. **The built-in Codex, Claude Code and Antigravity stop with the update** (see [External agents](#external-agents-run-through-dsh-ntr)). An unfinished task that used one goes on by
   itself: its own session is told that the working session no longer exists, and decides how to do the rest.
3. **Copy your DSH home** (`~/.dsh`, or your `$DSH_HOME`) with DSH quit, if you may want to go back. 1.5.0 can't read everything that 1.6.0 writes.

## What works differently now

- **A task counts as done without a click from you.** When a task hands in its result, its Project's session checks it and finishes the task, or sends it back. It asks you when a
  decision is yours, and a result it brought to you once stays yours to decide. To accept every result yourself, as before, open Fishball's settings, **Add-ons**, and switch off
  **Let Project sessions mark tasks as finished**. High-risk approvals still come to you.
- **A procedure runs by itself.** Fishball opens a working session for each step, and starts the next step as soon as that session reports that its step is done. Before, the task's
  session did this by hand. A working session that stops before its step is done wakes the task's session, which sends it back to work unless it has a real reason to stop. A step is
  left out, or taken out of a running procedure, only when you say so on a card.
- **Finished code stays on the task's own branch until it is merged.** In a Git repository each task gets a folder and a branch of its own (`fishball/…`), and your open files stay as
  they are. Nothing is merged by itself. Tell the Project's session to merge it, or give the task a merge step after its acceptance. The task's card says **Not Merged** until then. Nothing is
  pushed. What you have not committed does not come along; the task tells you when it needs it.
- **Your old private Skills are no longer read.** Presets take their place. The files stay where they are (`skills` in the home of Fishball's own DSH), and nothing is moved: tell
  Fishball what should go on to hold, and it keeps that as a preset.
- **Fishball no longer runs Codex, Claude Code and Antigravity itself.** The plugin DSH-NTR does, with the rules you gave each agent.
- **A request shows its whole command.** Words that look like a password or a key are no longer covered, and a request can no longer become impossible to approve because of one.
- **Closed tasks leave the board.** Search for them in the sidebar.
- **A Project can be archived only when no task is open in it or below it**, and a sub-Project can be restored only once the Projects above it are.

## New

### Projects that look after themselves

- **A Project's session accepts results**, judges whether a task may wait, and is told when a task has stopped. Only what needs you reaches you.
- **What one task learns, the others know.** When a change or a discovery affects other work, the Project's session tells the tasks it concerns, and only those. Working sessions and
  tasks report the traps they ran into, and the Project's session keeps them for later tasks. You find them among the Project's **Presets**.
- **Sub-Projects.** When a Project grows, its session gives a theme a sub-Project of its own, takes the tasks along and tells you in one sentence. Ask for one, or say that you don't want it.
- **Steps after the acceptance.** A procedure can go on once the result is accepted, for example with a ready-made merge step.

### Presets

- **Say it once.** "From now on, …" in a Project's conversation holds for that Project and everything below it, in Everything for all Projects. Open sessions of Fishball follow a change at once.
- **Presets for a kind of work.** Fishball writes down what one kind of work needs, for example texts or tests, and chooses it when it starts such a session.
- **See and delete them** on a Project's page, under **Presets**, and in the settings, under **Global Presets**. You change them in the conversation.

### External agents run through DSH-NTR

Fishball no longer starts Codex, Claude Code and Antigravity itself. The third-party plugin [DSH-NTR](https://github.com/GDWhisper/dsh-ntr) runs them, and many
others, as sessions of the DSH that does your work.

- **Install it with one press:** in Fishball's settings, **Connections**, each connected DSH has the line **External Agents** with the button **Install DSH-NTR**.
  It puts in the one version that was tested with that DSH.
- **Then add your agents** in that DSH, in **Settings > NTR**, and sign in with each agent's own program.
- **Each agent follows the rules you gave it.** Up to 1.5.0 Fishball switched those off, so that an agent asked before every command. Now a command that you have
  allowed in the agent itself runs without asking. What an agent does ask still goes through Fishball's approvals.
- **Edits in the session's own folder don't ask you.** Like reading and tests there, they count as low risk. An edit of a file outside it, of a credential file or of Git's own files still does.
- **An agent can also run Fishball's own sessions (beta).** In Fishball's settings, **General**, the model card has its own **Install DSH-NTR**, for the DSH that Fishball runs in. Add your agents there too, in
  **Settings > NTR**. The first-run guide begins with this: it says what DSH-NTR is for, installs it, connects an agent at a press and needs no API then. Claude Code, Codex, Antigravity, GLM Agent, Grok Build and OpenCode stand there; **Other** has every other agent that DSH-NTR supports. **Or by API** beside it adds a provider instead. Once you have chosen a model there, the guide sends it one short test message and says whether an answer came back, or what to put right; with a paid API that costs a few tokens. The model lists then offer them under **External Agents (beta)**, for Everything and the Projects, or for the task sessions. They work with Fishball's tools and its approvals, and use the
  sign-in and settings that the agent's own program has on this computer. It is off until you choose one. Every agent in DSH-NTR
  can be chosen that can use Fishball's tools. An agent's own terms and account rules apply, whichever agent it is.
- **The first-run guide is one picture now.** Fishball's fish swims through its four pages: agents join its school, the model that you choose is eaten once it has answered a test message, and the local DSH is built
  piece by piece while it is installed. Each model's reasoning effort is chosen there too, and an existing DSH can be connected from the same page.
- **Next steps with an agent too.** When the board or a Project is empty, its page suggests what to do next, also when an agent runs Everything.
- **The desktop app's local DSH takes over what you set up in Fishball.** When it is installed it gets your plugins, DSH-NTR with its agents, settings, API keys, MCP servers and Skills once; from then on
  each has its own. Account logins are not copied. A local DSH that you have already gets what it lacks once, and keeps what you set there. Choose its default model, or one of its external agents, in the guide or in **Settings > Local DSH**.
- **Updates leave DSH-NTR, its settings and your agents alone.** Only in the desktop app's own local DSH does an installed DSH-NTR move by itself, when a new app brings
  a new DSH, to the version that was tested with it. Everywhere else you press **Update DSH-NTR**.
- The record files and settings of the old built-in agents stay on your disk and are no longer read.

### Pages

- **A panel for your work, top right.** Everything and a Project list the open tasks of their own level and of every sub-Project there, a task its working sessions. A press opens one.
- **The task board shows the sub-Projects' tasks too.** A Project's page lists them after its own, each with its Project's name. Everything's page lists every open task.
- **A question that needs research becomes a task of its own**, which a task session works on, instead of being answered by Everything or a Project itself.
- **Working sessions open in DSH's own conversation page**, where you can also write to them and stop them.
- **Icons of your own.** Press the plus after the icons and Fishball draws one, for itself or for a Project. New Projects get an icon and a color when you make them.
- **Right-click a Project** in the sidebar to edit, archive or restore it.
- **Search** in the sidebar also finds closed tasks.
- **Model lists are current:** a model you add to a provider shows up at once, and the effort is chosen from a menu.
- **Every list to choose from looks like the rest of its page**, and you can go through it with the arrow keys or by typing a name.

### For trying the next version

- **A developer channel.** The branch `staging` is packed into one file on GitHub, which you can install without npm. See the
  [README](../../README.md#developer-channel).
