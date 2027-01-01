import { SHIPPED_SKILL_NAMES, STANDARD_SKILL_PROVIDER_NAME } from '../skills/constants.js'
import { createStandardSkillReader } from '../skills/standard-reader.js'

// Reserve shipped names even if their root temporarily fails discovery.
const shippedNames = new Set(SHIPPED_SKILL_NAMES)
export const isStandardSkill = (name) => shippedNames.has(name)

export function standardLibrary() {
  return { name: STANDARD_SKILL_PROVIDER_NAME, reader: createStandardSkillReader() }
}
