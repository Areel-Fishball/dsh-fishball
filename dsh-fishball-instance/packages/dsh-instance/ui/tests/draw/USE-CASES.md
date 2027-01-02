# U-DRAW: use cases and derived tables

What Fishball's sidebar entry in the main DSH draws, and what its host half answers. `draw.test.mjs`
registers the rows of the case files below; a row's name starts with its id.

**Seams.** Real: the SDK's Cordis; the row's host half (`ui/index.js`: routes, stream, state, tools);
its browser half, run in a `node:vm` page. Fake: the instance's locator `dshInstanceChild` (`world.mjs`
`createChild`; Fishball's calls go through its `serveUi`, its page and name through `exposure()`),
`appReady`, DSH's `connection.fetch` (the page's `fetch` and `EventSource` are answered from it) and the
client services `slots`, `locale`, `pluginNavigation` and `layout`. React is the hook shim of
dsh-test-support. No child DSH, no DSH home, no network.

## Use cases (cases.mjs)

| Id | What it checks |
| --- | --- |
| UDRAW-UC-01 | Open the window: a frame at the one-time URL admit answered, `opened` once. A1: the page host is not loopback → the 127.0.0.1 text, no frame. A2: Fishball is not ready → its state and a Retry link to the instance's page |
| UDRAW-UC-04 | A notify call → the prompt with plain text and a count, the fish lit; important; a newer one replaces the text; a click or an open clears it |
| UDRAW-UC-05 | A signal call → the light; important also moves the fish; opening ends both |
| UDRAW-UC-06 | Each of Fishball's four tools is answered; an unknown name is refused; the row switched off → refused, the light and the notice reset |
| UDRAW-UC-08 | No instance → one `instance-missing` warning, the hint in the window |
| UDRAW-EP-01, EP-02 | The locator absent, usable, of another `apiVersion`, switched off: what the routes answer and what the browser registers |
| UDRAW-EP-05 | Markup in a notice is shown as text |
| UDRAW-EP-06, EP-07 | The page host; surfaces that must not exist |
| UDRAW-BVA-02, BVA-03, BVA-05 | The notice count; one warning per activation; `opened` per mount |
| UDRAW-DT-01 | The fish by `light` (nothing, signal, important, notify, important notify) |
| UDRAW-ST-03, ST-04, ST-05 | The prompt; the row or the instance switched off and on; the window follows the child to ready |

## The other draw files

| File | Ids | What it checks |
| --- | --- | --- |
| polish-cases.mjs | UIPD-DRAW-* | the hint, each not-ready state, the header's glyph and tag, the prompt's place, en and zh |
| cui-cases.mjs | RFC-UI06, RFC-UI07 | `opened` waits for the attention chunk; the prompt follows the fish and stops listening when it goes |
| visibility-cases.mjs, stream-cases.mjs | UDRAW-VIS, UDRAW-STREAM | one stream per visible page, none while hidden, the newest state after each return |
| checking-cases.mjs, frame-ready-cases.mjs | UDRAW-CHECK, R3B-07 and the frame-ready rows | Refresh, language switches, an outage; the frame is shown once its page says it is ready |
| hosted-page-cases.mjs | HOSTED-PAGE-* | `hosted.url` (Fishball's Quick access URL) is framed on any page name, else the admission; followed live |
| hosted-name-cases.mjs | HOSTED-ROW-NAME-*, WIN-DRAW-ST-02 | `hosted.name` names the row and the window; without one "Fishball" |
| open-window-cases.mjs | OPEN-WINDOW | Open in New Window: only on a framed URL |
| icon-cases.mjs, drawn-icon.test.mjs | ICON-DRAW-*, ICON-* | an older Fishball's drawing; the whitelist the browser checks again |
| look-draw.test.mjs, look-first-cases.mjs | LOOK-DRAW-*, LOOK-FIRST-* | the look's tile, tampered snapshots, and the empty seat before the first snapshot |
| pg-origin-frame-policy.test.mjs | see the file | the frame's origin and policy |

The look in a real browser is `../layout/look-layout.test.mjs`; the host half alone is `../host/`.

## A restart under an open window (restart-cases.mjs, restart-recovery-cases.mjs; restart-window.mjs)

From the lead's requirements of 2026-12-22. The hosted child normally listens on a new port after each restart, and a page
whose document is hidden does not poll, so it can miss a whole restart and keep an iframe on the dead port under a tag that
says running. The locator's `generation()` names the launch that is ready now (null while none is, absent on an older locator); GET
`child/status` re-serves it as `generation`. The fake child (world.mjs `createChild`) starts a new launch at each change into
`ready`; `restart()` plays a whole restart. The page's timers, polls included, are virtual (frame-ready-cases.mjs `windowView`,
`polls`); a replaced iframe is told apart by its browsing context, as the hosted URL is the same before and after. Ids `RESTART-*`.

