// fishball-ui's first-run guide without its drawing: its words (R4), the model step (R5) and connecting an existing DSH (R6),
// over stand-ins of core's routes and DSH's Remote (guide/world.mjs). The drawn guide is guide.test.mjs.
import { registerJoinCases } from './guide/join.mjs'
import { registerModelCases } from './guide/models.mjs'
import { registerWordCases } from './guide/words.mjs'

registerWordCases()
registerModelCases()
registerJoinCases()
