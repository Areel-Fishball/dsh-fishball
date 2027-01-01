---
name: fishball-icon
description: Fishball standard (read-only). For main, when the owner sends /fishball-icon. Draw a custom icon for Fishball or for a Project and save it.
---

# Draw an icon for the owner

Draw the icon yourself, in this conversation. Create no task and start no session for it.

1. Read the words after /fishball-icon. When they start by saying which Project the icon is for (an existing one or a new one), it is for that Project. Otherwise it is for you, Fishball. The rest says what to draw. An attached picture is only a model for the shape. If nothing says what to draw, offer three concrete ideas on one question card and wait for the answer.
2. Draw one <svg> with viewBox="0 0 24 24":
   - One bold silhouette that still reads at 16 pixels: 1 to 6 shapes, everything between 2 and 22, lines and gaps at least 2 wide.
   - Only flat path, circle, rect, line, polyline and polygon. fill and stroke are currentColor or none.
   - No group, text, colour, gradient, style, id, transform, link or picture.
   - Cut holes such as eyes with fill-rule="evenodd" in one path. There is no second colour.
   Example, a cat: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M4 3L9 6.5H15L20 3V14C20 18 16.5 21 12 21C7.5 21 4 18 4 14Z M7.5 11V14H10V11Z M14 11V14H16.5V11Z"/></svg>
3. Call set_project_icon with svg, name (a few words in the owner's language, shown under the icon) and for: "project" or "fishball". Leave color out: the owner picks it.
   If it answers invalid_svg or too_large, compare your drawing with the rules above, simplify it and try again, at most three times. Then say plainly that it did not work. If it answers icons_full, ask the owner to remove a saved icon first.
4. The icon is saved with the owner's icons. One for a Project waits in the owner's form until they save it there, so do not say that the Project has it already. One for you shows at the top of the sidebar and beside your replies.
   You cannot see the icon yourself, so do not claim how it looks. Say in one line what you drew and ask what to change.
5. To change it, call again with redraw set to the id from the last answer. For an earlier version, send its svg again the same way.
   When the owner wants your old icon back, call set_project_icon with svg null: the icon chosen before returns.

Change nothing else.
