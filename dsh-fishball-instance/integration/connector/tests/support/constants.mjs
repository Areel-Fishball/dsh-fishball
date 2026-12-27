/** The instance as this repository's checkout ships it (its manifest names its files). */
import path from 'node:path'
import { REPO } from '@dsh-instance/test-helpers/constants'

export const INSTANCE = Object.freeze({
  uninstall: path.join(REPO, 'packages', 'dsh-instance', 'uninstall.js'),
})
