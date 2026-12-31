/**
 * The Fishball sidebar's host half: its fixed values. Data only.
 */

/** The host row (cordis.patch.yml) and its logger. */
export const ROW = Object.freeze({ name: 'dsh-instance-ui', logger: 'dsh-instance-ui' })

/**
 * The host-only services looked up at runtime (`ctx.get`), never through `inject` (every listed key gates the row).
 * - child: `DshInstanceChild`, the instance's locator (src/host/locator.js); `apiVersion` is the one version it must
 *   carry, any other value is the service absent;
 * - appReady: DSH's app-ready service: `onReady(fn)` also calls a late subscriber.
 */
export const SERVICE = Object.freeze({ apiVersion: 1, child: 'dshInstanceChild', appReady: 'appReady' })

/**
 * The admission hostname rule. The frame opens under the main page's own hostname, as a WHATWG URL parses it (so
 * already lower-case), and only under these three names.
 */
export const LOOPBACK = Object.freeze({
  hostnames: Object.freeze(['127.0.0.1', 'localhost', '[::1]']),
})

/** The locator's admission codes and values. The admit route answers `hostname-refused` itself for any other name. */
export const ADMIT = Object.freeze({
  code: Object.freeze({ hostnameRefused: 'hostname-refused', notReady: 'not-ready' }),
  views: Object.freeze(['chat', 'settings']),
  langs: Object.freeze(['zh', 'en']),
  /** The admit route's body: exactly these keys (`hostname` is never the client's to choose). */
  bodyKeys: Object.freeze(['view', 'lang']),
})

/** A route path's root part, dropped for the page-relative form the browser resolves against DSH's page. */
export const ROUTE_PREFIX = '/'
/**
 * The host half's own DSH Fetch routes. DSH's `connection.fetch` registry is exact-path and owner-only, and applies
 * DSH's Host/Origin fence before a handler runs, so a handler checks only its body.
 * - services: whether the instance is usable now (`page`), and the other routes' page-relative paths, so the web
 *   client keeps no copy;
 * - status / admit: the embedded Fishball's status and its one-time page address;
 * - events: the snapshot (state.js) as server-sent events, one at once and one per change;
 * - dismiss: the user clicked the notify prompt; opened: the window opened, which clears the light and the prompt.
 */
export const ROUTE = Object.freeze({
  services: '/api/dsh-instance-ui/services',
  status: '/api/dsh-instance-ui/child/status',
  admit: '/api/dsh-instance-ui/child/admit',
  events: '/api/dsh-instance-ui/events',
  dismiss: '/api/dsh-instance-ui/notice/dismiss',
  opened: '/api/dsh-instance-ui/opened',
})

/** The Fetch registration's fixed parts (connection.fetch: methods, requestBody). */
export const FETCH = Object.freeze({ get: 'GET', post: 'POST', body: 'buffered' })

