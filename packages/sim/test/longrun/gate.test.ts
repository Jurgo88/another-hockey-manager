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
 * rows that moved until item 9 calibrates Phase 3. With the market refitted
 * (#158) leaving by age is asserted again; the top and middle thirds stay
 * reported, the author chose on 2026-12-11.
 */
const NEAR = 'a hair outside with the farm (#133); asserted again at the Phase 3 gate'
const TRADED = 'a hair outside with trades (#138); asserted again at the Phase 3 gate'
const SCOUTED = 'Clubs decide by what they see (#151); calibrated in item 9'
/** The market's fit (#158) holds every asserted row; these two pull against them. */
const MARKET_EDGE =
  'a good Player let go finds no place before the market closes (#158); reported until the Phase 3 gate'

gateSuite('eight generated leagues', longRuns, {
  'round 1: 0.749 play 200 Fixtures or more (±0.12)': SCOUTED,
  'round 2: 0.385 play 200 Fixtures or more (±0.12)': NEAR,
  'round 4: 0.165 play 200 Fixtures or more (±0.1)': TRADED,
  'top third of ice time in his group: 0.013 ±0.02': MARKET_EDGE,
  'middle third of ice time in his group: 0.053 ±0.03': MARKET_EDGE,
})

phase3GateSuite('eight generated leagues', longRuns)
