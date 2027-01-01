# Project self-drawn icon and colour (task t_c2c8b057)

Owner-approved design: branch `design/project-icon` @ 6c8460aef, `docs/design/project-icon/README.md`.
This file is the implementation contract shared by the taskboard, core, fishball-ui/fishball-page and dsh-instance's sidebar part (`dsh-instance-ui`; the connector before 1.5.0).

## Decisions (owner)
- Monochrome outline + four-colour palette: `blue | amber | violet | mint`. The owner may give a Project any of the eight colours of
  Fishball's own appearance (2026-12-31, "Palette"); a model still picks from the four.
- Replacing the icon without `color` keeps the existing colour; the first call without `color` stores no colour (no custom background).
- Picking a built-in icon from the board clears the self-drawn icon and its colour.
- Main's self-drawn icon is a candidate for the main session's appearance (core's Settings → General, `docs/design/main-session-appearance`):
  it shows only while the owner's chosen icon is the drawing (or, before the owner has saved a choice, while one exists).
- (2026-12-31, for 1.6.0) What main draws for itself is worn at once ("Worn at once"; before, a later drawing only updated the candidate).
  The theme colour stays. Every drawing is kept for the owner to pick again ("Saved icons"), and a Project's name, icon, colour and
  purpose are edited in one save ("Editing").

## Tool `set_project_icon({svg, color?, name?, redraw?, for?})`
- Mounted for main (pinned to `p_default`) and for each Project session (its trusted `identity.projectId`). Never for task sessions. No target-id argument.
- `name`: a short caption for the kept drawing, at most 40 characters; a longer one is shortened, not refused, and one that shows
  nothing is none. `redraw`: the id of the kept icon this drawing replaces, under the same id and, without a new `name`, the same
  name; an id that is not kept (any more) is as good as none.
- `for` (main only): `fishball`, the default, is main's own icon; `project` only keeps the drawing, for the owner to pick in that
  Project's form. It takes no `color` (`invalid_color`) and no `svg: null` (`invalid-input`, field `for`), and answers `{ok:true, id, next}`.
- `svg: null` (task t_1b0af88f) removes the drawing and its colour: the same clear as picking a built-in icon ("Clearing" below),
  so the stored built-in `icon` shows again and a drawing advances `iconRevision`; with no drawing stored it changes nothing.
  For main it goes back one step ("Worn at once"). Kept drawings stay kept.
  `color` must then be absent (`invalid_color`, `field` `color`): a colour is only ever stored with a drawing.
- Success: `{ok:true, id, projectId, revision, color}` (`id` names the kept drawing, absent for a clear; `color` is the stored key or
  null; `revision` 0 when never drawn), with `next` when main's icon was stored but core could not switch to it.
- Failure: `{ok:false, code, field}`; codes `invalid_svg`, `too_large`, `invalid_color`, `icons_full` (with a `hint`), `forbidden`, `write_failed`. The SVG text is never echoed; a refusal changes nothing and publishes nothing.
- Any other argument, a value that is not one of `for`'s, a `name` or `redraw` that is no string, and `for` from a Project session are
  refused with the board's shared argument-shape code `invalid-input` (`field` = that argument), as every taskboard tool refuses an
  unknown argument; it is checked first, before the SVG. This code is intentional: it is not an icon outcome, so it keeps the
  board's own spelling.
- Permission: the calling agent must be the setup's agent; the Project must exist, not be claimed by a deletion, and (Project role) its stored `projectSessionId` must still be the caller's session. Otherwise `forbidden`.

## SVG rules (server, strict)
- UTF-8 ≤ 16384 bytes (`too_large`). One `<svg>` root, optional leading XML declaration in its own grammar only (`<?xml version="1.n"` then optional `encoding="name"`, optional
  `standalone="yes|no"`, in that order, `?>`); no DOCTYPE, entity, comment, CDATA, processing instruction or non-whitespace text.
- Root attributes: `xmlns` (only `http://www.w3.org/2000/svg`), `viewBox` (required; 4 finite numbers, width = height in 1–512), optional `width`/`height` (finite, 1–512), and the paint attributes.
- Children: flat `path | circle | rect | line | polyline | polygon` only (no nesting), 1–64 of them, ≤ 512 path segments and
  polyline/polygon points in total (one cap; `invalid_svg`).
- Paint attributes (root or child): `fill`/`stroke` ∈ `currentColor | none`, `stroke-width` (finite ≥ 0), `stroke-linecap` ∈ `butt|round|square`, `stroke-linejoin` ∈ `miter|round|bevel`, `fill-rule` ∈ `nonzero|evenodd`.
- At least one shape paints: its fill is `currentColor` (a `line` has none), or its stroke is with a width other than 0. A drawing nobody
  could see is `invalid_svg` (2026-12-31).
- Anything else is `invalid_svg`: unknown attribute or namespace, `style`, `class`, `id`, `transform`, `on*`, `href`/`xlink:href`, `url(`, `data:`, `<script>`, `<foreignObject>`, animation elements.

## Stored / published shape
The Project record gains three optional fields (legacy records have none):
```
drawnIcon: { viewBox: [minX, minY, size, size], shapes: [{ tag, attrs }] } | absent
iconColor: "blue" | "amber" | "violet" | "mint" | absent   // the owner's own pick for a Project: also "magenta" | "coral" | "leaf" | "slate", and without a drawing
iconRevision: integer ≥ 1 | absent   // +1 per drawing and per clear of one; never reset
```
`shapes[i].tag` is one of the six tags. `attrs` is a flat string map holding only: the tag's geometry
(`path: d`; `circle: cx cy r`; `rect: x y width height [rx ry]`; `line: x1 y1 x2 y2`; `polyline|polygon: points`)
plus always `fill` and `stroke` (resolved from root inheritance; default fill `currentColor`, stroke `none`) and, when given,
`stroke-width`, `stroke-linecap`, `stroke-linejoin`, `fill-rule`. Numbers are canonical JS `String(Number)` strings (digits, `+-.eE`); `d` is re-serialised
from parsed commands (letters `MmLlHhVvCcSsQqTtAaZz`, numbers, spaces). Clients must still whitelist tag, attribute names and
value characters (numbers / `-.,eE ` / path letters / the keyword sets) before creating SVG nodes and must never inject strings as HTML/CSS.

### Transfer bounds
The canonical form can be longer than the submitted text (`1e-6` is stored `0.000001`, implicit path commands are written out),
so the 16384-byte bound on the submitted text does not bound what is stored and published. Each canonical attribute value is
therefore held to 16384 characters as well (`PROJECT_DRAWN.maxValueChars`; over it: `too_large`), the same bound the sidebar's
identity tool applies (`UI_ICON.maxValueChars`), with the same 64-shape and 512-segment/point caps and non-negative
`r width height rx ry stroke-width`: every drawing the board stores is one the sidebar accepts. The taskboard's
and dsh-instance's `project-icon-contract.test.mjs` run the same samples; the root test of that name checks that their copies are equal. A refused offer is
logged by core (code only, never the icon).

Board/page frame Project entries (`board.projects[]`, frame `projects`) carry `drawnIcon` (or null), `iconColor` (or null) and
`iconRevision` (0 when never set) beside the built-in `icon`.

## Saved icons
- One list on the board (`doc.icons`, frame field `icons`): `[{id: "ic_…", name?, drawnIcon}]`, oldest first, at most 24. Every accepted
  drawing of any session joins it; a new one that is there already is not saved twice. A full list refuses the next drawing with
  `icons_full`, whose hint says how the owner makes room.
- Fishball and each Project wear their own copy, so a redrawn or removed one changes nobody.
- A board from before the list reads as main's own drawing alone, if it has one; the first change writes the list out, also when it
  takes that drawing off.
- Owner routes: `POST icon/remove {id}` takes one off the choices (an unknown id changes nothing) and `POST icon/wear {id}` gives main
  a copy (`not-found` for an unknown id), both `{ok:true, revision}`. `icon/wear` stores only the drawing: Fishball's settings card
  saves the choice of it itself.

## Worn at once (main's own drawing)
- After storing a drawing for `fishball`, the board has core save the choice `{icon: "drawing", color, before}`
  (`fishballInstance.mainIcon.choose`, core `contracts/README.md` "Main identity"): the colour in force stays, and `before` is the
  preset worn until then, kept through every drawing after it. Drawing again over the drawing worn (`redraw`, or the same drawing)
  changes nothing of this.
- The Default Project's record keeps the drawing before the last one (`iconBefore`), so `svg: null` returns to it, and, sent once more
  or without one, to the preset in `before`. While the owner has another icon chosen, `svg: null` takes the drawing off and leaves that choice.

## Editing (the owner, on the page)
- `POST project/edit {projectId, name?, icon?, color?, goal?}`: all of it in one write or none. `icon` is a built-in id or a kept icon's
  id; `color` one of the eight or null; `goal` what the Project is for. The answer is that of `project/rename`. Refused:
  `invalid-input` with the field, `default-project`, `project-not-found`, `project-archived` and `project-deleting`. An edit that
  changes nothing writes nothing. A name's break marks are left out as in a rename.
- `GET project/goal?projectId=` answers `{ok:true, projectId, goal}`, the whole text (`""` for a Project that never had one), which no
  frame carries.
- `project/create` also takes `icon` and `color`, as above.
- The brief stays as it was handed over; an edited purpose is the record's `goal`, which stands over it everywhere the board shows what
  a Project is for, and its session's live board carries it as `goalEditedByOwner`. A Project that is only then started with a brief is
  for what that brief says.
- The Project's session is told once of everything one save changed ("The owner edited this Project on the page. …", each change as
  before -> after): a name, icon or colour joins the next message it gets; a new purpose wakes it, and tells it to bring running tasks
  in line. A Project without a session is told nothing.