States of a page with a shown frame: *shown* –hidden→ *away* –shown→ *checking* (no fresh status answer yet) → *shown* (same
launch), *replacing* (another launch: admission, load, until the new frame's own frame-ready) or the child's not-ready state.
The tag says `ready` in *shown* only (never in *away* either, as the browser paints the hidden tree first on show; every hidden
period played by `away()` checks it, and that the hidden page sends no request), and while a frame of the window's first launch
loads (first open, Refresh, language): a page of any other launch needs its own frame-ready first (the lead, 2026-12-22, after
the code review). Until then it says exactly `loading`, or `failed` once that page could not be opened or did not load in time.
Each row asserts the exact state it settles in, besides that no commit on the way claimed `ready`.

| Id | Technique | Rows |
| --- | --- | --- |
| RESTART-ST-01 | ST, BVA (restarts), EP (address) | hidden –1 / 3 restarts→ shown, and a second round, for the one-time admission and for a hosted URL: a fresh iframe at the current address, one admit POST (none for the URL), concealed until its own frame-ready, then ready and steady; the same port (generation only); the first page not shown before the hide; a status read of the old launch in flight at the hide, shown again before its own time limit: one fresh read |
| RESTART-ST-02 | ST, BVA (time hidden) | no restart, hidden for no time and for 30 intervals: the same iframe in every commit, no admission, ready again (both addresses) |
| RESTART-TAG-01 | ST, EP (the first answer) | on show the status answer pending (both addresses), failing, never coming: not ready, the iframe stays, the could-not-check warning when unreadable; then ready. Unreadable first, the restart in the next answer: replaced once, never ready before its frame-ready |
| RESTART-TAG-02 | ST, BVA (deadline) | exactly loading while the replacement's admission is pending and while it loads (near-miss messages, 14999 ms), failed at the 15000 ms deadline, ready with its late frame-ready (both addresses); hidden again without a restart: the same replacement; with another restart: replaced again; ready only at the last one's frame-ready. The same however the restart was met: before the first page was ever shown, over an older locator that gained `generation()` with the restart (while hidden, and polled state by state), found starting on show, polled state by state, missed between two polls; and through Refresh and a language switch before the replacement loaded |
| RESTART-EP-01 | EP (state found on show) | starting, stopping, stopped, failed: its state, code and Retry link, no iframe; ready → one new frame. Stopping seen before the hide, ready on show: one new frame |
| RESTART-BVA-01 | BVA (cadence) | hidden for 60 intervals with a restart: no status and no admit request; on show one read at once, none at 999 ms, one at 1000 ms and per interval, never two in flight, also behind a slow answer; a window opened in a hidden page asks nothing before the first show |
| RESTART-ST-03 | ST | visible throughout: 30 steady polls change nothing (both addresses); a restart between two polls (other port, same port, hosted URL) is replaced at the next poll; a restart whose states the polls see gives one new frame (current and older locator); first open (also on a starting child), Refresh and language switch keep the tag ready, also Refresh after a recovery |
| RESTART-EP-02 | EP (the id is unknown) | an older locator: a restart while hidden changes nothing, no admission loop, ready again; the id null for a while, then the same id: the same iframe; null, then another id: replaced once |
| RESTART-EP-03 | EP | GET child/status: exactly `ok, status, target, generation`, the locator's id while ready, null in every other state and for an older locator, another id after each restart; no port, URL, ticket or entry key in the answer |

### A new launch's page that does not load (restart-recovery-cases.mjs)

From the lead's second round (2026-12-22, after the formal review: N1, N2, N3). A *replacement* is the page of any launch but
the window's first that has not sent its own frame-ready. How its admission ends, against any other page:

| Admission | A replacement | First open; Refresh or language switch of the launch already shown |
| --- | --- | --- |
| `hostname-refused` | the 127.0.0.1 text, `ready`, Refresh disabled | the same |
| lost: rejected, or no answer within 5000 ms | asked again 1000 ms later, `loading`; after 3 requests in all `failed`, the alert, Refresh enabled | one request, `ready`, the alert, Refresh enabled |
| any other answered refusal | final: `failed`, the alert, Refresh enabled | (as before) `ready`, the alert |
| admitted, no frame-ready within 15000 ms | `failed`, the recovery with Open again, Refresh enabled | `ready`, the recovery |
| admitted, frame-ready | `ready` | `ready` |

| Id | Technique | Rows |
| --- | --- | --- |
| RESTART-HOST-01 (N1) | DT, EP (page name, how the restart is met) | a tunnel name and 127.0.0.2, no hosted URL: hidden and shown without a restart; one and several hidden restarts, between two polls, seen state by state, each twice; the first admission lost and its retry refused |
| RESTART-LOST-01 (N2 a, b) | BVA (4999 / 5000 ms, 999 / 1000 ms, 1–3 losses), ST | rejected and unanswered × lost once, twice, every time; a visible page that met the restart between two polls or state by state; Refresh lost too (3 more by the same rule); given up, then another launch opens by itself |
| RESTART-LOST-02 (N2 c) | EP (code) | `not-ready`, `operation-failed`: one request; a refusal after a loss: two |
| RESTART-LOST-03 (N2 e) | ST | the retry due while hidden; the request in flight at the hide rejected, timed out, answered; hidden again and again (3 in all); another launch while hidden, before the retry is due (opened, lost too), with the old request still in flight; the child stopping before the retry is due |
| RESTART-LOST-04, RESTART-LATE-02 (N2 f) | DT | first open, Refresh, language switch, Refresh before the first page loaded, Refresh after a recovery × rejected, unanswered, 14999 / 15000 ms: one request, no retry, exactly ready |
| RESTART-LATE-01 (N2 d) | BVA, ST | both addresses × Refresh, Open again after the deadline; the deadline passing while hidden, then the late frame-ready |
| RESTART-KEEP-01 (N3) | DT (where × reload × which comes first) | after a hidden restart and between two polls, Refresh and language switch got the new launch's page before the status named it, frame-ready or status first: the same iframe in every commit, one admission; loaded but the status not fresh: not ready; a page of the old launch is still replaced, also when its answer comes late |
| RESTART-KEEP-02 (N3) | EP (no id) | an older locator; an answer that cannot name its launch; another restart during the admission: the current launch's page, at most one more admission, then 30 quiet polls |
| RESTART-EP-04 | EP | POST child/admit: exactly `ok, url, generation`, the id the status names; null when the launch changed or stopped during the admission, cannot be told, or the locator is older; nothing of the child's address or credentials outside the url; refusals as before |

Not decided by the requirements, so not asserted: the tag over an older locator while a frame loads after a restart whose states
the page saw; what the window draws in place of the old iframe while the replacement is admitted; an answered failure without a
JSON code (a proxy's own 502 page); at which moment within one interval after the show a waiting retry is sent.
