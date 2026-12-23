import { aggregateSuite } from '../support/aggregate.js'
import { distributionSuite } from '../support/distribution.js'
import { iceTimeSuite } from '../support/ice-time.js'
import { restSuite } from '../support/rest.js'
import { longRuns } from '../support/simulations.js'
import { standingsSuite } from '../support/standings.js'

/**
 * Tier 1 and Tier 2 must hold in the tenth Season as well as the first (Phase 2
 * gate, #90): the realism suites on the last regular Season of each of the
 * eight generated runs, pooled as the first Seasons are.
 *
 * The targets listed below are reported here, not asserted
 * (04-validation-targets.md). They stay asserted in the first Season, but the
 * cost of a back-to-back, reported there too since #151.
 */

const tenth = async () => (await longRuns()).map((run) => run.last)

/**
 * The generated league is not in equilibrium with development: over ten
 * Seasons the Players who dress grow about two levels stronger, and the stars,
 * near the ceiling of 20, stand out less (#162). Calibration does not move it;
 * a first Season in equilibrium is its own task, which asserts these again
 * (#163). The rest of the tenth Season is asserted since #162.
 */
const DEPTH = 'the league grows deeper over ten Seasons (#162); asserted with #163'

aggregateSuite('eight tenth Seasons', tenth, {
  'lowest Club penalties per Fixture: 2.40 ±0.15': DEPTH,
  'highest Club penalties per Fixture: 3.24 ±0.15': DEPTH,
})
distributionSuite('eight tenth Seasons', tenth, {
  'Skaters with 40+ goals: 15 ±6': DEPTH,
  'league scoring leader: 141 ±25 points': DEPTH,
})
standingsSuite('eight tenth Seasons', tenth)
restSuite('eight tenth Seasons', tenth, {
  'a back-to-back costs 0.20 ±0.15 goals for': "the engine's fatigue is weak in every Season, #109",
  'a back-to-back costs 4.7 pp ±3 pp of win rate':
    "the engine's fatigue is weak in every Season, #109",
})
iceTimeSuite('eight tenth Seasons', tenth)
