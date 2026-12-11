import { describe, expect, it } from 'vitest'
import { NHL_CAP_RULES } from '../../src/data/nhl-2026-27.js'
import type { SimulatedRun } from '../../src/cli/season.js'
import {
  atMinimumShare,
  lineupStrengths,
  payrolls,
  pointsSpread,
  reSigningRates,
  shareByThird,
  signingTerms,
  tableDynamics,
  type Group,
} from '../../src/stats/league.js'
import { targetIt, type Reported } from './reported.js'

/**
 * The Phase 3 gate (04-validation-targets.md, #154): what ten Seasons of roster
 * movement must leave, read on the runs given, pooled as the Phase 2 gate reads
 * them. Every row is reported until calibration (items 9b to 9e) brings it
 * into its band and the gate asserts it.
 */

export const MEASURING =
  'measured for the Phase 3 gate (#154); asserted after calibration in item 9'

const within = (value: number, target: number, band: number) => {
  expect(value).toBeGreaterThanOrEqual(target - band)
  expect(value).toBeLessThanOrEqual(target + band)
}

const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
const sd = (values: readonly number[]) => {
  const centre = mean(values)
  return Math.sqrt(values.reduce((sum, v) => sum + (v - centre) ** 2, 0) / values.length)
}

/** The real mean cap share of each third of role, 2025-26 (#122). */
const REAL_THIRDS: Record<Group, [number, number, number]> = {
  forward: [0.0673, 0.0317, 0.0161],
  defence: [0.0682, 0.0361, 0.0163],
  goalie: [0.0652, 0.0316, 0.025],
}
const GROUPS = ['forward', 'defence', 'goalie'] as const
const THIRDS = ['top', 'middle', 'bottom'] as const
const TERMS = [4.8, 2.7, 1.8]

const pct = (value: number) => `${(100 * value).toFixed(2)}%`

