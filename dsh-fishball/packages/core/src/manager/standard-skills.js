import { FileSystemSkillProvider } from '@deepseek-ai/dsh-skill-filesystem'
import { SHIPPED_SKILL_NAMES, STANDARD_SKILL_PROVIDER_NAME } from '../skills/constants.js'
import { FS_SERVICE } from '../skills/confined-reader.js'
import { createStandardSkillReader } from '../skills/standard-reader.js'

// Reserve shipped names even if their root temporarily fails discovery.
const shippedNames = new Set(SHIPPED_SKILL_NAMES)
export const isStandardSkill = (name) => shippedNames.has(name)

const MOUNT = Object.freeze({
  service: 'skills',
  noRegistry: 'the shipped skills are unavailable: this composition has no skill registry',
})

/**
 * The shipped library as a native provider: one confined root, no default roots and no watcher. Registration is
 * synchronous, but resolving the root needs I/O, so the native provider is made at the first look.
 */
class StandardProvider {
  name = STANDARD_SKILL_PROVIDER_NAME
  #reader = createStandardSkillReader()
  #ctx
  #control
  #native
  #catalog
  constructor(logger, control) {
    this.#ctx = Object.freeze({ inject() {}, get: (service) => (service === FS_SERVICE ? this.#reader.fileSystem : undefined), logger })
    this.#control = control
  }
  /** A root that cannot be resolved fails this look (an incomplete catalog) and is tried again next time. */
  async #provider() {
    const root = await this.#reader.root()
    this.#native ??= new FileSystemSkillProvider(this.#ctx, this.#control, {
      providerName: this.name, includeDefaultRoots: false, customSkillDirs: [root], watch: false,
    })
    return this.#native
  }
  /** The package does not change while it runs, so a complete catalog is kept; an instruction body is read each time. */
  async list(options) {
    if (this.#catalog) return this.#catalog
    const listed = await (await this.#provider()).list(options)
    if (Array.isArray(listed) || listed.complete) this.#catalog = listed
    return listed
  }
  async get(candidate, options) { return (await this.#provider()).get(candidate, options) }
}

/** Register the shipped library in one Agent's scope: a role setup. Without DSH's skill registry there is nothing to register into. */
export function mountStandardSkills(agentCtx) {
  const logger = agentCtx.logger(STANDARD_SKILL_PROVIDER_NAME)
  const registry = agentCtx.get(MOUNT.service)
  if (typeof registry?.registerProvider !== 'function') { logger.warn(MOUNT.noRegistry); return }
  registry.registerProvider((control) => new StandardProvider(logger, control))
}
