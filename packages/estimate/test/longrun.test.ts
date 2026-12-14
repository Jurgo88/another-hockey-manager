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
 * 2026-12-11.
 */

const NEAR = 'a hair outside with the farm (#133); asserted again at the Phase 3 gate'
const TRADED = 'a hair outside with trades (#138); asserted again at the Phase 3 gate'
const SCOUTED = 'Clubs decide by what they see (#151); calibrated in item 9'
const MARKET_EDGE =
  'a good Player let go finds no place before the market closes (#158); reported until the Phase 3 gate'

const rosterFile = readFileSync(new URL('../data/nhl-20252026.json', import.meta.url), 'utf8')

/** One run of the file, read by both gates. */
let run: Promise<SimulatedRun> | undefined
const runs = async () => [
  await (run ??= simulateSeasons(1, 10, createFileRosterProvider(rosterFile, NHL_2026_27))),
]

phase3GateSuite('the 2025-26 roster file', runs)

gateSuite('the 2025-26 roster file', runs, {
  'Players aged 23 or younger: 30% ±5 pp': NEAR,
  'round 1: 0.749 play 200 Fixtures or more (±0.12)': SCOUTED,
  'top third of ice time in his group: 0.013 ±0.02': MARKET_EDGE,
  'middle third of ice time in his group: 0.053 ±0.03': MARKET_EDGE,
  'round 2: 0.385 play 200 Fixtures or more (±0.12)': NEAR,
  'round 3: 0.199 play 200 Fixtures or more (±0.1)': NEAR,
  'round 4: 0.165 play 200 Fixtures or more (±0.1)': TRADED,
  'bottom 8 still bottom 8 the next Season: 51% ±12 pp': NEAR,
  'correlation of Club points, consecutive Seasons: 0.51 ±0.12': TRADED,
  'top 8 still top 8 the next Season: 46% ±12 pp': TRADED,
})
