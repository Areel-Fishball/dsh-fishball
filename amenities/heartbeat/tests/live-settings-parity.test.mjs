// The heartbeat's live-settings against the contract in dsh-test-support.
import * as implementation from '../src/live-settings.js'
import { registerLiveSettingsContract } from 'dsh-test-support/live-settings-contract'

registerLiveSettingsContract(implementation, 'fishball-heartbeat live-settings')
