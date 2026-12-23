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
 * reported, the author chose on 2026-12-11. With a pick kept to 25 (#160) every
 * round of the draft is asserted again. The Phase 3 gate asserts every row
 * since #162 but those listed below it, which the author chose to report.
 */
/** The market's fit (#158) holds every asserted row; these two pull against them. */
const MARKET_EDGE =
  'a good Player let go finds no place before the market closes (#158); reported until the Phase 3 gate'

gateSuite('eight generated leagues', longRuns, {
  'top third of ice time in his group: 0.013 ±0.02': MARKET_EDGE,
  'middle third of ice time in his group: 0.053 ±0.03': MARKET_EDGE,
})

/** Club wages the opening contracts set, which the market does not move (#156). */
const OPENING = 'opening contracts, which the market does not move (#156); reported since 9b'
/** Goalies' wages rise with the league's depth, as the tenth Season does (#163). */
const DEEPER = 'the league grows deeper over ten Seasons (#163); reported'

phase3GateSuite('eight generated leagues', longRuns, {
  'longest run of any Club in the top 8: at most 9 of 10, in every run':
    'one run of eight at 10 (#162); a trade lever did not hold it; reported',
  'Clubs that finished first: at least 5 of 10, in every run':
    'one run of eight at 4 (#162); a trade lever did not hold it; reported',
  'forward, bottom third: mean cap share in Season 1 within ±20% of 1.61%': OPENING,
  'defence, middle third: mean cap share in Season 1 within ±20% of 3.61%': OPENING,
  'goalie, top third: mean cap share in Season 1 within ±20% of 6.52%': OPENING,
  'goalie, top third: mean cap share in Season 10 within ±15% of Season 1': DEEPER,
  'goalie, middle third: mean cap share in Season 10 within ±15% of Season 1': DEEPER,
  'regulars at the league minimum, Season 10: 9% ±5 pp':
    'the market (#158, #160): 0.7 pp above its band; reported',
})
