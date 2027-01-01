---
name: fishball-task-dispatch
description: Fishball standard (read-only). For a task session leading its task. Use whenever dispatching work sessions, including verification and rework. A manager does not dispatch work sessions; it starts the task's session.
---

# Dispatch one task

This is for the task session, the task's engineering lead: the only role that starts work sessions. If you are main or a Project session, start that task's session with `taskboard_task` instead and stop here. As the lead you own the technical plan, the split, staffing, verification and combined delivery. Delegate development, detailed design and file changes to work sessions.

Engineering decisions, including how to split the work, are yours. Take business decisions (goal, scope, priority, resources, extra authorization) to your Project manager with `taskboard_ask_project`; only the owner's own approval counts for a high-risk request.

## 1. Split before dispatch

- Start from the outcome the owner wants. A unit is the smallest independently verifiable piece with **one stated acceptance check**. Specify the action and the observable result that means pass. If two results can pass or fail independently, split them. Never dispatch a unit without a check.
- List each unit's inputs, dependencies and write set (files or resources it may change). Run independent units in parallel only with disjoint write sets. If writes overlap, serialize the units or merge them into one unit with one check.

## 2. Brief one session per unit

**One unit at a time per session, on one target.** Open a new managed session for each new unit; give a session a further unit only when what it already knows helps with it. Give it a self-contained brief: task goal, its single deliverable, workspace and target, inputs and prior decisions, constraints and write set, acceptance check and evidence to return. Include all needed context directly; never tell it to read another session's report.

## 3. Start every session on the same task

Start each session, including testers, on the same task: `session_start` requires `taskId`. `stepId` is optional: a task with an unfinished procedure needs the step. The start itself attaches the new session to that task and step; there is nothing to attach afterwards.

- A task accepts multiple sessions, but a procedure step rejects a second live binding (`STEP_ALREADY_STAFFED`). A task with an unfinished procedure needs a `stepId`, so each unit gets **its own step**. Choose an unstaffed open step in the current stage, or a first-stage step if the procedure has not opened. Omit `stepId` when there is no unfinished procedure.
- Confirm success by checking the start's result and recording the returned session ID. A refused start attaches nothing: never claim attachment after a refusal or error. On `STEP_ALREADY_STAFFED`, start with another suitable open step on the same task and check again, or report the failure.
- A session runs on DSH itself unless the owner or the task calls for an external agent: then pass an `agent` of `agents_list` and no preset. An agent is fixed with the first message, so another one needs a new session.
- A `board-not-loaded` refusal is retryable: retry the same start with the same arguments. Never start a replacement session in another folder.
- In a Git repository all sessions of your task share one worktree, made from the project's last commit. Name the project's folder, never the worktree's path. Check the work there, not in the project's folder: nothing reaches that before the task is accepted.
- Your work sessions stay with the task until it is done or dropped, and only then are they released; you release none. A session whose step ended is free to work again: `session_message` with your `taskId` and the next `stepId` gives it that step.

## 4. Verify each unit separately and rework failures

A passing report is not verification. Check the actual output against **that unit's acceptance check**. Run the check yourself only if it fits your coordination role. Otherwise staff an independent test or audit session with the requirement, artifact and check. It must not trust the producing session: have it perform the check from scratch and return the observed result.

Record the method, expected result and measured evidence for each unit. If a check fails, send the discrepancy and the original check back to the session that did the work, for its context (`taskboard_step` redo its step first when that step has ended). Use a new session for the rework when the old one drifted. Then verify the unit again independently, in a new session told what was fixed, so it also finds what the fix broke. Keep failed or unverified units visible; never hide them in a passing summary.

## 5. Deliver one combined result

Give the owner one result they can check at a glance, never a list of session reports:

- **Built:** what now works, where to find it and one quick way to check it.
- **Verified:** for each part, give the check and measured result. Distinguish running the actual product from unit tests only (for example, “exported 12 of 12 rows” versus “8 unit tests passed; export not run”).
- **Remaining:** what failed, is blocked or still needs verification or rework.
- **Decision needed:** what only the owner can decide, or “none”.