/** HTTP answers. Every body is JSON but the event stream; nothing here carries a token, a ticket or a URL but admit's own. */
export const HTTP = Object.freeze({
  ok: 200,
  badRequest: 400,
  conflict: 409,
  /** The locator failed without a known code: the service behind this route, not the request, failed. */
  badGateway: 502,
  unavailable: 503,
  headers: Object.freeze({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }),
  eventStream: Object.freeze({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' }),
  /** The largest request body read (admit's `{view, lang}` is far smaller). */
  maxBodyBytes: 16384,
})

/**
 * The route refusals the host half answers itself (`{ok: false, code}`):
 * - unavailable: no usable `dshInstanceChild` (the client then shows the hint);
 * - invalid: a body that is not the route's closed shape;
 * - failed: the locator threw something that is not a known code (never echoed: its message may name a path or a URL).
 */
export const REFUSAL = Object.freeze({
  unavailable: 'instance-missing',
  invalid: 'invalid-request',
  failed: 'operation-failed',
})

/** What a sidebar tool call is refused with (tools.js). */
export const UI_CODE = Object.freeze({
  unsupported: 'unsupported-operation',
  invalidArguments: 'invalid-arguments',
  limitExceeded: 'limit-exceeded',
  /** The message is empty after trimming. */
  messageEmpty: 'message-empty',
  /** The icon is outside the whitelist (UI_ICON). */
  invalidIcon: 'invalid-icon',
  /** The look is outside UI_APPEARANCE, or does not match the icon sent with it. */
  invalidAppearance: 'invalid-appearance',
})

/** The latch's two counts. */
export const LATCH = Object.freeze({ clear: 0, set: 1 })

/**
 * Server-sent event framing, and how many frames one stream queues for its reader before newer snapshots replace the
 * one kept aside (stream.js): one, since every frame is the whole current state.
 */
export const SSE = Object.freeze({ prefix: 'data: ', suffix: '\n\n', queuedFrames: 1 })

/** Log lines (the logger's printf format). */
export const LOG = Object.freeze({
  instanceMissing: 'instance-missing: no dshInstanceChild with apiVersion %d; the Fishball sidebar entry is not shown',
  routeUnavailable: 'route %s not registered (%s)',
  publishFailed: 'a change could not be published (%s)',
})

/** Cordis effect labels. */
export const LABEL = Object.freeze({
  ready: 'dsh-instance-ui: instance check',
  child: 'dsh-instance-ui: Fishball\'s sidebar state',
})

/**
 * The identity tool's icon (amenities/taskboard/docs/project-icon.md, "Stored / published shape"):
 * `{drawnIcon: {viewBox: [minX, minY, size, size], shapes: [{tag, attrs}]}, iconColor, revision}`. Fishball
 * canonicalised it; the host still holds it to this whitelist (icon.js), since
 * the browser creates SVG nodes from it. The browser shell checks it again
 * with Fishball's own whitelist (its `drawn-icon` region, copied in by scripts/client-stamps.mjs): change the two together.
 * - `keys`: each record's exact keys; `geometry`: each tag's required and optional geometry;
 * - `paint`: the paint attributes every shape carries (`required`) or may carry;
 * - `value`: an attribute's keyword list or character pattern; any other attribute is a number
 *   (`number`). Canonical numbers are JS String(Number) output, so an exponent may carry `+`;
 * - `colors`: the palette keys (`iconColor` is one of them or null).
 * - resource bounds, the taskboard's (PROJECT_DRAWN): `maxValueChars` per canonical value (the taskboard refuses
 *   a drawing whose canonical values exceed it, so everything it stores passes here), `maxSegments` path
 *   segments and polyline/polygon points over the whole drawing (each canonical path segment starts with its
 *   own command letter, each point is one space-separated `x,y`), and `nonNegative` attributes.
 */
export const UI_ICON = Object.freeze({
  keys: Object.freeze({ icon: Object.freeze(['drawnIcon', 'iconColor', 'revision']), drawnIcon: Object.freeze(['viewBox', 'shapes']), shape: Object.freeze(['tag', 'attrs']) }),
  viewBoxLength: 4,
  size: Object.freeze({ min: 1, max: 512 }),
  shapes: Object.freeze({ min: 1, max: 64 }),
  geometry: Object.freeze({
    path: Object.freeze({ required: Object.freeze(['d']) }),
    // As the taskboard requires them (src/constants/projects.js PROJECT_DRAWN.required): the rest default as SVG does.
    circle: Object.freeze({ required: Object.freeze(['r']), optional: Object.freeze(['cx', 'cy']) }),
    rect: Object.freeze({ required: Object.freeze(['width', 'height']), optional: Object.freeze(['x', 'y', 'rx', 'ry']) }),
    line: Object.freeze({ required: Object.freeze([]), optional: Object.freeze(['x1', 'y1', 'x2', 'y2']) }),
    polyline: Object.freeze({ required: Object.freeze(['points']) }),
    polygon: Object.freeze({ required: Object.freeze(['points']) }),
  }),
  paint: Object.freeze({ required: Object.freeze(['fill', 'stroke']), optional: Object.freeze(['stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule']) }),
  value: Object.freeze({
    fill: Object.freeze(['currentColor', 'none']), stroke: Object.freeze(['currentColor', 'none']),
    'stroke-linecap': Object.freeze(['butt', 'round', 'square']), 'stroke-linejoin': Object.freeze(['miter', 'round', 'bevel']),
    'fill-rule': Object.freeze(['nonzero', 'evenodd']),
    d: /^[0-9+\-.eE ,MmLlHhVvCcSsQqTtAaZz]+$/, points: /^[0-9+\-.eE ,]+$/,
  }),
  number: /^[0-9+\-.eE]+$/,
  /** The taskboard's transfer bound on one canonical value (PROJECT_DRAWN.maxValueChars). */
  maxValueChars: 16384,
  maxSegments: 512,
  segment: Object.freeze({ path: 'd', points: 'points', command: /[MmLlHhVvCcSsQqTtAaZz]/g, pointsSeparator: ' ' }),
  nonNegative: Object.freeze(['r', 'width', 'height', 'rx', 'ry', 'stroke-width']),
  negativeSign: '-',
  colors: Object.freeze(['blue', 'amber', 'violet', 'mint']),
  /** A revision is a positive integer. */
  revision: Object.freeze({ first: 1 }),
})

/**
 * The identity tool's look of the caller's main session (docs/design/connected-look): `{icon, color}`, already
 * resolved by the calling Fishball. `icon` is a preset or `drawing` (its geometry is the `icon` argument beside it);
 * `color` is a preset's key, which has its own surface and ink, or a colour as `#rrggbb`. Fishball's names
 * (its MAIN_APPEARANCE `icons`, `drawing` and `colors`, which the browser shell draws from) are restated here,
 * since the instance imports nothing of Fishball: change both together.
 */
export const UI_APPEARANCE = Object.freeze({
  keys: Object.freeze(['icon', 'color']),
  icons: Object.freeze(['fishball', 'chat', 'folder', 'flag', 'rocket', 'book', 'wrench', 'flask']),
  drawing: 'drawing',
  colors: Object.freeze(['magenta', 'coral', 'amber', 'leaf', 'mint', 'blue', 'violet', 'slate']),
  hex: /^#[0-9a-f]{6}$/i,
})

