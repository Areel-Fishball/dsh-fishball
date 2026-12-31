/**
 * The JavaScript parser built into Node, so nothing is installed for one static row. Import it only from a worker started
 * with `--expose-internals`.
 */
import { createRequire } from 'node:module'

const internal = createRequire(import.meta.url)
const acorn = internal('internal/deps/acorn/acorn/dist/acorn')
export const walk = internal('internal/deps/acorn/acorn-walk/dist/walk')

/** The AST of one classic script. */
export const parse = (source) => acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' })