## Palette (mockup `tones`)
`[seed, lightSurface, lightInk, darkSurface, darkInk]`
- mint `#009579 #c9f2e6 #006452 #123f38 #7fe4c6`
- blue `#3974ed #d8e7ff #2253b6 #1d375e #a7caff`
- amber `#d78017 #ffebca #924700 #513519 #ffce82`
- violet `#8756cb #eddefd #7136af #412858 #dcb3ff`

The other four of Fishball's appearance, for the owner's own pick (2026-12-31), mixed by the rule of that setting's own tiles:
- magenta `#ec0a6e #fcd8e8 #6f1744 #411e32 #f096c2`
- coral `#de5946 #fae4e1 #6a3734 #3e2b2b #eab6b2`
- leaf `#579538 #e4eedf #344f2e #293429 #b4ceac`
- slate `#697991 #e7eaed #3b4452 #2c3037 #bbc3d0`

With a colour: rounded tile in the surface colour, glyph in the ink colour at 2/3 of the seat. Without: no custom background, glyph in the
seat's ordinary label colour. Colour marks identity only (never text, selected rows, bubbles, status or lights).

## Main theme colour
The theme colour is the owner's choice in core's settings (`appearance.color`: Magenta `#EC0A6E`, Coral, Amber, Leaf, Mint, Blue, Violet, Slate
or a Custom hex), independent of the icon. Before the owner saves one it is the current look: the seed of main's drawing colour
(`p_default.iconColor`) when there is one, else Fishball magenta (an owner of the retired DeepSeek logo keeps its blue `#4D6BFE` as a Custom colour). fishball-page publishes it on `<html>` as `--fishball-theme`; it is the
hover tint below (the board root's `--fb-tb-theme`), the brand tag's hard shadow and the fish eye. While the page still waits for the saved look
(`data-fishball-page` on `<html>` without `data-fishball-main-icon`) the tint is DSH's `--dsw-alias-label-tertiary`, so no default colour flashes.

## The board's mark
Main's board header (26px) and the way back to it in a directory (14px) show the main session's look, icon and colour (owner, 2026-12-23), not
`p_default`'s icon. fishball-page publishes the finished tile on `<html>` (`--fishball-main-avatar-light` / `-dark`);
the board only paints it, so it follows a save, a drawing and the light or dark mode without a request or a rule of its own. While the page waits
for the look the seat is empty at its size; the board's fish shows only where no fishball-page is there. The header of a Project's own board
has that Project's icon in the same seat (with a colour its tile, else bare).

## Clearing (versioned)
- Picking a built-in icon over a drawing (or `set_project_icon` with `svg: null`) clears the drawing and its colour and advances `iconRevision` by one (every drawing and every
  clear takes the next revision; a Project without a drawing keeps its revision).
- The board then publishes main's clear with its revision: `mainIcon.set({drawnIcon: null, iconColor: null, iconRevision})`; core keeps
  and offers it as `identity.set({icon: {drawnIcon: null, iconColor: null, revision}})` and its strip `mainIcon` carries it (drawers
  read a null `drawnIcon` as no icon). `null` (unversioned) is sent only when main never had a drawing or the board detaches.
- Sidebar states per principal: never set (any revision admitted); icon at r (below r stale, r no-op, above r replaces); cleared by a
  versioned clear at c (only above c admitted, so a replay of the cleared icon is stale; a clear at or below the stored icon is stale);
  cleared by `null` (the removed icon's revision r stays admissible, below r stale), so a restart that republishes the same icon recovers.

## Hover rule (the Project page avatar and a next step)
Hover draws no new element, pseudo-element, border, outline, ring, box-shadow or background-image. It mixes the theme colour at 30% into
the button's own background colour: `color-mix(in srgb, var(--fb-tb-theme, #EC0A6E) 30%, <its own background>)` (the button keeps its
radius and border, so the tint follows its exact shape). The Project page avatar's own background is its accent tint, or a coloured
seat's surface (`--fb-tb-seat-surface`).

## Main identity to core and the sidebar
- core → taskboard and back: `mainIcon.choice()` and `mainIcon.choose(…)`, the owner's saved choice of main's icon ("Worn at once").
- taskboard → core: `fishballInstance.mainIcon.set({drawnIcon, iconColor, iconRevision} | null)` whenever p_default's three fields change and on
  attach (the board persists them, so a restart republishes). Optional member: an older core without it is skipped.
- core keeps the latest value in memory, adds it to the page stream `strip` frame as `mainIcon` (null when none; `mainIconBoard` says whether a board has `spoken`, is `awaited` or is `absent`, and only the first makes null "no drawing") and offers it to every
  connected target that lists the tool `embed-ui.identity.set` (the main DSH through dsh-instance, or another DSH whose connector is older than 1.5.0; args `{icon: {drawnIcon, iconColor, revision} | null}`), sent on
  connect, on each tools list and on change. The tool is withheld from the model. A target whose
  schema also takes `appearance` gets main's resolved look with it, and then the drawing only while it is the icon the owner chose, with
  `iconColor` null (fishball-core contracts/README.md "Main identity"); clears keep their revision.
- dsh-instance-ui (the tool, state): stored per calling principal key in memory; a call whose `revision` is lower than the stored one is refused
  `stale` and changes nothing; disconnect keeps it; clears per "Clearing" below. The UI snapshot carries `icons: {[principalKey]: {drawnIcon, iconColor, revision}}`
  and `appearances: {[principalKey]: {icon, color}}`. `FishballIcon` / `FrameChrome` draw the principal's look, else its icon
  (whitelisted SVG nodes), else the fish.
