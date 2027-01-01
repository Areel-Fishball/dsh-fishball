// The trusted caller service.project requires for a create of main's: main's role scope and core's current manager Session
// id (a Project session's own caller is ps1/ps1-create-caller.test.mjs). The service-level worlds pass it for their creates in one place.
const CREATE = 'create'
const MAIN_SCOPE = Object.freeze({ role: 'main', projectId: 'p_default' })
/** `options` of a service.project call as main's tool passes them; another action's options stay as given. */
export const asMain = (instance, args, options) => (args?.action === CREATE
  ? { scope: { ...MAIN_SCOPE }, sessionId: instance?.manager.sessionId(), ...options } : options)
