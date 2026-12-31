/**
 * The tools Fishball calls to be seen in the DSH it is embedded in: a notice, the fish's light and its own look.
 * The child-side row hands these definitions to Fishball's core (`UI_TOOLS.service`, exposure-target.js) and carries
 * each call to the host on the wire; ui/src/host/tools.js answers there. The names are the ones core, its persona and
 * its amenities have always called; the descriptions are model-facing text.
 */
export const NOTIFY = Object.freeze({ maxChars: 4000 })

export const UI_TOOL = Object.freeze({
  notify: 'embed-ui.notify',
  signal: 'embed-ui.attention.signal',
  state: 'embed-ui.attention.state',
  identity: 'embed-ui.identity.set',
})

/** A closed object schema of `properties`, with `required` names. */
const closed = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })

const DEFINITIONS = Object.freeze([
  Object.freeze({
    name: UI_TOOL.notify,
    title: 'Notify the user',
    description: 'Show the user a short notice in this DSH: a prompt beside the sidebar fish that stays until they click it or open the window. A newer notice replaces the one shown. Set important to true only when the user must act (approve, answer, decide or fix something); it animates the fish.',
    inputSchema: closed({
      message: { type: 'string', description: `The whole message for the user, as plain text; after trimming, 1 to ${NOTIFY.maxChars} Unicode code points.` },
      important: { type: 'boolean', description: 'True only when the user must act; defaults to false.' },
    }, ['message']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  }),
  Object.freeze({
    name: UI_TOOL.signal,
    title: 'Light the fish',
    description: 'Light the user\'s sidebar fish until they next open the window; it also goes out when this DSH reloads its Fishball sidebar. Stateless: no count, no replay. important makes it animate.',
    inputSchema: closed({ important: { type: 'boolean', description: 'True when the user must act.' } }, ['important']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  }),
  Object.freeze({
    name: UI_TOOL.state,
    title: 'Read the fish light',
    description: 'Read the attention latch: count 0 or 1, and whether it is important.',
    inputSchema: closed({}),
    annotations: { readOnlyHint: true },
  }),
  Object.freeze({
    name: UI_TOOL.identity,
    title: 'Set your icon',
    description: 'Set how this DSH draws you in its sidebar. icon is {drawnIcon: {viewBox, shapes}, iconColor, revision} in Fishball\'s canonical form, or null (or a drawnIcon of null) for none. With appearance, you are drawn as that icon in that theme colour; a drawing is then sent only for the icon "drawing", with iconColor null.',
    inputSchema: closed({
      icon: { oneOf: [{ type: 'object' }, { type: 'null' }], description: 'The canonical icon {drawnIcon, iconColor, revision}, or null to clear it.' },
      appearance: { type: 'object', description: 'Optional: how you look, {icon, color}. icon is fishball, chat, folder, flag, rocket, book, wrench, flask or drawing; color is magenta, coral, amber, leaf, mint, blue, violet, slate or #rrggbb.' },
    }, ['icon']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  }),
])

/** The service the child-side row provides to core: `{apiVersion, tools, call(name, args) → Promise<{ok, code?, data?}>}`. */
export const UI_TOOLS = Object.freeze({ service: 'dshInstanceUiTools', apiVersion: 1, tools: DEFINITIONS })
