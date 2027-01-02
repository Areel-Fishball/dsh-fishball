# fishball-core tests: persona bold-text rule (R-B4)

The persona (`src/persona.js`, its `PERSONA_ROLE` data export) tells Fishball to put Chinese punctuation
outside `**` markers, because DSH's chat renderer shows `**还在进行中：**dsh` with its asterisks and renders
`**还在进行中**：dsh` bold. Entry file: [persona.test.mjs](<../persona.test.mjs>), on the current DSH.

- [dsh-markdown.mjs](<dsh-markdown.mjs>) cuts DSH's own chat markdown parser verbatim out of the current
  DSH's shipped web frontend bundle (`dsh-web-frontend/dist/assets/index-*.js` and its vendor chunk) into
  a temp folder (fishball-test-helpers/temp-dirs, removed once imported) and imports it: no other markdown library. The chat's parser is the bundle's parser
  function with the most extensions (0.2.2-rc.5 has a plain one and the chat's, with math).
- "Bold" = the parse holds a `strong` node; "asterisks shown" = a literal `**` left in plain text.
- PBR-01 (the bug's form), PBR-02 (the rule's form), PBR-03 (DT: form × what follows the mark), PBR-04
  (every Chinese mark), PBR-05 (in context), PBR-06 (the persona's own example line behaves as it says).
  One check (`assertForms`) serves PBR-03 and PBR-04; their common row (the example's `：` followed by
  "dsh") is PBR-01's and PBR-02's text, so it is one row named `PBR-01 PBR-02 PBR-03 PBR-04 latin`.

## Required task start (PTS-*)

[task-start-cases.mjs](<task-start-cases.mjs>) reads the Task persona (`TASK_PERSONA_ROLE`) and the
fishball-task-dispatch skill's text: both state that `session_start` requires `taskId`, that the board opens the
sessions of a procedure's steps and a start of the task's own is refused meanwhile (DESIGN §53), that the start attaches the session (nothing to attach
afterwards), and that `board-not-loaded` is retryable with no replacement session in another folder
(PTS-01); neither has a rule by which a task staffs a step (PTS-07); no document and no role's persona names `taskboard_attach` or `taskboard_detach`, which nobody is offered (PTS-02); the other rules stay
(PTS-03); the persona row still carries the persona text (PTS-04); main's and the Project persona hold no
part of the rule and the skill sends a manager to the task's session (PTS-05); the skill's sections 2 to 4 say that work
sessions stay until the task closes (PTS-06; owner, 2026-12-30). These cases were written by the implementing
agent, as no test subagent was available.

## Results, waits and questions (ACC-*)

[acceptance-cases.mjs](<acceptance-cases.mjs>) reads the three role texts for DESIGN §46: the Project manager checks a result
and it or the owner accepts it (never the owner alone), a Project session tells the owner what came out of a task it
finished, a wait is a request the manager judges, a question climbs level by level and no turn ends standing still; and the
rules §46 replaced are gone.

## Steps and stops (STEP-PERS-*)

[step-cases.mjs](<step-cases.mjs>) reads the Task and the Project persona for DESIGN §53: the board runs a procedure's steps, what of them is
left to the task session, and that whoever is woken by a stop below judges its reason first.

## What others have to know (PASS-PERS-*)

[pass-on-cases.mjs](<pass-on-cases.mjs>) reads the Task persona, the two texts on presets (`WRITER_TEXT`, `READER_TEXT`) and the note below a work
session's first message for DESIGN §54: a change or a finding goes only to whom it affects, what was found out goes up, and a Project's findings are
one preset of their own. That the list brings that record to a session is PRE-FIND-* in [presets-reach.test.mjs](<../presets-reach.test.mjs>).

## Research is a task (RESEARCH-PERS-*)

[research-cases.mjs](<research-cases.mjs>) reads the three role texts for the owner's rule of 2027-01-02: Everything and a Project session make a
question that needs research a task of its own, in the same one line; the task session is not told to.

The old suite ran on the two bundles of 0.2.1-rc.3 / 0.2.1-rc.2; it now runs on the current DSH only (the
release matrix covers the other versions).
