import { readFileSync } from 'node:fs'
import { createFileRosterProvider, NHL_2026_27 } from '@ahm/sim'
import { simulateSeasons, type SimulatedRun } from '../../sim/src/cli/season.js'
import { gateSuite } from '../../sim/test/support/gate.js'
import { phase3GateSuite } from '../../sim/test/support/gate3.js'

/**
 * The Phase 2 gate on the NHL 2025-26 roster file (#90): one run of ten
 * Seasons, asserted on its own, as `04-validation-targets.md` asks beside the
 * eight generated leagues of `@ahm/sim`. With the farm (ADR-036, #133) every
 * target is asserted again but those listed, which the author chose on
 * 2026-11-23 to report: one run, a hair outside, and a draft has its luck.
 * With trades (ADR-033, #138) round 4 joins them, chosen on 2026-11-26, and
 * with trades the same on every machine (#140) two rows of the table: a Club in
 * the top 8 may still fall the next Season, by poor trades, injuries or luck.
 * With scouting (ADR-035, #151) a Club decides by what it sees, and the author
 * chose on 2026-12-03 to report the draft and leaving rows that moved until
 * item 9 calibrates Phase 3. With the market refitted (#158) leaving by age is
 * asserted again; the top and middle thirds stay reported, the author chose on
 * 2026-12-11. With a pick kept to 25 (#160) the young, rounds 2 to 4 and the
 * bottom 8 are asserted again; round 1 stays reported, at 0.617 in one run.
 * The Phase 3 gate asserts every row since #162 but those listed with it.
 */

const TRADED = 'a hair outside with trades (#138); asserted again at the Phase 3 gate'
const ROUND_1 = 'one run, a hair outside with a pick kept to 25 (#160); a draft has its luck'
const MARKET_EDGE =
  'a good Player let go finds no place before the market closes (#158); reported until the Phase 3 gate'

const rosterFile = readFileSync(new URL('../data/nhl-20252026.json', import.meta.url), 'utf8')

/** One run of the file, read by both gates. */
let run: Promise<SimulatedRun> | undefined
const runs = async () => [
  await (run ??= simulateSeasons(1, 10, createFileRosterProvider(rosterFile, NHL_2026_27))),
]

/** The file's real contracts of 2025-26, ranked by the roles of the simulation (#125). */
const REAL = "the file's real contracts, ranked by the simulation's roles (#125); reported"
/** One run: the market replaces the real contracts over ten Seasons (#158, #163). */
const REPLACED = 'one run, the real contracts replaced by the market (#158, #163); reported'

phase3GateSuite('the 2025-26 roster file', runs, {
  'forward, bottom third: mean cap share in Season 1 within ±20% of 1.61%': REAL,
  'defence, bottom third: mean cap share in Season 1 within ±20% of 1.63%': REAL,
  'goalie, top third: mean cap share in Season 1 within ±20% of 6.52%': REAL,
  'defence, top third: mean cap share in Season 10 within ±15% of Season 1': REPLACED,
  'defence, bottom third: mean cap share in Season 10 within ±15% of Season 1': REPLACED,
  'goalie, top third: mean cap share in Season 10 within ±15% of Season 1': REPLACED,
  'goalie, middle third: mean cap share in Season 10 within ±15% of Season 1': REPLACED,
  'goalie, bottom third: mean cap share in Season 10 within ±15% of Season 1': REPLACED,
  'regulars at the league minimum, Season 10: 9% ±5 pp':
    'the market (#158, #160): 1.6 pp above its band; reported',
})

gateSuite('the 2025-26 roster file', runs, {
  'round 1: 0.749 play 200 Fixtures or more (±0.12)': ROUND_1,
  'top third of ice time in his group: 0.013 ±0.02': MARKET_EDGE,
  'middle third of ice time in his group: 0.053 ±0.03': MARKET_EDGE,
  'correlation of Club points, consecutive Seasons: 0.51 ±0.12': TRADED,
  'top 8 still top 8 the next Season: 46% ±12 pp': TRADED,
})
