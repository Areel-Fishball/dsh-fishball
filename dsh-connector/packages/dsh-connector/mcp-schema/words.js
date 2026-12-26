/**
 * Values that several of the connector's modules share and that carry no meaning of their own beyond the wire: the
 * refusal words no single tool owns, the grammar of a refusal word, and the JSON Schema subset every tool schema keeps
 * to. Data only.
 */

/** Refusal words shared by the tools, the HTTP endpoints and the owner's pages (constants.js REFUSAL names them all). */
export const SHARED_WORD = Object.freeze({
  limitExceeded: 'limit-exceeded',
  invalidArguments: 'invalid-arguments',
  queueFull: 'queue-full',
  rateLimited: 'rate-limited',
  operationFailed: 'operation-failed',
  forbidden: 'forbidden',
  unknownSession: 'unknown-session',
  expired: 'expired',
  conflict: 'conflict',
  unavailable: 'unavailable',
  unsupportedOperation: 'unsupported-operation',
  noAgent: 'no-agent',
})

/** A refusal or notice code. */
export const CODE_GRAMMAR = Object.freeze(/^[a-z][a-z0-9-]{0,47}$/)

/** A refusal's `message` is at most this many code points. */
export const REFUSAL_MESSAGE = Object.freeze({ maxChars: 500 })

/**
 * The JSON Schema subset the tool schemas keep to: DSH's enforced one (`@deepseek-ai/dsh-tools`
 * `lib/types/json-schema.js`). DSH's own MCP client registers a tool through DSH's registry, which refuses any other
 * keyword (`$ref`, `patternProperties`, `minLength`, …), and one refused tool makes it register none.
 */
const TYPE = Object.freeze({ object: 'object', array: 'array', string: 'string', number: 'number', integer: 'integer', boolean: 'boolean', null: 'null' })
const SCALAR = Object.freeze([TYPE.string, TYPE.number, TYPE.integer, TYPE.boolean, TYPE.null])
export const SCHEMA_SUBSET = Object.freeze({
  type: TYPE,
  types: Object.freeze(Object.values(TYPE)),
  // The constraint keywords.
  keywords: Object.freeze(['type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const']),
  annotations: Object.freeze(['description', 'title', 'default', 'examples']),
  // Annotations that must be text when present.
  textAnnotations: Object.freeze(['description', 'title']),
  // Keywords that need a `type` (or `oneOf`) and may not sit beside `oneOf`.
  typed: Object.freeze(['properties', 'required', 'additionalProperties', 'items', 'enum', 'const']),
  // Which types each typed keyword belongs to.
  placement: Object.freeze({
    properties: Object.freeze([TYPE.object]), required: Object.freeze([TYPE.object]), additionalProperties: Object.freeze([TYPE.object]),
    items: Object.freeze([TYPE.array]), enum: SCALAR, const: SCALAR,
  }),
  oneOfMinBranches: 2,
  root: TYPE.object,
})
