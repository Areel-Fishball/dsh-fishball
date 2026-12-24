/** Values of the work session reader's core half that are its own (the route and topic are fishball-shared's `SEAM_WORK_SESSION`). */
export const WORK_SESSION = Object.freeze({
  logger: 'fishball-work-session',
  /** Background log line (printf format): a failure's code only, never a session's text. */
  readFailed: 'reading a work session failed (%s)',
  /** JSON-RPC codes a connector without the record resource answers its read with (MCP: unknown resource). */
  unknownResource: Object.freeze(['-32602', '-32002']),
  /** The connector's record query (K1 `RECORD.query`) is the route's own, one for one. */
  parts: Object.freeze(['before', 'after', 'entry']),
})
export const WORK_SESSION_HTTP = Object.freeze({ ok: 200, badRequest: 400, notFound: 404, conflict: 409 })
