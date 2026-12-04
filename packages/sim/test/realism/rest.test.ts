import { restSuite } from '../support/rest.js'
import { cachedSeason } from '../support/simulations.js'

/**
 * On the first Seasons of eight generated leagues; `test/longrun/` holds their
 * tenth (#90). The engine's fatigue is weak (#109), so the cost of a
 * back-to-back sits near the bottom of its band and swings by about two
 * standard errors with the trajectory. With scouting (#151) it fell out, and
 * the author chose on 2026-12-03 to report both rows here, as the long run
 * does, until #109.
 */
const WEAK = "the engine's fatigue is weak, #109; reported in the first Seasons since #151"

restSuite('eight first Seasons', () => Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(cachedSeason)), {
  'a back-to-back costs 0.20 ±0.15 goals for': WEAK,
  'a back-to-back costs 4.7 pp ±3 pp of win rate': WEAK,
})
