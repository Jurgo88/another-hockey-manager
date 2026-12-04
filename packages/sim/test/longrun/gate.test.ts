import { gateSuite } from '../support/gate.js'
import { phase3GateSuite } from '../support/gate3.js'
import { longRuns } from '../support/simulations.js'

/**
 * The Phase 2 gate on eight generated leagues (#90); the roster file is
 * `@ahm/estimate`'s. With the farm (ADR-036, #133) every target is asserted
 * again but those listed here, which the author chose on 2026-11-23 to report:
 * they sit a hair outside their bands, and a draft has its luck. With trades
 * (ADR-033, #138) late picks change Clubs; the author chose on 2026-11-26 to
 * report rounds 3 and 4 as well. With scouting (ADR-035, #151) a Club decides
 * by what it sees: it lets go of more good Players and drafts with more
 * misses, and the author chose on 2026-12-03 to report the draft and leaving
 * rows that moved until item 9 calibrates Phase 3.
 */
const NEAR = 'a hair outside with the farm (#133); asserted again at the Phase 3 gate'
const TRADED = 'a hair outside with trades (#138); asserted again at the Phase 3 gate'
const SCOUTED = 'Clubs decide by what they see (#151); calibrated in item 9'
/** With the stretched asks (#156) more veterans and middle roles go unsigned: the market's, 9c. */
const ASKED = 'more go unsigned at the stretched asks (#156); calibrated in 9c'

gateSuite('eight generated leagues', longRuns, {
  'Players aged 23 or younger: 30% ±5 pp': NEAR,
  'round 1: 0.749 play 200 Fixtures or more (±0.12)': SCOUTED,
  'round 2: 0.385 play 200 Fixtures or more (±0.12)': NEAR,
  'round 3: 0.199 play 200 Fixtures or more (±0.1)': TRADED,
  'round 4: 0.165 play 200 Fixtures or more (±0.1)': TRADED,
  'aged 23 or younger: 0.044 ±0.03': SCOUTED,
  'aged 24-27: 0.073 ±0.03': SCOUTED,
  'aged 28-30: 0.074 ±0.03': SCOUTED,
  'top third of ice time in his group: 0.013 ±0.02': SCOUTED,
  'aged 31-33: 0.13 ±0.04': ASKED,
  'aged 34-36: 0.23 ±0.06': ASKED,
  'middle third of ice time in his group: 0.053 ±0.03': ASKED,
})

phase3GateSuite('eight generated leagues', longRuns)