/** The suite on the runs given, each of ten Seasons. */
export function phase3GateSuite(
  when: string,
  runs: () => Promise<readonly SimulatedRun[]>,
  asserted: readonly string[] = [],
  reported: Reported = {},
): void {
  describe(`the Phase 3 gate, ${when}`, async () => {
    const all = await runs()
    // Reported until asserted: a row moves to `asserted` once calibrated.
    const target = targetIt({ ...reported })
    const gate = (name: string, check: () => void) =>
      asserted.includes(name) ? target(name, check) : targetIt({ [name]: MEASURING })(name, check)
    const lines: string[] = []

    describe('deferred from the Phase 2 gate', () => {
      const tables = all.map((run) => tableDynamics(run.seasons))
      const longest = Math.max(...tables.map((t) => t.longestTopRun))
      const fewestFirst = Math.min(...tables.map((t) => t.firstPlaceClubs))
      const spread = mean(all.map((run) => pointsSpread(run.seasons.at(-1)!)))
      lines.push(
        `longest top-8 run ${longest}, fewest first ${fewestFirst}, points SD S10 ${spread.toFixed(1)}`,
      )

      gate('longest run of any Club in the top 8: at most 9 of 10, in every run', () => {
        expect(longest).toBeLessThanOrEqual(9)
      })
      gate('Clubs that finished first: at least 5 of 10, in every run', () => {
        expect(fewestFirst).toBeGreaterThanOrEqual(5)
      })
      gate('standard deviation of points, tenth Season: 16.1 ±3', () => {
        within(spread, 16.1, 3)
      })
    })

    describe('wages do not inflate', () => {
      const thirdsAt = (season: number) =>
        all.map((run) => shareByThird(run.seasons[season - 1]!, run.contracts[season - 1]!))
      const first = thirdsAt(1)
      const tenth = thirdsAt(10)
      for (const group of GROUPS) {
        THIRDS.forEach((label, third) => {
          const s1 = mean(first.map((t) => t[group][third]!))
          const s10 = mean(tenth.map((t) => t[group][third]!))
          const real = REAL_THIRDS[group][third]!
          lines.push(
            `${group} ${label}: S1 ${pct(s1)} (real ${pct(real)}), S10 ${pct(s10)} (${((s10 / s1 - 1) * 100).toFixed(1)}%)`,
          )
          gate(
            `${group}, ${label} third: mean cap share in Season 1 within ±20% of ${pct(real)}`,
            () => {
              within(s1 / real, 1, 0.2)
            },
          )
          gate(
            `${group}, ${label} third: mean cap share in Season 10 within ±15% of Season 1`,
            () => {
              within(s10 / s1, 1, 0.15)
            },
          )
        })
      }
      for (const season of [1, 10]) {
        const share = mean(
          all.map((run) =>
            atMinimumShare(
              run.seasons[season - 1]!,
              run.contracts[season - 1]!,
              NHL_CAP_RULES.minimum,
            ),
          ),
        )
        lines.push(`at the minimum, Season ${season}: ${pct(share)}`)
        gate(`regulars at the league minimum, Season ${season}: 9% ±5 pp`, () => {
          within(share, 0.09, 0.05)
        })
      }
      const highest = Math.max(
        ...all.flatMap((run) =>
          run.contracts.flatMap((season) => season.map((entry) => entry.contract?.capHit ?? 0)),
        ),
      )
      lines.push(`highest cap hit ${pct(highest)}`)
      gate('highest cap hit in the league: at most 20%, in every Season', () => {
        expect(highest).toBeLessThanOrEqual(NHL_CAP_RULES.maximum + 1e-12)
      })
    })

    describe('talent stays spread between Clubs', () => {
      const strengthSd = (season: number) =>
        mean(all.map((run) => sd([...lineupStrengths(run.seasons[season - 1]!).values()])))
      const ratio = strengthSd(10) / strengthSd(1)
      lines.push(
        `Club strength SD, S1 ${strengthSd(1).toFixed(3)}, S10 ${strengthSd(10).toFixed(3)} (x${ratio.toFixed(3)})`,
      )
      gate('standard deviation of Club strength, Season 10 against Season 1: within ±20%', () => {
        within(ratio, 1, 0.2)
      })
      const lowest = mean(all.map((run) => payrolls(run.contracts[9]!, run.deadMoney[9]).lowest))
      const averaged = Math.min(
        ...all.map((run) => Math.min(...Object.values(run.averagedSalaries[9]!))),
      )
      lines.push(
        `lowest Club payroll S10 ${pct(lowest)} as it ends; lowest Averaged Club Salary ${pct(averaged)}`,
      )
    })

    describe('Players move as in the real league', () => {
      const terms = all.flatMap((run) => signingTerms(run.seasons, run.contracts))
      THIRDS.forEach((label, third) => {
        const of = terms.filter((t) => t.third === third).map((t) => t.term)
        const value = of.length > 0 ? mean(of) : 0
        lines.push(
          `term at signing, ${label} third: ${value.toFixed(2)} years (${of.length} contracts)`,
        )
        gate(
          `mean term of standard contracts at signing, ${label} third: ${TERMS[third]} years ±1`,
          () => {
            within(value, TERMS[third]!, 1)
          },
        )
      })
      const rates = all.flatMap((run) =>
        run.seasons
          .slice(0, -1)
          .map((record, i) => reSigningRates(record, run.contracts[i]!, run.contracts[i + 1]!)),
      )
      for (const [status, centre] of [
        ['restricted', 0.7],
        ['unrestricted', 0.47],
      ] as const) {
        const kept = rates.reduce((sum, r) => sum + r[status].kept, 0)
        const expiring = rates.reduce((sum, r) => sum + r[status].expiring, 0)
        const share = kept / expiring
        lines.push(`${status} regulars re-signed: ${pct(share)} of ${expiring}`)
        gate(`${status} regulars re-signed by their Club: ${centre * 100}% ±10 pp`, () => {
          within(share, centre, 0.1)
        })
      }
    })

    it('prints the gate table', () => {
      console.log(`Phase 3 gate, ${when}:\n  ${lines.join('\n  ')}`)
      expect(lines.length).toBeGreaterThan(0)
    })
  })
}
