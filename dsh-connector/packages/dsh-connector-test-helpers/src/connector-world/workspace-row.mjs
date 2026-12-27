/** One entry of DSH's workspace registry as the cases compare it. DSH 0.4 keeps the folder on the environment the workspace owns. */
export const workspaceRow = (registry, { id, title, path, defaultEnvironmentId }) => ({ id, title, path: registry.environments?.mainDirectory(defaultEnvironmentId) ?? path })
