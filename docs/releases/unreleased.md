# Unreleased

## External agents run through DSH-NTR

Fishball no longer starts Codex, Claude Code and Antigravity itself. The third-party plugin [DSH-NTR](https://github.com/GDWhisper/dsh-ntr) runs them, and many
others, as sessions of the DSH that does your work.

- **Install it with one press:** in Fishball's settings, **Connections**, each connected DSH has the line **External Agents** with the button **Install DSH-NTR**.
  The first-run guide has it too. It puts in the one version that was tested with that DSH. That DSH needs `dsh-agent-connector` 1.6.0.
- **Then add your agents** in that DSH, in **Settings > NTR**, and sign in with each agent's own program.
- **Each agent follows the rules you gave it.** Up to 1.5.0 Fishball switched those off, so that an agent asked before every command. Now a command that you have
  allowed in the agent itself runs without asking. What an agent does ask still goes through Fishball's approvals.
- **After the update**, sessions of the old built-in agents that still run are stopped, and their tasks can hand the work out again. Their record files and the old settings
  stay on your disk and are no longer read.
- **Updates leave DSH-NTR, its settings and your agents alone.** Only in the desktop app's own local DSH does an installed DSH-NTR move by itself, when a new app brings
  a new DSH, to the version that was tested with it. Everywhere else you press **Update DSH-NTR**.
