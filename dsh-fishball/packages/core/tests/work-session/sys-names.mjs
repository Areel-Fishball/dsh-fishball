/** Names of the relayed work sessions' DSH world, data only: shared by ../work-session-system.test.mjs and its child ./sys-world.mjs. */
export const SYS = Object.freeze({
  /** DSH's cache of a session's title and turn texts (dsh-session-projection-cache). */
  cache: Object.freeze({ domain: 'session_projcache', table: 'sessions' }),
  title: 'title',
})
