// fishball-core's main identity (project self-drawn icon): fishballInstance.mainIcon, the status snapshot's
// mainIcon, embed-UI's identity.set offer, and the owner's choice the board moves (`choice`, `choose`); registered once on
// the current DSH. See project-icon/README.md.
import { registerMainIconCases } from './project-icon/main-icon.mjs'
import { registerBoardWordCases } from './project-icon/board-word.mjs'
import { registerChoiceCases } from './project-icon/choice.mjs'
import { registerOfferCases } from './project-icon/offer.mjs'

registerMainIconCases()
registerChoiceCases()
registerOfferCases()
registerBoardWordCases()
