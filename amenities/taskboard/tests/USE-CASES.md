# fishball-taskboard: cases by business area

Sources: C §n (the contract), V3 (docs/design/taskboard-v3), TBP3 (docs/design/taskboard-procedure), HOME
(docs/design/taskboard-home) and the owner's decisions (status table and waiting 2026-11-30, persistent wakes PW
2026-12-05, directory and quote tip 2026-12-05, the UI wave 2026-12-06). Techniques: BVA, EP, DT, ST, UC. A table case runs every input of
its partition in one case, each input labelled in its failure. Each rule has one owning layer: the full status matrix
and wake texts are unit tables, the system rows keep the transport, the owner-visible effects and one row per refusal
code, and the view keeps one case per control and flow.

| area | file | ids | what |
|---|---|---|---|
| tools, attach, status | board, status-table, rules (unit) | TBS-*, TBT-*, RL-* | tool scope; attach and its verification refusals; host-derived in_progress (running, unknown, waiting locks); the full manual status table × session mixes × the owner's setting who may finish a task (DESIGN §46.2) |
| inert | inert | TBS-EP-07 | without core every route is 503 and no tool exists |
| close | close, close-recovery | TBC-*, R3-P1-1 | done / dropped stop, detach and release every session; per-binding outcomes; recovery after a crash mid-release |
| owner Drop / Reopen / Approve | owner-drop, owner-reopen, owner-approve, owner-waiting | TBO-*, TBA-*, TBOW-* | versioned refusals, commits, the Reopen instruction bound, Approve's review id, Drop of a task waiting on the owner |
| owner delivery | owner-action-delivery, send-back, review-findings, sidebar-notice | TB-OWNER-DELIVERY-*, TBO-ST, TBSB-*, TBR-ST, TB-SIDEBAR | Reopen held / delivered / re-sent; Send back decisions and refusals (the review card's roster refresh); idle-cycle findings; sidebar status notices |
| the owner on a work session's page (1.6.0, DESIGN §45.3) | owner-told | OWT-* | the port's `ownerTold`: a message or a stop × the task's status; the line, the held notice and the wake that brings it; who holds the session now; malformed arguments; a kept session × a running procedure |
| closed tasks (1.6.0, DESIGN §45.4) | closed-sessions; the page: taskboard-task-card, taskboard-entry-sidebar | CLS-*, TBTC-*, TES-11 … TES-13 | the board lists none: the route of their sessions (status × session × Project, each way of closing and reopening, submitted and sent back, three closed at once with one refused or one not archived, 499 / 500 / 501, who asks); one task's own card (`openTask`), Back, reopened, gone, unknown |
| waiting | waiting | TBW8-* | a session waiting on the owner forces blocked; wait ends |
| review cards | review-cards, review-refusals | RC-T1-*, RC-T2-*, RC-T3-*, RC-D2-*, RC-X1-DT-01 | the owner's decision of 2026-12-11: each pending review (final, or a running procedure's step review) is a question card from source `fishball-taskboard:review` (no rows; the old `fishball-taskboard` row source gone): ids, askedAt, header, question and option by kind — in this world's language, English (DSH's language preference unset; review-locale covers it): Accept this task? / Accept, Review stage n/N: <step>. Approve this step? / Approve — the Markdown detail (**What to accept**, **How to verify**) and its roster under **Attached sessions** (a step's own workers; omitted when none); a label no copy has is refused; onChange only when the cards change; a reply's decision table (exactly [label] → Approve at the current version, else non-blank custom → trimmed Send back, else nothing; mismatched / unknown / replaced card a no-op; replay safe) and service refusals propagating; D2 (item D): the question carries no maxLength bound, the refusal's reason in the card's language (busy running / waiting with the title or id, unreachable), card answers of any non-blank length accepted (500, 501 and 620+ code points, astral and trimmed, complete in activity and wakes), a decided review a silent no-op; X1 (review-refusals, the provider through registerPanels with a stand-in owner): unbound board, approve refused stale, a known and an unknown other code → the reason; approve resolving → approved at the task's version; a gone review silent |
| review card language | review-locale | RL-01 … RL-05 | the owner, 2026-12-16: the card's fixed words follow DSH's Settings → Language preference (profile entry `locale`, field `preference`): Chinese (接受 / 批准 / 退回, 接受此任务？, 复核第 n/N 阶段：<step>。批准此步骤？, **验收内容** / **如何验证**) only for zh; unset, en or another language (ja) English (Accept / Approve / Send back); the review's own texts as written; a card open across a change is reworded (onChange) and the label it showed still decides; every known label of either language decides by kind (accept / send back), an unknown one is refused; an unbound board's refusal reason in the language |
| wakes | wake (unit), wake-persist (scheduler seam), wake-eligibility, wake-delivery, wake-restart, wake-idle | WK-*, TBWP-*, TBW-*, TBW-RS-*, TBWI-* | eligibility (WK-EP-04, the fixed entry texts, retired by the wake prompt optimization); Stop / Resume; delivery per completed stop; restart keyed by the last stored turn end. Core's wake-queue driver owns idle timing; the board scheduler has no separate gap (TBWP-BVA-01/02, TBPS-BVA-01) and hands a stop's wake off only while settled (TBWP-DT-02); over a real host TBWI-BVA-01 (none mid-turn, at once when idle, the Clears-when and guide wording, no stored wokeAt), TBWI-ST-01 (a long turn), TBWI-ST-02 (back-to-back turns: no gap between wakes), TBWI-ST-03 (an accepted wake waits for a manager turn, 87126df8), TBWI-UC-01 (no board-specific gap; the shared timer import assertion is retired), TBW-ST-06 (an error turn is no stop), R3-P2-stop (a turn withdraws a stop whose evaluation is in flight) |
| wake notice | wake-notice (scheduler seam) | TBWN-* | the wake prompt optimization (2026-12-08): headline, Why now, Clears when, quiet exit, per-entry facts and options; the streak (see below) |
| watches and hooks | acceptance-watching, acceptance-block-hooks, v4-watch-hook | TBPICK-WATCH-ST, TBPICK-BLOCK-*, TBPICK-FEEDBACK-ST, TB4-WH-* | legacy timer, time and taskDone watches; caps; resolved blocks wake in place |
| script watches removed (docs/design/remove-script-watch) | script-watch-retired (upgrade, notices, dependencies, taskHeld; a real DSH started twice), script-watch-removed (roles, refusals, package), script-watch/world.mjs, simple-watch-ui | SW-U*, SW-N*, SW-C*, SW-H*, SW-SYS-1, SR-1 … SR-7, SWU-OLD-EP-01 | a stored script watch is backed up, removed and shown as retired; whoever waits is told once and stays blocked; nothing creates, arms or runs one |
| watches with a prompt (docs/design/simple-watch) | simple-watch-*, simple-watch/world.mjs; the page: simple-watch-ui; old cards' view and leftovers of the scheduled watches: old-watch-cards; the store's step from version 1 to 2: board-v2-migration | SWU-*, OLD-VIEW, OLD-STORE | a prompt and a countdown on one task: form limits and cost, requests, states and holds, old cards read as they are |
| own watch (A02) | a02-watch-own (unit: v4-support + src/task-entries.js; system: the fake core's task roles), watch-seed.mjs | A02-U1 … A02-U10, A02-1 … A02-3 | only a watching card's own task Session arms it (taskboard_watch_own {taskId, hook {title, kind timer/time, delayMs/at}, expectedVersion?}): one commit saves the definition and arms; main's update {watching, watch {hookId}} is task-not-owned; a binding that differs is task-not-owned; refusals write nothing. Rows whose subject is not arming seed the arm in the stored board (watch-seed.mjs, system ext boardSeedArm) |
| Projects | projects, project-delete | TBP-*, TBP-DEL-* | create, rename, move, names, removed keys; deletion preview, stale confirm, commit as Drop, owner route |
| task handoff (S04) | s04-handoff (s04/fake-core-sessions.mjs, s04/ext.mjs) | S04-TB-* | after the commit, `taskSessions.create({taskId, brief})` per created card, concurrently; the brief (header block, then the owner's background line (TASK_OWNER_LINE) and the stored owner words only when non-empty); `handoff` {ok, taskSessionId} or {ok: false, code} (code passed through, else handoff-failed; no create → task-session-unavailable); the tool awaits every handoff; an invalid batch hands off nothing |
| owner attachments (T06) | t06-owner-attachments (t06/ext.mjs over s04/ext.mjs and s04/fake-core-sessions.mjs) | T06-R5-EP-1/2, T06-R5-ST-1/2/3, T06-R5-DT-1, T06-R5-BVA-1 | the host's owner words with text, image and file blocks (sha256 refs, a zero-byte file, an unnamed image) stored deep-equal on every card of a three-card batch, live, in the store and after a reload (second boot); independent copies (the answered arrays changed deep inside afterwards reach no card); another card renamed, blocked and a memo appended leave every card's blocks; each brief [the card body text, the owner's background line (TASK_OWNER_LINE), ...the blocks]; empty words (an owner turn answering [] and an add outside a turn) → ownerWords [] and the body block only; words read from a real owner prompt carrying image/file refs; no receiptId in a card or brief |
| procedures | procedure-library, procedure-flow, procedure-history | TBPR-*, TBPF-* | library bounds and scopes (autoJudge too); the steps as the board runs them, gates, step reviews; redo notes, run counts, the rewind fix; PROCEDURE_STARTED after any binding, a change that takes steps away only with the owner's yes |
| the board runs a procedure's steps (1.6.0, DESIGN §53) | step-drive, step-gone, step-hand-in, step-restart, step-judgement, step-owner-cards, step-stops, steps/world.mjs; the task role's tool and start check: b07-step-workflow, b07-parallel-step-facts | STD-*, STG-*, STH-*, STR-*, SJ-*, SO-*, SS-*, B07-* | opening, a place whose DSH is gone for good, handing in, restarts and the update, judgements, the owner's cards, who judges a stop (below) |
| what others have to know is passed on (1.6.0, DESIGN §54) | pass-on-words | PASS-WORDS-*, PASS-STEP-* | both managers' guides: to whom a change or a finding goes, and what is recorded; a task session's own addition reaches the steps opened afterwards |
| step judge | step-judge, view/procedure-judge-cases | TBJ-* | the Auto-update model judges a step with autoJudge that was handed in as done (below; what its two answers do: step-judgement); the models it may use (TBJ-UC-02, ST-05, ST-06, DT-08, below); the note-append auto-update (TBU-*) is gone |
| upgrade | fresh-install | TBV3-UP-* | first start keeps only Default and deletes old domains; an undeletable file keeps the board unavailable |
| view | view (view/*-cases.mjs), acceptance-board-scroll, acceptance-review-actions | TBV-*, TBQ-*, TBQT-*, TBA-V-*, TBRI-*, TBPV-*, TBSUB-*, TBD-*, TBH-*, TBM-*, TBBAR-* | corner and settings, its model list following DSH's (TBV-DT-02, DT-03, ST-02, ST-03, EP-01, below); cards and quotes with the tip; owner controls by status; Projects, a Project's page with the tasks of its whole branch (below), directory and Back; Home cockpit with capped zones, those by status too (below); motion; the Project status bar; the scroll kept across closes; no waiting-row slot entry any more (TBPICK-REVIEW-UI, 2026-12-11) |

## R3 regressions (the independent review, 2026-12-06)

| id | file | case |
|---|---|---|
| R3-P1-1 | close, close-recovery | a session that its DSH lists no more during a close's held stop stays in the close's accounting; a crash during releases reconciles once and never replays a release |
| R3-P1-2 | wake-persist | a rejected notify is retried by the clock alone, same key, reservation retired |
| R3-P1-3 | board, owner-approve | a session left out of a full sessions_list page is unverified for attach, review filing and Approve |
| R3-P1-4 | view/feed-cases | a remounted tab shows no board of an earlier mount (other manager, 503, late frame on the left subscription) |
| R3-P2-stop | wake-delivery | a superseded delayed stop never wakes after a failed turn |
| R3-P2-cause | wake-persist, owner-action-delivery | a reserved batch drops a held / closed task before its first handoff; a Reopen queued while busy whose task gets attached is never delivered |
| R3-P2-claim | project-delete | a claimed Project's own procedure cannot be deleted while its deletion runs |
| R3-P2-step-review | procedure-flow | a time hook on a step_review block is refused |
| R3-P2-never-attached | procedure-history | a once-staffed task keeps PROCEDURE_STARTED past the binding history size |
| R3-P2-filter | view/home-cases | the Blocked filter offers each sibling step review's Approve |
| R3-P2-preview | view/project-cases | a delete preview answered after a move opens no dialog |
| (R3-P2-updater) | — | removed with the note-append request (J §0); the request is TBJ-UC-01, the privacy note TBJ-V-01 |
| R3-P3 | view/owner-action-cases | the Reopen line is bounded in code points (499 / 500 astral intact, 501 refused) |

## Code review regressions (code review 2026-12-12 (staging vs v1.2.0-alpha.1), issues 3/5/8; TBRR-*)

Failing-first rows from the lead's requirements, over the board's own services (v4-support.mjs). "Stored" is a board document a previous build wrote, opened by a new world. Issue 3 → [A], issue 5 → [B], issue 8 → [C].

| id | file | case |
|---|---|---|
| TBRR-A-DT-01 | review-regressions | a final review on an incomplete procedure is PROCEDURE_INCOMPLETE listing the unfinished current-stage steps [{id, status}], nothing written: unopened (blocked on a future time hook / an open dependency / either hook resolved in place, no session), running (stage 1 open; parallel stage with one step done; one step left) |
| TBRR-A-DT-02 | review-regressions | re-filing counts as a submission: awaiting_review by a review step, a stored final review on an unopened procedure, and a stored in_progress task with an unopened procedure → PROCEDURE_INCOMPLETE |
| TBRR-A-DT-03 | review-regressions | still accepted: no procedure, the last step done (no review), the last step skipped → awaiting_review with the review (kind final) |
| TBRR-A-ST-01 | review-regressions | the last step done with a review → awaiting_review (kind final); an earlier stage's done files none |
| TBRR-A-ST-02 | review-regressions | the owner's Approve of a stored final review on an unopened / running / one-step-left procedure → PROCEDURE_INCOMPLETE, nothing written, never done; its dependent stays blocked and pending (a later evaluation may re-derive a running procedure's status: existing behaviour) |
| TBRR-A-ST-03 | review-regressions | Send back of such a stored final review → in_progress, review closed; the dependent stays blocked |
| TBRR-A-ST-04 | review-regressions | a final review filed by the last step done is approved as before: done, the dependent released |
| TBRR-A-ST-05 | review-regressions | a review step is still approved (step done, the procedure advances) or sent back (in_progress) while the procedure is incomplete |
| TBRR-A-DT-04 | review-regressions | dropping by Fishball and by the owner stays allowed: unopened, running, a stored final review |
| TBRR-B-DT-01 | review-regressions-migration | migrateV32 (taskDone-referenced × staffed): referenced unstaffed → split (work ID kept, blocked on a new watching task holding the arm); unreferenced unstaffed → watching; staffed → split; both → split once; the referencing arm still names the work ID; report split 3, watching 3, unchanged 1 |
| TBRR-B-ST-01 | review-regressions-migration | after migration A's timer fire unlocks A only: B stays armed, no watch notice, C pending |
| TBRR-B-ST-02 | review-regressions-migration | marking A done (before or after its timer fired) fires B once ("task A was marked done", one notice delivered once) and releases C (dependency, taskId B, fired) |
| TBRR-C-DT-01 | review-regressions-reaction | re-armed (updated, A02: by its own task Session's taskboard_watch_own) while the reaction is in flight (kept), then finished by step done / skip / the owner's Approve of a review step: the next fire reopens the first stage at run 2 and a first-stage attach is accepted |
| TBRR-C-ST-01 | review-regressions-reaction | finished before the re-arm, then fired → run 2 (the already-working path) |
| TBRR-C-ST-02 | review-regressions-reaction | a reaction still in flight at the fire is preserved (run 1, its session bound); finished and fired after the next re-arm → run 2 |

## UI wave (the owner's requirements of 2026-12-06, relayed by the lead)

Oracle values in view/constants.mjs `ZONE`, `DIR`, `TIP`, `MOTION`, `DISCLOSE` and `BAR`; the shared readers (tip, disclosure,
reduced motion, motion probe) are in view/board-readers.mjs. The page's matchMedia stands for the owner's reduce-motion setting
in the scripted rows, Chromium's emulated media in the rendered ones.

| ids | file | case |
|---|---|---|
| TBH-BVA-02, BVA-03 | view/home-cases | ZONE: 1 / 2 / 3 / 4 rows in Needs you, Running, Blocked: at most 2 rows, the heading counts all; from 3 one inert, aria-hidden peek li (no row hook, last) and the expand button (aria-expanded false, the title); expanded: every row in the zone's order; rendered, the peek is 0.3–0.7 of a row's height |
| (TBH-ST-02, DT-02) | view/home-cases | ZONE's expand and click rows, superseded by SHARE below (the heading is no longer a disclosure; since 2026-12-09 a zone's click presses its numeral) |
| TBH-EP-01, DT-01, TBD-ST-04 | view/home-cases, directory-cases | (updated, ZONE) no Global procedures tile, Home's corner Procedures opens the library titled "Global procedures"; (updated, 2026-12-09) a zone lists no rows of its own, so TBH-DT-01 reads each open task alone on Home for its zone (since 2027-01-02 one by status for what the first three leave out) and Approve / Approve step, then approves in a two-row Needs you |
| TBD-UC-01, ST-06, DT-03, EP-03 | view/directory-cases | PQ: the current h2's native button quotes the Project (its name, then "— Project · id"; labelled Project) with the Quoted tip and its lifetime; insertQuote false / throws → the alert line, no tip; only the current level quotes (crumbs, the "…" menu and child screens never) |
| TBD-ST-01, TBPV-BVA-02 | view/directory-cases, project-cases | the folded levels are rows of DSH's own menu under "…", in order by name: its button, Escape and a press outside close it, a choice opens that level and closes it (TBM-ST-03, the former list's motion, is gone with the list) |
| DLF-DT-01, ST-01, ST-02, ST-03 | dialog-focus | the confirmations (Archive; Delete project from the menu and of an archived one; Delete procedure) in DSH's own dialog × Cancel, ×, Escape, a press beside it: begun at Cancel, nothing sent, the focus back on the control that opened it; on the screen's heading where that one went or is disabled; on that control once a refused write lets it be pressed again |
| DLT-ST-08 | dialog-late | a confirmed deletion answered while the owner is in the main DSH takes no focus |
| TBFL-EP-01 … EP-05 | taskboard-fills | computed from the sheets: a filled area has no visible border, an outlined one no fill; a field is filled as the pane on a filled area and as an area elsewhere; over drawn rows, a dropped title is struck through, tertiary and cut on one line (a done one is not struck), and a memo, a task awaiting review and a done row keep their own tint while an open card has the plain fill |
| TBM-EP-01..03, DT-01, DT-02 | view/motion-cases | MOTION: one style element with fb-tb-enter / exit / move / recolor / expand / collapse on the owner's tokens and a reduced-motion rule; Home's controls transition over 120 ms; nothing runs under reduced motion; the expand / collapse keyframes from / to height 0 and opacity 0 |
| TBQT-BVA-01, ST-01, ST-02 | view/quote-cases | (updated, MOTION) the tip is there at 1.4 s and gone by 1.7 s, entering with fb-tb-enter and leaving with fb-tb-exit; reduced motion: just removed by 1.6 s |
| TBM-ST-01, ST-02, ST-04 | view/project-cases, card-cases, home-cases | DISCLOSE: a status section (toggle or summary count) and a done row's details open wearing fb-tb-expand and close at once while kept wearing fb-tb-collapse, then settle closed; reduced motion closes at once; (updated, SHARE R8, 2026-12-09) Home listed by a numeral or by a zone heading pressing its numeral, then × or the numeral again, redraws its sections wearing fb-tb-enter |
| TBPV-ST-02, TBQ-BVA-04 | view | (updated, DISCLOSE) run or laid out with reduced motion, where a fold is immediate and boxes are measured at rest |
| TBBAR-BVA-01, BVA-02, DT-01, DT-02, ST-01 | view/status-bar-cases | BAR: one group "Open tasks by status" between the scope line and the counts, a segment per non-zero open status in pulse order (data-count, the legend's name, no percentage), widths proportional; (updated, the owner, 2027-01-02) each segment and each count is a disclosure button toggling its status's section, a status that only sub-Projects have too; segments resize over 160 ms ease-out, none reduced |
| TBQ-BVA-01, TBH-EP-01 | view/card-cases, home-cases | (updated, BAR) a Project page is no longer asserted bar-free; Home keeps no bar (TBH-EP-01, TBQ-EP-02) |

Not covered (lab video evidence): frame-driven row motion (a card's move + recolor, entering, the leaving clone), a new
segment growing in, the exact 100 ms exit in the scripted rows, the tip shown below the pointer near the board's top, and the
peek's top crop beyond its height ratio — none has a layout in the scripted page or the static rendered snapshot.

## A Project's page shows its whole branch, Home every open task (the owner, 2027-01-02)

The sections of a Project's page hold its own open tasks, then those of every Project below it, and its bar, counts and tally count just
those. Home's zones In Progress, Awaiting Review and Watching (`ZONE.byStatus`) hold what Needs You, Running and Blocked leave out. An
archived Project below counts as not there, with all under it, one that is not archived itself too.

| id | file | technique | case |
|---|---|---|---|
| TBSUB-DT-01 | view/branch-cases | DT page (two levels below, middle, lowest, under an archived one) × main's board or its own session's | the sections in the tree's order, grouped by Project; headings, counts, bar and tally (closed tasks too) count exactly those; none above, beside, archived or under an archived one |
| TBSUB-DT-02 | view/branch-cases | DT fired × Project | Watching keeps the fired ones first, the lower ones' before an own running one |
| TBSUB-DT-03 | view/branch-cases | DT status × depth × main's board or its own session's | `data-fishball-project-path`: none on an own card; on one from below one button with the Project's icon and the path from this page |
| TBSUB-UC-01 | view/branch-cases | UC work and watching card | a press on it opens that Project's place and quotes nothing, the click bubbling through the card |
| TBSUB-DT-04 | view/branch-cases | DT open status × page | a card two levels below offers what it offers on its own Project's page; Drop and Approve send the same request |
| TBSUB-ST-01 | view/branch-cases | ST, frames | added, moved below, beside and back, restatused, closed; the sub-Project renamed, archived, restored; the own card stays the same element |
| ROOTS-DT-02 | board-roots | DT | (updated) a Project session's board lists the open tasks of its subtree and names only the Projects of those |
| TBPV-EP-02 | view/project-cases | EP | (updated) Release kit's own open tasks and the one four levels below |
| TBUI-PAGE-EMPTY-DT-01 | tbui-project-page | DT | (updated) the empty line also where the only task below is in an archived Project |
| TBNS-V-DT-01 | suggestions-view | DT | (updated) the next steps of a Project session's own board: none while a sub-Project has open work, unless it is archived |
| TBH-STATUS-DT-01 | view/home-cases | DT status × why an earlier zone has it × whose Project | each open task of Default, a Project and a sub-Project stands in one zone, none twice, the zones in order; an archived branch's and closed ones in none |
| TBH-STATUS-BVA-01 | view/home-cases | BVA 0–4 rows × zone | no empty zone; two rows and a peek, the heading counts all; its heading, background and a row's plain area press its status's numeral, which lists all |
| TBH-STATUS-ST-01 | view/home-cases | ST, frames | one task: idle, running, ended, waiting for the owner, checked by its Project session, watching, its Project archived and restored, closed: in the one right zone each time |

Not covered: a row's motion and the focus that goes with a dropped card. They are the board pane's (`getSnapshotBeforeUpdate`), which the
scripted page does not run.

## SHARE: the pulse numeral is the one list trigger (the owner, 2026-12-06; zones call it, 2026-12-09)

A numeral lists its status's open tasks across Projects in the `filter` section. A zone (Needs you, Running, Blocked) has
no listing of its own (the 2026-12-06 { zone } listing is removed): its heading, body, a row's plain area and its peek call
the click of its numeral (`SHARE.presses`: Needs you → Awaiting review, Running → In progress, Blocked → Blocked), and its
heading wears that numeral's state (`data-fishball-group` {status}, aria-pressed, aria-disabled). A row's own controls (title,
Project path, Approve) keep their own action. Oracle values in view/constants.mjs `SHARE`; all rows in view/home-cases,
table cases run every input of their partition (system/cases.mjs `inputs`), each input labelled in its failure. Every at-rest
and listed check also asserts that every group hook drawn is {status}, never {zone} (item 5).

| id | technique | case |
|---|---|---|
| TBH-SHARE-BVA-01 | BVA 0–4 rows | R1 / R2 at rest: a 0-row zone is not shown; every shown zone's heading is one native button (expand-zone) reading its title, aria-pressed false, no aria-expanded, wearing exactly its numeral's state, at 1 and 2 rows too; numerals aria-pressed false, aria-disabled true at 0 |
| TBH-SHARE-BVA-02 | BVA 1–4 rows × zone | (rewritten, 2026-12-09) a click on the zone's heading presses its numeral: that status alone in the filter section (status title, every task, count, no peek, × at the heading's end, that numeral alone pressed, no zone); × or the numeral again restores the zones as at rest |
| TBH-SHARE-DT-01 | DT target × listed × 1–4 rows | (updated) R5: unlisted plain parts (background, a row's plain area, peek row, its title) press the zone's numeral and list its status; a row's title / path / Approve act for themselves and never list; on the status a zone listed, the background changes nothing and row controls still act |
| TBH-SHARE-DT-02 | DT zone × part | (rewritten, 2026-12-09; was "numeral vs heading") on a fixture whose zone rows differ from the statuses' tasks, a click on each zone part (heading, background, row's plain area, peek row, its title) gives exactly the outcome of pressing its numeral (listed section, numerals' and heading's state and text, rows in order, Approve, fb-tb-enter) and × the same zones at rest; the listed tasks are not the zone's rows |
| TBH-SHARE-DT-04 | DT zone status × trigger (numeral, zone heading, zone background) × count (1, many, 0 after listing) × release (numeral, listed heading, ×) | (rewritten) listed, the heading is pressed, not aria-disabled, {status}, and the numeral carries the same attributes, at 0 too; any release → zones at rest, each zone heading as its numeral; triggered again, a status with tasks lists again, a 0 one does nothing (a zone left without rows is not shown) |
| TBH-SHARE-DT-05 | DT zone × its numeral's count (0 with rows, 1, more) × part (heading, background, row's plain area) | (new) Needs you holding only a question, a blocked task or an in_progress session waiting for the owner: Awaiting review 0, the heading aria-disabled, a click does nothing; with 1 or more tasks a click lists every task of the status (some in another zone or none) |
| TBH-SHARE-ST-01 | ST | (updated) numeral or zone heading → its status listed; → the numeral / × / the listed heading → zones; → another numeral lists it; a 0 numeral changes nothing at rest or listed; a row's Project → Home shows the zones |
| TBH-SHARE-ST-02 | ST | R2 / R3: a listed status emptied by a frame shows the Empty line and count 0, its numeral pressed and not disabled; numeral, × or heading releases it |
| TBH-SHARE-ST-03 | ST | (updated) R6 focus: a numeral keeps it (also releasing what a zone heading listed); a listed status's heading moves it to its numeral, also when a zone listed it; × moves it to Home's h2 on both paths |
| TBH-SHARE-ST-04 | ST, bubbling clicks | (updated) a zone's heading, background, peek row or row's plain area presses its numeral exactly once; the numeral, the listed heading or × releases it; a numeral lists and releases; a 0 numeral does nothing |
| TBH-SHARE-ST-05 | ST, frames | (new) Needs you holding a question only (heading aria-disabled, click inert) → an awaiting_review task arrives (enabled, a click lists it) → it leaves while listed (Empty, the 0 numeral still pressed) → the listed heading releases → aria-disabled and inert again |
| TBH-SHARE-EP-01 | EP en / zh | R9: titles, the numerals' "<status> (<n>)" labels and the × "Back" / "返回" unchanged, listed by every numeral and every zone heading (reading the status's title) |
| TBH-SHARE-EP-03 | EP at rest | every numeral carries {status}; every zone heading its numeral's {status} (never {zone}) and exactly its numeral's attributes; aria-disabled true only for a 0 numeral, which stays focusable (no disabled attribute, no negative tabIndex) |
| TBH-SHARE-EP-02, DT-03, TBM-ST-04 | sheets, rendered / ST | (updated) R7: a numeral pressed by itself or by its zone's heading has another outline colour than unpressed, and no fill; R8: listed and released sections wear fb-tb-enter on both paths; reduced motion runs no animation |

R6 runs with view/page.mjs `dom`: every drawn node gets a page element at each commit (kept by its render slot, removed
when no longer drawn), the document answers activeElement, and a click first focuses the pressed button as Chromium does.
The rendered Chromium rows are static snapshots without the client's script, so focus moves cannot run there. The listed status's heading is read hook-free (the section's one heading button), since R1
names no hook for it. Not covered (unspecified, the lead 2026-12-09): where focus lands after a zone's own heading is pressed
(the heading leaves with the zones); the listed section's rows' plain area; a Running row whose task is not in_progress
(whether Running can hold rows while In progress is 0); Blocked cannot (its rows are blocked tasks).

## Procedure steps as task-like units (the owner, m06828–m06870; procedure design §0)

Each step is an internal task: its status (in_progress, blocked, awaiting_review, done, skipped; later stages pending; v4 has no todo)
follows the task rules with its own sessions, the task's status is derived (blocked > awaiting_review > in_progress),
each due step wakes whoever leads the task as its own entry, and a stage advances in the same commit once every step is done or skipped.
Updated, DESIGN §53: the board opens a step's work session itself once the task's own session said where (`staff`), and ends the step when that
session hands it in (`handIn`); a step is due when it is handed over (its place not known, its session stopped without the line) or its wait for
the owner is over. Its task's own session is woken for it; the manager is only on a task without one, as a release before 1.6.0 left it
(`staffedBefore`). "Unstaffed" below: in_progress with no session, its place not known.
Oracle in system/constants/parallel.mjs and procedures.mjs (`status`, `reviewKind`, `decision`, `copy`, `line`, `card`),
view/constants.mjs `PROCEDURE_COPY`. Superseded and deleted: the step gate (next_step), step_review, a hook on the gate,
a review beside an unstaffed step and the parallel-stage gate rows (TBPF-ST-02, DT-04, ST-13, R3-P2-step-review). The owner's
correction (2026-12-06): an unstaffed step of a started task wakes its manager under the ordinary persistent rule, with no wake limit and no
host block (`unstaffed` is gone). FIX-WAKELOOP (2026-12-20): a wake answered by a completed manager turn that changed
nothing backs off and is then blocked on an owner card (tests/wake-loop-guard.test.mjs), so these rows hold while the task is handled.

| id | file | case |
|---|---|---|
| TBPS-DT-01 | procedure-parallel | rows (a)–(h) of tasks without a session of their own at one settled stop: each task's derived status (A running + B unstaffed → in_progress; A waiting + B unstaffed → blocked; A in review + B unstaffed → awaiting_review); one merged wake of their manager counting tasks; each due step its own entry (its status, its own stopped session, a manager's options, no sibling line) |
| TBPS-DT-04 | procedure-parallel | (§53.3) the same rows, each task led by its own session: that one alone is woken, without a stop of Fishball's, for each due step with the options by why it is handed over; the manager for none, not at its next stop either |
| TBPS-ST-01 | procedure-parallel | (a) A done, B unstaffed: B wakes the manager at each stop, as soon as Fishball is idle after it (new key, no fixed wait); B at work ends it; B's session stopped without handing it in wakes with that session |
| TBPS-ST-02 | procedure-parallel | (e) A's session stopped, B unstaffed wake as two entries; A's starts running during the next turn: the wake when idle after it carries B only |
| TBPS-ST-03 | procedure-parallel | (k) the owner's Stop holds every step's wake; Resume wakes the one that stopped meanwhile, the next stop all three due steps in one notice |
| TBPS-ST-04 | procedure-parallel | (i) handed in / skipped by the owner in either order: the stage holds after the first (the other in_progress, Z pending), advances (Z in_progress) in the same commit only after both |
| TBPS-BVA-01 | procedure-parallel-gap | scheduler seam (no gap: the old SCHEDULE.wakeGapMs is gone): a stop 1 ms or 29 999 ms after B's wake wakes at once; one wake per stop; a 4th stop wakes B again (never blocked); B's session running → none; stopped without handing it in → again, with that session |
| TBPS-DT-02 | procedure-steps | derived status: blocked beside in_progress, unstaffed or awaiting_review → blocked; awaiting_review beside an open step → awaiting_review; in_progress beside done → in_progress; done and skipped → the next stage in_progress in the same commit; the task's blockedReason is the blocked step's |
| TBPS-DT-03 | procedure-steps | step block: of a pending step STEP_NOT_OPEN, nothing written; from in_progress the step and task blocked; (updated, §53.1) its time hook over, both go on by themselves and its session is told, nobody is woken; the owner's answer wakes the task's session with that step, which stays blocked until its session works again |
| TBPS-ST-06 | procedure-steps | the unstaffed step of a task without its own session wakes its manager at each of 4 consecutive settled stops, each as soon as Fishball is idle (new key, its own entry), never blocked by the host; once its own session said where, the board staffs it; a procedure task created blocked on a pending hook stays unopened and quiet |
| TBPS-ST-07 | procedure-steps | decisions by review id: Approve of A's step review ends A only (B keeps its review, the stage holds); a repeated and a stale Approve are refused with no change; Approve of B advances; Z handed in, the submitted result files kind final, whose Approve makes the task done |
| TBPS-V-01 | view/procedure-card-cases | the card's "Stage n/N" (never "· staffing"), each step row's status chip, a step review's "Review stage n/N: <step>", the final review's "Accept" |
| TBPF-EP-01 | procedure-flow | a plain attach to a running procedure: STEP_REQUIRED, STEP_NOT_OPEN, and STEP_ALREADY_STAFFED on the step the board staffed; nothing written |
| TBPF-ST-01, ST-03 | procedure-flow | stage 1 opens at once, handed over for its place; a step handed in is done at once (never awaiting_review), its session stopped and kept; the last one leaves the task in_progress and complete: its own session is woken to file the review (kind final), its manager is not, and done by hand is refused before |
| TBPF-DT-02, ST-05 | procedure-flow | every manual status but dropped is PROCEDURE_INCOMPLETE (allowed [dropped]); refusals of taskboard_step write nothing; a skip the owner agreed to, and redo of an earlier step, which the session that did it gets again |
| TBPF-ST-07 | procedure-flow | revise that takes steps away, once the owner agreed: only the stages after the current one; an invalid one changes nothing; the library stays |
| TBPF-ST-08, ST-09 | procedure-flow | a review step handed in makes step and task awaiting_review with its report on the card and no wake; Approve records approved and advances; Send back: the owner's words go to the session that did it, no wake, its manager told once; a session that runs again supersedes the review |
| TBPF-ST-14 | procedure-flow | Drop returns the current unfinished steps to in_progress and keeps the snapshot; after Reopen the open step is its task session's to decide, and redone it has a new session |
| TBW-ST-01, TBPR-EP-02, TBPR-DT-02, TBH-DT-01, R3-P2-filter | wake-delivery, procedure-library, view/home-cases | an unstaffed step's own entry beside two plain tasks in one notice, on a task without a session of its own; first stage in_progress; a procedure replaced or removed once the owner agreed; step wake views ignored in an unchanged-procedure check; a step review under Needs you and the Awaiting review filter |
| R3-P2-never-attached | procedure-history | a procedure task staffed once stays PROCEDURE_STARTED past the history's 200 closed bindings; one never attached may be replaced or emptied, once the owner agreed |

### Regressions of the hostile review (2026-12-06, relayed by the lead; TBPS-R-*)

| id | file | case |
|---|---|---|
| TBPS-R-01 | fresh-install | P1-A: a staging board in fishball_task_scopes_v3_1 (old step state, next_step / step_review) is deleted on first start; the board starts empty in v3_2; a restart wipes nothing (TBV3-UP-ST-01's domain lists updated) |
| TBPS-R-02 | procedure-regressions | P1-B, a task without its own session: Approve / Send back of A's step review → the next notice carries the decision to its manager as information only (Send back: the feedback, which the board gives A's session itself); B's unstaffed entry is in its next board turn, and B keeps waking |
| TBPS-R-03 | procedure-regressions | Reopen of a dropped never-attached procedure task with its own session: task and open steps in_progress with no session; the instruction goes to that session's lane once (new generation), never to main |
| TBPS-R-04 | procedure-regressions | re-attaching a step's session is a no-op (workers once after done); after Send back with B blocked, re-attaching A's session keeps one binding and A in_progress |
| TBPS-R-05 | procedure-regressions | {procedure, watching, watch} on a never-attached in_progress work task is refused, nothing written |
| TBPS-R-06 | procedure-regressions | a step block follows the task rule: a pending step is STEP_NOT_OPEN, an unstaffed one is accepted; over a pending question it replaces it (one current question, the old card gone); over a waiting session it is accepted and the step stays blocked / waiting_for_owner with the new block |
| TBPS-R-07 | procedure-regressions | sessions_list throws / answers ok false: the attached session reads unknown, no wake, binding kept; a good read restores idle |
| TBPS-R-08 | procedure-regressions | one sidebar line "<Status>: <title> · <step>" per step entering blocked, none for the derived task change; none for one entering awaiting_review, whose row in the waiting panel is the notice |
| TBPS-R-09 | procedure-regressions | the heading counts tasks: two due steps of one task without its own session read "1 task needs" (TBPS-DT-01, ST-02, ST-03 updated) |
| TBPS-R-10 | view/review-wording-cases | Accept / 接受 for a final review (plain tasks too), Approve / 批准 with "Review stage n/N: <step>" for a step review: card, Home Needs you (AP.label updated); the waiting panel's wording is review-cards' RC-T1-* since 2026-12-11 |
| TBPS-R-11 | dsh-fishball/packages/core/ui/tests/step-review-waiting-row | the step review card in the deck's front reads "复核第 n/N 阶段：<step>…" and offers 批准 (item C: Chinese only) |

## The board runs a procedure's steps (the owner, 2027-01-02, for 1.6.0; fishball-core's DESIGN §53)

The board opens each step's work session, reads the one line it is handed in with and moves on; a model judges only where a step asks for it or
the board cannot go on. World: steps/world.mjs, the whole board in one process over a DSH that takes the board's own starts and messages as a
case says (`dsh.plan`: refuse, lost, empty, hold); waits of a second or more pass when a case lets them (`clock.pass`).

| id | file | technique | case |
|---|---|---|---|
| STD-UC-01, UC-02, UC-03, ST-25 | step-drive | UC, ST | a procedure with parallel steps runs to its end without a turn of its task's session; the steps after the acceptance alike; work sent back goes on in the session that did it, later steps in new ones told why; two hand-ins at one moment open the next stage once |
| STD-DT-04, BVA-05, DT-05, EP-06 | step-drive | DT, BVA, EP | what a start carries: the place's arguments and nothing else of it; a title of at most 80 bytes that no other start of the task has; the first message, in the owner's language |
| STD-ST-07, ST-08, DT-09, DT-10 | step-drive | ST, DT | no place known: asked once, then it starts; a place for one step alone; which DSH a place names; malformed places, refused with nothing changed |
| STD-BVA-11, BVA-27, ST-28, ST-12 | step-drive | BVA, ST | a start or message the DSH refuses, and a start it answers with ok while no session is attached: made again after 10 s, three times, then the task's session is told once; taken at the last try nobody is; another place, at once |
| STD-ST-13, ST-14, ST-23, ST-26 | step-drive | ST | a DSH that is away is waited for and not counted; what the card says meanwhile |
| STD-DT-15, DT-24, ST-16 | step-drive | DT, ST | a start whose answer never came is found by its title, or made once more; two alike beside each other; one that came to rest before it was found |
| STD-ST-17, ST-18, ST-19, ST-20 | step-drive | ST | paused, stopped, archived; paused between two stages; dropped while a start is under way; given up |
| STD-ST-21, ST-22 | step-drive | ST | a wait that is over goes on by itself; a task created blocked opens its first stage then |
| STG-DT-01, ST-02 | step-gone | DT, ST | the DSH of the task's place is gone for good, removed while Fishball runs or not: before a step starts (refused, away, not open yet, no session of the board on it), and while one works on it, which is then done again: the task's session is asked once where it runs |
| STG-DT-03, ST-04 | step-gone | DT, ST | the same for the place of one step alone: it starts at the task's place without a word; the task having none, its session is asked for that step; the others go on |
| STG-ST-05 | step-gone | ST | a DSH that is not listed at the moment, and not gone, keeps its place |
| STH-DT-01 … DT-04 | step-hand-in | DT, EP | the first line in either language, with Markdown around it, and what is no such line; no reply while the DSH still gives an older one; "Not done" with its reason |
| STH-UC-05, ST-18 | step-hand-in | UC, ST | the report on the card and for later steps; the return and what the DSH shows come apart |
| STH-DT-06, DT-07, BVA-08, BVA-15, ST-09 | step-hand-in | DT, BVA, ST | every other stop wakes the task's session at once with how it ended, and which of them count; still without a word for 45 s, and again after it was sent on; waiting for a permission is no stop |
| STH-ST-10, DT-11, DT-12, ST-16 | step-hand-in | ST, DT | what the task's session may do with a step handed to it: send the session on, pass it only where its line was missing, redo by the same or a new session |
| STH-DT-13 | step-hand-in | DT | a start or a message of its own for a step: STEP_BY_BOARD, until the procedure is through |
| STH-ST-14, ST-17, ST-19 | step-hand-in | ST | the same return again; a task stopped by its manager; a DSH that is another one now |
| STR-DT-01, DT-02 | step-restart | DT | a restart while a start, or a message, is under way x whether the DSH took it: one in all |
| STR-ST-03, ST-04, ST-05, BVA-06, ST-07 | step-restart | ST, BVA | a restart at work, after each write between a hand-in and the next step, before the same return again, between two tries; the place outlives it |
| STR-EP-08 … EP-12 | step-restart | EP | a procedure under way at the update (§53.5): at work, standing still (also as the step judge of 1.5.0 left it), not begun, skipped, with the owner |
| SJ-DT-01, DT-02, DT-03 | step-judgement | DT | what is judged, what the model is given, which steps it may send back |
| SJ-ST-04, ST-05, DT-06, BVA-07, DT-08 | step-judgement | ST, DT, BVA | redo of the step and of an earlier one; no model, no valid answer or a request over 32768 bytes: the task's session judges, with the same two answers |
| SJ-BVA-09 | step-judgement | BVA | sent back three times; the fourth is the task's session's |
| SJ-ST-10, ST-11, ST-12 | step-judgement | ST | it waits for the owner's review of another step; a restart; an answer that comes too late |
| SJ-ST-13, DT-14, ST-15, ST-16, ST-17 | step-judgement | ST, DT | the owner's review: the report on their card, after the judgement alone; Send back to the session that did it; asked again after an earlier step was redone; no redo while it is with them |
| SO-DT-01, DT-02, ST-03, ST-04 | step-owner-cards | DT, ST | `skip` only asks; the card; "Skip This Step", and a stage skipped whole |
| SO-DT-05, DT-06, ST-07 … ST-09, DT-10, ST-11 | step-owner-cards | DT, ST, EG | "Do It" and the words beside it; what opens while the card is open; handed in, dropped, a second ask; skipped stays skipped |
| SO-DT-12 … DT-14, ST-15, ST-16, DT-17 | step-owner-cards | DT, ST | a change that only adds is made at once, one that takes away or changes asks; what has begun does not change; nothing it is about opens until the answer |
| SO-DT-18 | step-owner-cards | DT | no tool lets a model skip, end or open a step by itself |
| SO-ST-19, ST-20, DT-21 | step-owner-cards | ST, DT | the steps after the acceptance with the merge between them; a merge that cannot be made; to go on without it asks the owner |
| SS-DT-01, DT-02, DT-03, ST-04 | step-stops | DT, ST | what a task's session is woken with when a work session of its stopped, with a procedure and without one, and that it judges the reason; the owner's own stop; a hand-in is no stop |
| SS-DT-05 | step-stops | DT | a task that stands still: its Project session is asked to judge the reason |
| SS-BVA-06, ST-07, EG-08 … EG-10, BVA-11, BVA-12, ST-13 | step-stops | BVA, ST, EG | stops in a row: 1–3 the task's session, 4–6 its Project session, the 7th the owner; what ends the count, what is not counted, parallel steps apart, a silent session, a restart |
| B07-1 | b07-step-workflow | UC | two steps from the place to the submitted result on a real DSH: one new session each, bound to its step alone, kept afterwards; the same task, task session and history |
| B07-2-START, RACE | b07-step-workflow | DT, ST | a start by hand of any step is STEP_BY_BOARD before the connector is asked; a start that was under way when the board staffed the step is refused at its attach |
| B07-2-TOOL | b07-step-workflow | DT | the task role's `taskboard_step`: its fields and actions (place, no stages, no revise), another task's ids refused; main keeps its own |
| B07-2-REVIEW | b07-step-workflow | DT, ST | the task's session cannot pass, skip or redo past the owner's step review |
| B07-2-STEP-BLOCK, OWN-QUESTION, OWN-QUESTION-DONE | b07-step-workflow | DT | its step block takes only a question card of its own that is open; no redo and no done while the owner's answer is pending |
| B07-2-PARALLEL | b07-step-workflow | ST | one parallel step handed in leaves the other's session at work |
| B07-3, B07-3-REDO | b07-parallel-step-facts | EP, ST | a parallel step without a place gives one fact to its own task's session, never main or another task; staffed, or redone as a new run, that fact is over |

Not covered: whether a real model writes the line (DESIGN §53, Limits), and a board that is killed between a call and its answer on a real DSH.

## Procedure auto-judge (the lead's requirements of 2026-12-07; J §n are their section; C §7 and DESIGN §53.3 since 1.6.0)

The owner's decision Q16 ("去掉，只做步骤判断"): a return no longer appends notes (TBU-UC-01, EP-02..04, DT-01, ST-01 and
R3-P2-updater deleted with their constants and the `patch` helper). Oracle values in system/constants/judge.mjs `JUDGE`
(test data `JUDGE_FIXTURE`) and view/constants.mjs `AUTO_JUDGE`; the scripted judge (system/ext.mjs `judge*`) records each
call's tools, user blocks, output cap and reasoning effort, and answers fake-llm scripts with raw tail chunks, a finish
override or a hold. Wake entries derive the step line's suffixes (run, auto-judge, redo note) from the step
view (system/procedures.mjs `assertStepEntry`).
Since 1.6.0 a step is judged once it was handed in as done, with two answers, `done` and `redo`; what each does to the procedure is step-judgement's
(SJ-*, above), and step-judge keeps the request, the replies and what comes in between. Gone with the verdict `unsure`, the hand-off kept on the
step and the limits on what a verdict may apply: TBJ-DT-03, DT-05, ST-02, RR2-03, RR2-04, RR2-05, and the files step-judge-rr2 and step-judge-commit,
whose other rows are in step-judge now.

| id | file | technique | case |
|---|---|---|---|
| TBPR-BVA-03 | procedure-library | BVA, EP | autoJudge omitted / '' / blank → '', padded → trimmed, 1000 emoji / CJK kept; 1001, number, null, object → invalid-input `stages[1].steps[1].autoJudge`, nothing written |
| TBPR-UC-04 | procedure-library | UC | update, owner route, inline add (`tasks[0].procedure.…`), inline update, revise accept and refuse it; a task copy keeps it through a library edit |
| TBPF-BVA-02 | procedure-flow | BVA, EP | redo note 1000 / padded / '' (drops) / again / omitted (drops), run +1 each; 1001, number, null, object → field note; a note on block / revise → field note; nothing written |
| TBPF-ST-15 | procedure-flow | ST | run absent or 1 at first; redo +1, its session given the step again; a rewound later step reopens with run +1 and without its old note; a session at work and a block keep the run |
| TBPF-ST-16 | procedure-flow | ST | the rewind fix: redo clears approved on the target and on steps reset to pending; Send back keeps the run; a fresh step review and Approve are needed again |
| TBJ-UC-01 | step-judge | UC | the request: fixed system text, one user text block that is exactly {instruction, autoJudge, run, report, targets} with < / ｜ escaped and no task, real step id, stage or review; targets {id S1…, name}: every step of the earlier stages in stage order, a skipped one too, and the judged step; report is this turn's whole last reply, not an older finalMessage; one step_transition schema whose enum is the keys |
| TBJ-BVA-01 | step-judge | BVA | input bytes exactly 32768 → sent whole; 32769 → no request, input-budget, its task session judges |
| TBJ-DT-01 | step-judge | DT | the output cap and the effort: a model that offers reasoning off, one that always reasons, one that tells nothing |
| TBJ-DT-02 | step-judge | DT | blank autoJudge, a plain task, a step with the owner, a step that is over: no request, no judge line |
| TBJ-DT-06 | step-judge | DT | the model turned off before the request → its task session judges; during the call → the verdict counts |
| TBJ-EP-01 | step-judge | EP, BVA | accepted: the call alone, beside text, beside reasoning; note 1 and 1000 code points → done with one step-judge line |
| TBJ-EP-02, EP-03 | step-judge | EP | no valid answer, one request, nothing applied, handed over (judge): reply shapes (text only, two calls, wrong name, bad JSON, max-tokens, finish stop, unknown chunk) and arguments (verdict, redoStepId rules with a real id, note bounds and type) |
| TBJ-EP-04 | step-judge | EP | model-failed, rate-limited, model-unavailable: logged by its word, handed over |
| TBJ-BVA-02 | step-judge | BVA, ST | a request that never answers: nobody is woken until the 30 s deadline, then its task session is, with the step's entry |
| TBJ-ST-01 | step-judge | ST | done applied: session stopped and kept with its report, the next stage in_progress, nobody woken for the judged step; of the only stage the procedure is complete |
| TBJ-RR2-06, RR2-07 | step-judge | ST | every board state a change listener sees with a verdict applied (done, redo of itself, redo of an earlier step) or handed over (backs) carries its step-judge line (one commit) |
| TBJ-DT-04 | step-judge | DT | fences: the step skipped by the owner, redone or without its session meanwhile → nothing changes; an unrelated add → applied |
| TBJ-DT-07 | step-judge | DT | the owner's Drop during the call answers at once and the late done changes nothing, also while its close stops the session; a hand-over keeps task.version |
| TBJ-ST-03, ST-04 | step-judge | ST | the same return again is judged once; handed in again meanwhile, the first verdict is void and the new report gets its own request; a sibling that stops wakes meanwhile |
| TBJ-RR2-01, RR2-02 | step-judge | DT, ST | while a sibling is with the owner a verdict waits for their decision; two parallel steps judged done at once; a done while a sibling opens |
| TBJ-V-01 | view/cases | EP en / zh | the one-sentence privacy note; the old disclosure gone |
| TBJ-V-02..04, V-06 … V-08 | view/procedure-judge-cases | EP, ST | the editor's Auto-judge disclosure (after Instruction, open at first with text, field, labels, code-point counter), Save's round trip and typed text, also over closing and opening both disclosures, the Owner review checkbox, a refusal's aria-invalid, a Save refused as stale |
| TBJ-V-05 | view/procedure-judge-cases | ST en / zh | the task flow's judge button: shown only with autoJudge, toggles its text and aria-expanded |
| TBPS-R-12 | fresh-install | ST | a stored board without autoJudge / run reads '' and run 1 on opened steps; a rewound step that ran reopens with run 2 |

### The models the auto-update may use (the owner, 2026-12-31, for 1.6.0)

GET models reuses its list for up to a minute, but not past any of the five events after which DSH's own model pickers read
theirs again (`MODEL_EVENTS`); the settings screen reads it again on the same events while it is open.

| id | file | technique | case |
|---|---|---|---|
| TBJ-UC-02 | step-judge | UC | within the minute a model is added, renamed, removed, told by DSH's own llm service: each very next GET models has it right |
| TBJ-ST-05 | step-judge | ST | no event: the next two GETs share the list, no call is prepared, a change that DSH does not tell is not seen |
| TBJ-DT-08 | step-judge | DT | each of the five events: the next GET makes the list again, once, and the one after it shares that |
| TBJ-ST-06 | step-judge | ST | an event while the list is being made: the next GET makes its own; the late end of the first does not bring the old list back |
| TBV-DT-02 | view/cases | DT | Settings open, each of the five events: the select offers the added model, not the removed one, and shows the chosen one's new name |
| TBV-ST-02 | view/cases | ST, EP | the first read fails (503, lost connection): "Loading Failed"; read at the next event; kept when a later read fails |
| TBV-DT-03 | view/cases | DT | two reads at once, the newer answered first: the older one's list never replaces it |
| TBV-ST-03 | view/cases | ST | Back, or the tab closed, during a read: nothing listens or reads any more, the late answer changes nothing |
| TBV-EP-01 | view/cases | EP | a page without DSH's `remote`: one read when Settings opens, as before |

Not covered: the end of the minute itself (the DSH child has no clock a case can move).

## Wake prompt optimization (the lead's requirements of 2026-12-08; design docs/design/wake-prompt-optimization §8.2–§8.6)

The board wake is fishball-shared's wake notice. The old fixed per-status instruction sentences (C §5's verbatim
entry texts, the procedure steps' instructions, the reopen wake's "You may also mark it dropped.") are gone, so the rows
that used them as markers now tell an entry by its head's status (`WAKE_ENTRY.has`), unattended in_progress work by having
no session line and offering the start of its task session (`WAKE_ENTRY.unattended`), attached work by its session line, and a step
entry by its head, session, step and "Why:" lines and the tools its options name (`PARALLEL.optionTools`). The heading
oracle now ends "…need(s) you;" (the headline goes on with the streak); the entry head is matched up to its status.

| id | file | technique | case |
|---|---|---|---|
| TBWN-UC-01 | wake-notice | UC | one stop, two in_progress tasks (no session / idle session), one notice grouped (the owner's mixed presentation, 2026-12-15): one heading "Task board: 2 tasks need your follow-up.", Why now, Clears when (follow-up after completed turns, less often after one that ends without acting (FIX-WAKELOOP), no 30 s wording), quiet exit (blocked; ending the turn changes nothing), once each; no numbered entries; each entry: head, age in status (5m), no count on a first wake, "unprocessed for 0s", Why, lettered options with every allowed move, the start of its task session / the idle session |
| TBWN-DT-01 | wake-notice | DT | one task alone keeps its unchanged notice (no tally): unlocked blocked task: options = the table's blocked targets, never watching; fired watch: the fire is its one sentence, then its follow-up entry names the watch, its moves and the start of its task session |
| TBWN-EP-01 | wake-notice | EP | a hostile title is JSON-quoted and never starts a line |
| TBWN-ST-01 | wake-notice | ST | streak {since, count} per admitted wake: 1, 2 (alone: no tally shown), (restart) 3 with since kept; grouped with a second task: "woken 3×; unprocessed for 1m" beside its own first (no count, 0s); no longer due → removed; due again → 1 |
| TB-OWNER-DELIVERY-01 | owner-action-delivery | ST | (updated) the owner instruction's second wake (its first repeat) carries "repeat 1" |
| TBPF-ST-03 | procedure-flow | UC | (updated) the completed procedure's wake entry has a Why line and an option filing the review (awaiting_review), no fixed sentence |
| TBO-BVA-13 / TBO-ST-12 (assertOneReopenWake) | owner-reopen, owner-action-delivery | EP | (updated) the reopen entry's options name the start of its task session, watching and dropped, never awaiting_review |

## The restart board refusal (the lead's requirements of 2026-12-22, R2–R4)

After a restart main's conversation kept saying "The task board belongs to Fishball.": main's id is known only after the
board's main setup, and no later frame named it. The board now follows `manager.onSessionChange`. The real restart is
fishball-core's restart-board-frame-system.

| id | file | technique | case |
|---|---|---|---|
| RBR-ST-01 | main-session-change | ST | main's id absent → known, known → absent → another: after each change the page topic and the fallback event stream both get a fresh frame naming it (both ids of the topic's frame); no board write |
| RBR-ST-02 | main-session-change | ST | core gone, row disposed, core replaced: the old core keeps no listener and its later change reaches no reader; the replacement's does |
| RBR-EP-01 | main-session-change | EP | a core without the member: bound once, no warning, frames name main |
| RBR-V-ST-01 | view/feed-cases | ST | one tab and header entry, never remounted, over frames naming no main / main / another main: main (before core names it, across a clear), the session a clear makes main, another session: the board, else only the refusal note; the header entry never draws anything |

## Main-session appearance (the lead's requirements of 2026-12-21; design docs/design/main-session-appearance)

The board's theme colour is the one fishball-page publishes on `<html>` as `--fishball-theme` (the main session's accent).
The root's CSS binds `--fb-tb-theme: var(--fishball-theme)`; hover rules overlay `color-mix(in srgb, var(--fb-tb-theme,
#EC0A6E) 30%, …)` on the button's own background. Retired: the theme from the Default Project's drawing colour (root
`data-fishball-theme` and inline `--fb-tb-theme`) and the DeepSeek accent rule `[data-fishball-page-brand="deepseek"]`.
Rendered rows publish the theme inline on `<html>` in Chromium ([view/theme-readers.mjs](<view/theme-readers.mjs>) `publishTheme`).

| id | file | technique | case |
|---|---|---|---|
| MT-CSS-01 | main-theme | EP | the root's own rule declares `--fb-tb-theme: var(--fishball-theme)`, the only declaration of it |
| MT-CSS-02 | main-theme | EP | every use of the theme is the 30% color-mix with the #EC0A6E fallback, in :hover rules declaring no content/border/outline/box-shadow and no pseudo-element; the Project page avatar's hover mixes it into its background |
| MT-CSS-03 | main-theme | EP | every `--fb-tb-accent` is #EC0A6E; no page-brand / theme-attribute / DeepSeek rule in the sheets |
| MT-ROOT-DT-01 | main-theme | DT | Default drawn mint / drawn without colour / undrawn, main and a Project session: no root theme attribute or inline theme/accent property |
| MT-AVATAR-ST-01 (updated, D3) | main-theme | EP, BVA, ST | the same sequence on the header avatar, a coloured seat (Alpha violet) and a plain one (Kid): its hovered background-color is the theme mixed 30% into its resting background; no background-image at rest or on hover |
| MT-REST-EP-01 | main-theme | EP | a published theme (and the retired deepseek page brand) recolours nothing at rest on Home or a Project page; `--fb-tb-accent` stays #EC0A6E |
| MT-WAIT-ST-01 | main-theme | ST | light/dark: the page there without a look → the avatars hover with DSH's neutral grey, never magenta; the look published → its colour |
| MM-MAIN-ST-01 | main-theme | ST | light/dark × header (26px) / way back (14px): no page → the fish; waiting → an empty seat; three looks in turn → exactly the published tile of that mode; the page gone → the fish; one box throughout, no request |
| MM-PROJECT-EP-01 | main-theme | EP | light/dark × a coloured and a plain Project's own board: its icon in the header's seat, unchanged by main's look, never the fish |
| TBUI-ICON-THEME-DT-01 (rewritten) | tbui-project-icon | DT, ST | was the Default colour seed on the root; now no root theme attribute or inline property for any Default colour, live frames included |
| TBUI-ICON-HOVER-CSS-01 / -04 (rewritten, D3) | tbui-project-icon | EP | the generated sheets: `.fb-tb-project-avatar` :hover rules carry no background-image or gradient; the plain avatar mixes `color-mix(in srgb, var(--fb-tb-theme, #EC0A6E) 30%, <its resting background>)`, the coloured seat (`[data-fishball-icon-color]`) mixes into `var(--fb-tb-seat-surface)`; rendered (coloured and plain seat, a published custom theme while Default is drawn mint): only the avatar's background-color changes, to that mix |

## Empty-board next steps (the lead's requirements of 2026-12-22, SUG n; design docs/design/empty-board-suggestions)

Oracle values: [suggestions/names.mjs](<suggestions/names.mjs>). The world ([suggestions/world.mjs](<suggestions/world.mjs>)) counts
every session-less model request; a scripted answer cites a source by `{{type:title}}`, filled with the id the request gave it.
[suggestions/ext.mjs](<suggestions/ext.mjs>) tells of an archive change with DSH's own workspace events, which the fake core lacks.
TBQ-EP-02 (view/card-cases) now asserts that the empty board's fish and words are gone.

| id | file | technique | case |
|---|---|---|---|
| TBNS-ST-01 | suggestions-state | ST | a fresh empty board: none, no request |
| TBNS-DT-01 | suggestions-state | DT | each open status alone keeps the board non-empty; closing it: epoch + 1, loading |
| TBNS-DT-02 | suggestions-state | DT, ST | done, dropped, a memo and an unassigned session do not count; zero → zero starts nothing |
| TBNS-BVA-01 | suggestions-state | BVA | the one request comes 3000 ms after the board emptied; reads in both languages never ask |
| TBNS-ST-02, ST-03 | suggestions-state | ST | 1 → 0 → 1 → 0 asks once, for the last round; new work ends the round, aborts the request and drops its late answer |
| TBNS-ST-04, ST-09 | suggestions-state | ST | archiving the last open Project empties the board, by route or in DSH's list, read or unread; archived content is never sent; restoring aborts |
| TBNS-EP-01 | suggestions-state | EP | the source is {kind, id, project} for a task and a Project, {kind, id} for a memo, from the record, never from the model; no `name` |
| TBNS-G-EP-01, EP-02 | suggestions-guide | EP | main's guide has the quoted next step's bullet word for word, right before the quoted task's and Project's, task sessions on and off, empty and full board; Project and task sessions do not |
| TBNS-G-UC-01 | suggestions-guide | UC | en, zh: the source line the bullet shows, filled in, is what a press quotes for a task and a memo |
| TBNS-G-UC-02 | suggestions-guide | UC | en, zh: the source lines the quoted task's bullet shows, filled in, are what quoting a task and a Project puts under the title and the name |
| TBNS-G-ST-01 | suggestions-guide | ST | in a real DSH the guide and the start of main's request stay byte-identical after a suggestion and its quote |
| TBNS-DT-03, ST-05 | suggestions-state | DT, ST | a source edited, deleted, renamed, dropped or archived after / before the answer lands is withdrawn; none left reads none |
| TBNS-DT-04, EP-02 | suggestions-state | DT | not-manager (409) for any session but main and a Project's own; a Project session reads its own Project alone; 503 without a core |
| TBNS-UC-01 | suggestions-state | UC | revision, tasks, sessions, main's log, prompt and notices untouched; the record in no other view |
| TBNS-RS-01..03 | suggestions-restart | ST | a waiting round asks once after a restart (DSH's default model while main has no Agent); one in flight reads failed; ready, failed and none are kept |
| TBNS-ST-06, ST-07 | suggestions-restart | ST | a board saved without the record, empty and open; a failing write sends no request |
| TBNS-DT-05 | suggestions-model | DT | no done task and no memo: none without a request; one memo is enough |
| TBNS-ST-08 | suggestions-model | ST | each title in its own source's language, one language named only for a source without any: latest page, else DSH's setting, else English; a switch asks nothing and changes no title |
| TBNS-EP-17 | suggestions-model | EP | en, zh page: a Chinese task, an English memo and a Chinese Project are sent in their own words; titles in both languages come back unchanged, one request |
| TBNS-UC-02, EP-03 | suggestions-model | UC, EP | the request's shape, sources and order; hostile text stays data |
| TBNS-BVA-02 | suggestions-model | BVA | exactly 4096 bytes / one more / one huge memo: whole sources only |
| TBNS-DT-06, EP-04 | suggestions-model | DT, EP | main's current route; anthropic none, unlisted or unknown failed, without a request; an error and a rate limit failed after one |
| TBNS-BVA-03 | suggestions-model | BVA | the request's own 120 s deadline (the step judge keeps 30 s): waited for past 30 s and at 118 s, an answer then is shown; at 120 s failed, aborted, never asked again, a late answer dropped (two boards wait side by side in real time) |
| TBNS-EP-05, EP-06 | suggestions-model | EP, BVA | items kept or dropped (1 / 120 / 121 code points, …); the JSON structure and its fence |
| TBNS-V-EP-01, UC-01, UC-02 | suggestions-view | EP, UC | the section's texts and place, the suggestion buttons (en, zh), the read |
| TBNS-V-DT-01, ST-01 | suggestions-view | DT, ST | on main's unfiltered Default Home with all four counts 0 and on the root of a Project session's own board, not on a page browsed there; work appearing |
| TBNS-P-UC-01 | suggestions-project | UC | a Project's round: its own and its sub-Projects' briefs, done tasks and report alone, one request after 3 s, kept over a restart |
| TBNS-P-ST-01..03 | suggestions-project | ST | work in a sub-Project ends the round; no stored record: asked only when its own page reads; one task emptying three boards: three requests, one at a time |
| TBNS-P-EP-01, EP-02 | suggestions-project | EP | nothing finished: none, never asked; archived: active, never asked |
| TBNS-P-V-UC-01, ST-01, ST-02 | suggestions-project | UC, ST | the section on a Project's own board above sub-Projects and tasks; gone while a task is open in it or below; a press quotes the words alone |
| TBNS-V-ST-02, ST-03, DT-02, EP-02 | suggestions-view | ST, DT | a press reads again, then quotes once as two plain lines, for each kind of source; not verified, refused or overtaken by work: nothing inserted |
| TBNS-V-EP-04 | suggestions-view | EP | C: the accessible name says the source and what a press does (en, zh); drawn stay source, title, icon |
| TBQ-DT-01 | view/quote-cases | DT | the sent chip: the board's user-text rule claims only the quotes the board makes and draws their words alone, the source on hover; every other quote stays DSH's |
| TBNS-V-EP-06, TBQ-EP-01 | suggestions-view, view/quote-cases | EP | bidi, zero-width, operator and tag characters and variation selectors are left out of a quoted step, task and Project, until nothing more goes; emoji, keycaps, flags, Han and Mongolian forms, Persian, Hindi, Sinhala and Bengali keep the joiners they need |
| NAME-UNSEEN-BVA-01 | project-name-unseen | BVA | a run of 20000 selectors is cleaned within 2 s, after a letter that keeps none and one that keeps one |
| NAME-UNSEEN-EP-03, DT-01, PS1-RENAME-EP-01 | project-name-unseen, ps1-owner-routes | EP, DT | a name that shows nothing is refused and says so; a name that looks like a sibling's is taken; the owner's rename leaves unseen characters out, so Khmer, Thai and Burmese names with break marks work |
| BRIEF-LINE-ST-01 | project-look-first | ST | a brief keeps the line above the owner's words; one stored before that is sent again with the old line |
| INDEX-GOAL-BVA-01 | project-look-first | BVA | main's read has each Project's goal, 120 code points whole, 121 shortened; the page's board view has none |
| NAME-UNSEEN-EP-01, EP-02, UC-01 | project-name-unseen | EP, UC | such a name is refused on create and rename, nothing written; an existing Project with one loads, is read by name, takes tasks and children |
| TBNS-V-EP-05 | suggestions-view | EP, BVA | quotes, braces, HTML, Markdown, a forged source line, line breaks in a name, 120 code points: always two lines, the step's words exactly, the board's own id last |
| TBNS-V-EP-03, BVA-01 | suggestions-view | EP, BVA | rendered: hover tint, focus ring, contrast in both themes; a 120-character title at 360 / 320 px |
| TBNS-EP-07, EP-10 | suggestions-answer | EP | R1: 128 KiB of blanks behind a fence, backticks or one character: failed, the thread held < 500 ms (in a worker the test can stop; one in a real DSH) |
| TBNS-BVA-04 | suggestions-answer | BVA | R1: a valid answer of 16384 UTF-16 units is used, one of 16385 failed (blanks, a dropped item, three-byte characters) |
| TBNS-EP-08, EP-09 | suggestions-answer | EP | R1: the same picks bare and in every fence and blank; half fences, text outside, another tag, two blocks: failed |
| TBNS-ST-10, ST-11 | suggestions-model-read | ST | R2: main's model throwing: failed, never asked; the next round is normal (mocked clock, real DSH) |
| TBNS-ST-12..14, EP-14 | suggestions-archive | ST, EP | R3: the archive unreadable: pending, hidden, no polling; Cordis' registry event continues it with one request, however many events (updated, B: each starts the wait again); no matter without a Project session |
| TBNS-DT-07 | suggestions-archive | DT | R3 (updated, B: Default no longer waits for the archive): work opened meanwhile in Default / a visible Project has ended the round once the archive is readable, in an archived Project it does not |
| TBNS-DT-08 | suggestions-archive | DT | B: archive unreadable, a round waiting / in flight / answered × work in Default / a Project without a session / its child: ended at once, aborted; closed: the next epoch, held, then one request and only the new answer |
| TBNS-DT-09 | suggestions-archive | DT | B: the same rounds × work in or under a Project with a session × it turns out shown / archived: nothing decided until the archive is readable |
| TBNS-DT-10 | suggestions-archive | DT | B: no open task anywhere empties the board without the archive; several emptyings ask once, for the last |
| TBNS-BVA-05 | suggestions-archive | BVA | B: the registry announced during a wait starts it again (at 2000 / 2999 ms, unreadable for a part); another service does not |
| TBNS-ST-15, ST-16 | suggestions-archive | ST | D: the round gone when its running record is durable (unloaded during that write; open work turned visible during the wait): nothing sent; unloading aborts a request in flight |
| TBNS-RS-04, RS-05 | suggestions-archive | ST | R3: a restart with a pending round and an unreadable archive (mocked clock, real DSH) |
| TBNS-EP-11, EP-12 | suggestions-title | EP | R4: invisible-only titles and any bidi control are dropped alone |
| TBNS-EP-13 | suggestions-title | EP | A, R4: flags, joined and toned emoji, keycaps, Persian, Indic scripts with joiners, Thai, Arabic, Hebrew, CJK are kept as written |
| TBNS-EP-15 | suggestions-title | EP | A: tag characters, invisible characters, misplaced selectors and joiners, private-use characters and lone surrogates inside a readable title drop it |
| TBNS-EP-16 | suggestions-title | EP | A: any run of spaces is stored as one ordinary space |

The R rows are the independent review's findings (the lead, 2026-12-22), A to D the next round's (2026-12-23). TBNS-V-DT-02's
"another round" now has an item at the pressed index, so only the epoch tells it apart. [suggestions/unit.mjs](<suggestions/unit.mjs>) runs the
real store and createSuggestions on a mocked clock, below the host.

Not covered: a main session and DSH both without any model choice (DSH always has a default), an archive that
turns readable without Cordis telling, an archive change during the disk write of the running record itself (the contract looks at the
durable record; the round then ends at the next reconcile and its answer is dropped), and native Enter / Space activation (the scripted page has none; the button is native).

## Look before creating a Project (the owner, 2026-12-23)

On dev-1 a new Project's session took the owner's whole request in its brief as its own order and copied a Project main had just made.
These rows pin what each role sees and is told; whether a model obeys only a real model shows.

| id | file | technique | case |
|---|---|---|---|
| LOOK-FIRST-EP-01 | project-look-first | EP | main reads every Project with parent, path and archived; a Project session only its own subtree |
| LOOK-FIRST-EP-02 | project-look-first | EP | main's guide and create tool: look first under any parent, use what fits, archived ones are not there and leave their name free, a separate one only when clearly wanted |
| LOOK-FIRST-EP-03 | project-look-first | EP | a Project session: only its own part, the brief's owner words are background; it opens sub-Projects under its own, and no text says that only main creates Projects |
| LOOK-FIRST-EP-04 | project-look-first | EP | the brief marks the owner's words as background already acted on, the words unchanged after it; no words, no line |
| LOOK-FIRST-EP-05, EP-06 | project-look-first | EP | one request once: main puts all of it in the brief and sends only something new; a Project session reads its board first and repeats nothing, finished work too, unless clearly told |
| LOOK-FIRST-EP-07 | project-look-first | EP | a Project session's guide on a quoted task or Project: its last line's id names it, its text is data, alone it is no go-ahead |
| LOOK-FIRST-DT-01 | project-look-first | DT | `next` of create and start: the brief handed over (created, a retry, an old Project given one) → it starts now; nothing sent (running, finished, had the brief, a create replayed after that) → says so and names the message tool; failed → none |
| LOOK-FIRST-EP-08 | project-look-first | EP | new work for a sub-Project that already exists is added by its parent and moved there |
| LOOK-FIRST-EP-09 | project-look-first | EP | when a theme gets its own Project: one rule word for word, each role with its own action, in main's create tool and a Project session's guide and tool, there right after the line that its Project is already the one for its own theme (never told to main); an explicit owner request; both add tools say to check it; no older rule in any text; task sessions on and off |

## A Project session opens sub-Projects (the owner, 2027-01-01; DESIGN §49)

On 2026-12-22 new sessions repeated the request their briefs quote and made 39 Projects in 12 minutes: these rows pin that the board, not the
wording, holds the limit. The same chain with the real core, and what counts as the owner having spoken: core's project/project-sub-open (SUB-REAL-*).

| id | file | technique | case |
|---|---|---|---|
| SUB-OPEN-DT-01, BVA-01, ST-01 | project-sub-open | DT, BVA, ST | asked by the owner in this turn: 0, 1, 2 tasks open; nobody asked: 0 and 1 refused project-needs-tasks {needed, count, hint} with nothing written, 2 and 3 open, without a card; the owner's words hold for their own turn only |
| SUB-OPEN-DT-02 | project-sub-open | DT | blocked and awaiting-review tasks count, a watching one goes along and does not |
| SUB-OPEN-EP-01 | project-sub-open | EP | one thing wrong x asked or not: closed, foreign, missing, repeated tasks, no list, unknown keys, parent_project_id, name, icon, blank brief: own code, no task moved |
| SUB-TURN-ST-01, DT-01 | project-sub-open | ST, DT | nothing by itself in the first turn, nor after one that failed or was stopped; the owner's word in that turn opens |
| SUB-CHAIN-ST-01, ST-02, EG-01 | project-sub-open | ST, EG | the chain of 2026-12-22 by other names, at once and with tasks just added, for main's Project and for one a session opened; two creates at once with the same tasks |
| SUB-MARK-ST-01, ST-02, ST-03, DT-01, EP-01 | project-sub-open | ST, DT, EP | tasks taken along count no more: below (0, 1, then two new ones), taken back, edited, moved, reopened, after a restart; those the owner asked for or moved one by one do; takenAlong is never shown |
| SUB-DEPTH-BVA-01 | project-sub-open | BVA | level 4 opens, level 5 is project-depth-limit, also when the owner asks |
| SUB-MOVE-ST-01 … ST-07 | project-sub-open | ST | one commit; sessions, work sessions and requests stay; who is told; a watch is paused; a manager's stop lands first; a replay; a start that fails; a stop of Fishball between commit and start |
| SUB-UNDO-DT-01, ST-01 … ST-04, EG-01, EP-01 | project-sub-open | DT, ST, EG, EP | archive with takeTasks by the parent's session and by main, idle and running: unfinished tasks of the whole branch come back first and go on, finished ones stay, no card; archived before, refused without takeTasks (project-open-work) and then archived with it, core refuses, twice at once; not the parent, takeTasks no boolean |
| SUB-UNDO-ST-05 … ST-07 | project-sub-open | ST | taskIds is exactly what moved; one below whose session never started gives its tasks back too; never started itself: tasks back, `archived: false`, it stays empty, a second call moves nothing; a start of it, or below it, under way: project-session-unavailable and nothing moved |
| SUB-UNDO-EG-02, EG-03 | project-sub-open | EG | its session, or the one below, adds a task while it is taken back: before the write it comes along and is in taskIds, after it project-archived; none stays behind in the archive |
| SUB-CALLER-EP-01 … EP-04, ST-01 | project-sub-open | EP, ST | an archived Project, a replaced session, another Agent, other actions; main's create takes no taskIds |
| SUB-WORD-EP-01 | project-sub-open | EP | the guide and the tool each say the whole rule; nothing says only main creates; task sessions on and off |

## A Project is archived only when nothing is open in it or below it (the owner, 2027-01-01; DESIGN §42.1 item 4)

One rule for the page and for every session; it replaces that any Project could be archived (2026-12-24) and the owner's card for it.

| id | file | technique | case |
|---|---|---|---|
| OPEN-RULE-DT-01 | project-archive-open | DT, EP | the owner's route and the parent's session, main included × one open task: in progress, blocked, awaiting review, watching; in a sub-Project, two levels down, in one whose session never started: project-open-work {reason, count, tasks, hint} with nothing written, archived, stopped, told or asked; once it is closed it is archived |
| OPEN-RULE-DT-02, DT-03, EP-01 | project-archive-open | DT, EP | closed tasks alone: archived; open ones of a sub-Project archived before, of the parent, a sibling or main do not count |
| OPEN-REFUSAL-BVA-01 | project-archive-open | BVA | 20 and 21 open tasks: the true count, 20 named |
| OPEN-RUNNING-DT-01, DT-02 | project-archive-open | DT | a session at work there or below: the parent's session waits (running, how many; an open task is told first), the owner does not |
| OPEN-RACE-ST-01 | project-archive-open | ST, EP | DSH is still archiving: every way to bring an open task in is refused project-archived, other Projects' writes go on; then it stands, or DSH refuses and the same calls work again |
| OPEN-RACE-EG-01 … EG-04 | project-archive-open | EG | a task whose write is in front of the archive's refuses it with DSH asked nothing; two archives at once; a call of the cut turn that lands after the archive, adding a task or taking a sub-Project back |
| OPEN-DSH-ST-01 | project-archive-open | ST | DSH's own sidebar asks nobody: it stands, its own tasks rest, the parent is told how many are unfinished, the restore tells each once |
| OPEN-150-ST-01, ST-02 | project-archive-open | ST | a board of 1.5.0 with the owner still asked: the request is gone after the start, no card, the session that asked (main for a Home Project) is told once over restarts; nobody for a Project archived meanwhile |
| OPEN-150-ST-03, ST-04, DT-01 | project-archive-open | ST, DT | archived on 1.5.0 with open tasks: at rest, restored with what went along, each told once; a sub-Project that stays archived counts neither for the Project restored alone nor for one above |
| RECLAIM-OPEN-DT | project-reclaim | DT | refused, then archived once its tasks are closed, with the final status; a watching task counts |
| TBUI-ARCHIVE-OPEN-DT, ST | tbui-archive-legacy | DT, ST | the page, both languages: the dialog's one sentence with the count over the sub-Projects that are not archived, Archive disabled meanwhile; a task opened after it was drawn: the route's refusal as that same sentence, without code or hint |

## A sub-Project is restored only once no Project above it is archived (the owner, 2027-01-01; DESIGN §42.1 item 4)

It replaces that one could be restored alone (2026-12-24).

| id | file | technique | case |
|---|---|---|---|
| ABOVE-RULE-DT-01, DT-02 | project-above-archived | DT | archived along with its parent, before it, two levels down, alone under one that DSH's sidebar archived, or active there: project-above-archived {above: {id, name}, hint} names the highest archived one, nothing written, core not asked |
| ABOVE-RULE-EP-01 | project-above-archived | EP | an archived sibling or Project below does not count |
| ABOVE-BACK-ST-01, ST-02 | project-above-archived | ST | the restore of the one above brings back what was archived along with it, not one that went before; level by level from the top, over a restart |
| ABOVE-RACE-EG-01, EG-02 | project-above-archived | EG | while the one above is being archived the restore is refused; while one below is being restored the archive is, for the page and for the parent's session |
| ABOVE-DSH-ST-01, ABOVE-150-ST-01 | project-above-archived | ST | restored alone in DSH's own sidebar, or stored so by 1.5.0: it stays at work as it is; archived again, it waits for the one above |
| TBUI-ABOVE-DT, ST | tbui-archive-legacy | DT, ST | the page, both languages: the one sentence with the name of the highest, Unarchive and the instruction disabled, Delete not; the route's refusal as that same sentence, without code or hint |

## What rests in the archive, and how it comes back (the owner, 2026-12-24 … 2027-01-01; DESIGN §42.1 item 4)

Open tasks are in an archived Project only after an archive in DSH's own sidebar (that Project alone) or on a board 1.5.0 left (its
sub-Projects along): project-archive/world.mjs makes both (`natively`, `leftBy150`), and the page's own archive over a `finished` board.

| id | file | technique | case |
|---|---|---|---|
| ARCHIVE-TASK-DT | project-archive-any | DT | DSH's sidebar / 1.5.0 × 13 kinds of open task (at work, a message unread, in review, sent back, blocked on a time, a task or the owner, watching, its own watch, stopped twice over, no session): the status stays, nothing reaches it, nobody hears of it; restored it is told once or nothing and gets what was held; the sidebar's archive stops its session and work sessions |
| ARCHIVE-WATCH-ST | project-archive-any | ST | cut in its turn, a task whose own watch runs is told once, one that only waits for it is not; both ways, also over a restart |
| ARCHIVE-STOP-EP | project-archive-any | EP | a stop that hangs, throws or cannot be sent: the session above is told all the same and the task rests |
| ARCHIVE-WORK-ST, START-ST | project-archive-any | ST | no work session is started, attached or ordered there; a start under way is stopped once its session is there; one a restart finds waits for the restore |
| ARCHIVE-ALONG-ST, RESTART-ST, SESSION-DT | project-archive-any | ST, DT | one core call, the selected one last; what went along comes back, not what was archived before, one that DSH's sidebar restored first stays; the same of 1.5.0's with their tasks told once, over restarts; a Project session cut in its turn goes on once |
| ARCHIVED-UNSEEN-*, FIELD-*, START-EP-01 | archived-unseen | DT, EP, ST | for every board tool an archived Project and what is below it is as one that never was, archived either way; the page keeps it |
| ARCHIVED-CAP-BVA-01, NAME-ST-01, BVA-01, EP-01 | archived-unseen | BVA, ST, EP | its open tasks are left out of the cap; its name is free, and the restored one gets a number |
| DELETE-ARCHIVED-DT-01, DT-02, ST-01, ST-02, OPEN-DT-01 | archived-delete | DT, ST | an archived Project with open tasks is deleted: no session is told, its tasks are the page's alone until reopened; a wait for one ends |
| ARCHIVE-TOLD-EP-01 … EP-04, ST-01 | archive-told | EP, ST | the page, the parent's tool, DSH's sidebar: the session above alone is told, once, with the sub-Projects' finished tasks; the sidebar counts that Project's own unfinished ones |
| PS1-ARCHIVE-INFLIGHT-*, ICONSTART-ST-01 … ST-04 | ps1/ps1-archive-inflight | DT, ST | no start while core archives or restores; during a start's icon write: archived in DSH's sidebar, an archive that waits for that write and then succeeds or fails, one refused for an open task (the start goes on), a deletion |

Kept sessions (the owner, 2026-12-30; fishball-taskboard.md §3.1): a step's end stops its sessions and keeps them on the task.

| id | file | technique | case |
|---|---|---|---|
| KS-DT-01 | kept-sessions | DT | each end of a step (handed in, skipped by the owner, redo, Approve, the judge's done and redo) x stop refused or thrown: unstopped, kept, one non-waking notice; redone, the step is the session's again once it stands still |
| KS-ST-01 | kept-sessions | ST | nothing is told when every stop worked; a change of the task meanwhile does not keep a step that was handed in from ending, and a redo with a version it passed is refused stale with the session still on its step |
| KS-UC-01 | kept-sessions | UC | Develop, Test fails, the task's session has Develop redone: the board gives it to the old session, the retest to a new one; Accept releases all three, Reopen starts empty |
| KS-DT-02, DT-03, ST-02 | kept-sessions | DT, ST | a kept session running, waiting or offline: shown as it is, counted idle by wakes, the status, submit, step review, Approve and Accept |
| KS-DT-04, ST-03, ST-04 | kept-sessions | DT, ST | workSession on a kept session: what writes nothing, an order that would give it a step is STEP_BY_BOARD; attach, a race for one step, rework after the last step; a stopped task, whose redone step it gets after the resume |
| KS-DT-05 | kept-sessions | DT | a late judge verdict of the session's earlier run never applies, and the board goes on with what stands |
| KS-DT-06 | kept-sessions | DT | Fishball's drop, the owner's Drop and a Project deletion release kept sessions too; offline ones do not stop the close |
| KS-BVA-01, ST-05 | kept-sessions | BVA, ST | room at 89 / 90 / 91 / 99 / 100 listed sessions: how many leave, their order, which never do; ended before released |
| KS-RS-01, RS-02 | kept-sessions | ST | a restart at every commit from a step's hand-in to its end and of a whole-task close |
| KS-RS-03 | kept-sessions | ST | a restart whose DSH connects only later: the recovered close waits for it, then stops and releases |
| TBA-V-ST-06 | view (owner-action-cases) | EP | a step's Approve names the sessions it could not stop, en and zh |

Task worktrees (the owner, 2026-12-31 and 2027-01-01; fishball-core's DESIGN §47): the board keeps a task's Git worktrees and ends them when it closes; finished work is merged only when its manager orders it, and a task that waits for it goes on then. A work session belongs to its task for good.

| id | file | technique | case |
|---|---|---|---|
| TREE-ST-01 | task-worktrees | ST | a start's attach keeps one per task and repository, the card shows them |
| TREE-DT-01 | task-worktrees | DT, ST | who closed the task x the target's answer: never a merge; only after the releases, once, on its own target; what stays, unmerged, and what goes |
| TREE-DT-02 | task-worktrees | DT | kept with a reason wakes the manager once, and the entry stays |
| TREE-DT-03 | task-worktrees | DT | files that Git ignores keep the worktree: one line in the record, one wake for the manager |
| TREE-ST-02, ST-03 | task-worktrees | ST | the target away, a restart, another address; unmerged work is never asked about again |
| TREE-BVA-01, BVA-02 | task-worktrees | BVA | a call without an answer is tried three times in all |
| TREE-ST-04, ST-05, ST-06 | task-worktrees | ST | reopened while the worktree is being ended, or with unmerged work; done, then dropped |
| TREE-BVA-03, BVA-04 | task-worktrees | BVA | the cap of closed tasks; the snapshots' 20 unmerged tasks |
| TREE-UI-01, UI-02 | task-worktrees | EP, ST | the one line on a finished task's card, en and zh, and on no other |
| TREE-EP-02 | task-worktrees | EP | stored boards without, with and with broken records |
| MERGE-DT-01, ST-01, ST-02 | task-worktrees-merge | DT, ST | the manager's order x the target's answer; two repositories; the target away |
| MERGE-DT-02 | task-worktrees-merge | DT | what the order is refused for |
| WAIT-ST-01, ST-02 | task-worktrees-merge | ST, EP | a task, a step and another Project's task that wait for unmerged work: its own manager is asked; after the merge, or without it |
| WAIT-ST-03, ST-04, ST-05 | task-worktrees-merge | ST | a restart; a later waiter; the awaited one reopened, then dropped |
| WAIT-DT-01, DT-02, DT-03 | task-worktrees-merge | DT | failed merges; several awaited tasks; what go_without_merge is refused for |
| WAIT-EP-01 | task-worktrees-merge | EP | the live snapshots of both sides |
| LOCK-EP-01, ST-01 | task-worktrees-lock | EP, ST | no manager has or reads of a tool to attach or detach; a moved task keeps its sessions and worktrees |

Merge requests (the owner, 2026-12-31 and 2027-01-01; fishball-core's DESIGN §46.5, §47, §48): a merge that somebody has to settle, for a task that waits for finished unmerged work or for a merge step that did not go through, is an open request of that task.

| id | file | technique | case |
|---|---|---|---|
| MREQ-EP-01 | merge-requests | EP | a waiting task, a waiting step, another Project's task, a failed merge step: what is asked, of whom, who lists it, never the task's own session |
| MREQ-ST-01 | merge-requests | ST, BVA | three tellings at each level, however the holder's turns end; then the owner's card, and no more writes or wakes |
| MREQ-ST-02, ST-03 | merge-requests | ST | over a restart; while the board is paused or the Project archived |
| MREQ-ST-04, ST-09, ST-10 | merge-requests | ST | several awaited tasks; two that wait for one; beside a stillness |
| MREQ-DT-01, ST-08 | merge-requests | DT, ST | what settles it, queued, read, or as the owner's card |
| MREQ-DT-02 | merge-requests | DT | who may merge, go on without, try again: before, while and after holding it |
| MREQ-ST-05 | merge-requests | ST | a conflict that another task resolves: the merge step is tried again by itself |
| MREQ-DT-03, DT-04 | merge-requests | DT, EP | escalate at each level; the card's options, en and zh |
| MREQ-DT-05, DT-06 | merge-requests | DT | each answer on the card x the merge's outcome; only the work it named |
| MREQ-BVA-01 | merge-requests | BVA | the chosen merge without an answer: three times, 30 seconds apart, on a quiet and on a busy board |
| MREQ-ST-06, ST-07 | merge-requests | ST | the DSH away, a restart or a reopen between the answer and the merge |
| MREQ-ST-11 | merge-requests | ST | the target's late answer is the last event: what follows from it happens at once |
| MREQ-ST-12 | merge-requests | ST, DT | the merge card answered while the card about leaving the step out is open too: Merge Again (merged, failed again) and their own words, both cards are gone |

Steps after the acceptance (the owner, 2027-01-01; fishball-core's DESIGN §48): a procedure's `after`, its merge step that the board runs, and the end of such a task.

| id | file | technique | case |
|---|---|---|---|
| AFTER-BVA-01, DT-01 | after-acceptance | BVA, DT | what stages and after may hold, together and a merge step alone; create, update, the owner's route and inline, each refusal by field |
| AFTER-ST-01 | after-acceptance | ST | the task's view at each point: stage, complete, reviewAt, accepted |
| AFTER-DT-02 | after-acceptance | DT | accepted by the owner, by its manager or by its pass: nothing ends, who is woken and who only reads a note |
| AFTER-ST-02, EP-01, EP-02 | after-acceptance | ST, EP | an ordinary step behind the review; a procedure of after alone; control without after |
| AFTER-ST-03 | after-acceptance | ST | a result taken off the owner's card, the next accepted by them while steps follow: nothing keeps later results with them |
| MSTEP-DT-01, DT-02, ST-01, ST-02 | after-acceptance | DT, ST | the merge's answer; no, one or two worktrees; blocked, redone, skipped |
| MSTEP-ST-03, BVA-01, DT-03, ST-04, ST-05 | after-acceptance | ST, BVA, DT | the target away, silent three times, a work session still at work, the task stopped, skipped on the way |
| MSTEP-ST-06 | after-acceptance | ST | merged while the owner is asked to leave the step out: the step is done and the card over |
| MSTEP-DT-04 | after-acceptance | DT | who may touch a merge step x how it stands |
| END-ST-01, ST-02, ST-03 | after-acceptance | ST | done after the task session's turn; a merge as the last step; what a later step changed stays unmerged |
| END-ST-04, ST-05 | after-acceptance | ST | a restart before the merge and before the end; dropped at the merge |
| KEEP-DT-01, DT-02, ST-01 | after-acceptance | DT, ST | redo and revise on both sides of the acceptance; a reopen takes it back |
| PAGE-EP-01, DT-01, DT-02, ST-01, BVA-01 | after-acceptance-page | EP, DT, ST, BVA | the editor: order, moves past the review, Add Merge, 20 stages, what it saves and marks |
| PAGE-EP-02 | after-acceptance-page | EP | the card: Accepted, and a merge that failed, en and zh |
