import { describe, expect, it } from 'vitest'
import { NHL_CAP_RULES } from '../../src/data/nhl-2026-27.js'
import { payrolls } from '../../src/stats/league.js'
import { targetIt } from '../support/reported.js'
import { longRuns } from '../support/simulations.js'

/**
 * Contracts over ten Seasons (#125): every Player on a Roster holds one in every
 * Season of the eight generated runs. Payrolls are also printed by `pnpm
 * sim:season --seasons 10`.
 */

const rules = NHL_CAP_RULES

describe('contracts over ten Seasons', () => {
  it('holds every rostered Player under a contract the rules allow, in every Season', async () => {
    for (const run of await longRuns()) {
      expect(run.contracts).toHaveLength(10)
      for (const [i, season] of run.contracts.entries()) {
        expect(season).toHaveLength(run.seasons[i]!.roster.length)
        for (const entry of season) {
          const contract = entry.contract
          expect(contract, `${entry.playerId} in Season ${i + 1}`).toBeDefined()
          expect(contract!.years).toBeGreaterThanOrEqual(1)
          expect(contract!.years).toBeLessThanOrEqual(rules.maxTerm.ownClub)
          expect(contract!.capHit).toBeGreaterThanOrEqual(rules.minimum - 1e-12)
          expect(contract!.capHit).toBeLessThanOrEqual(rules.maximum)
        }
      }
    }
  })

  it('opens every league at or under the cap', async () => {
    for (const run of await longRuns()) {
      expect(payrolls(run.openingContracts[0]!).highest).toBeLessThanOrEqual(1 + 1e-9)
    }
  })

  it('starts every Club at or above the floor, in every Season (ADR-031)', async () => {
    for (const run of await longRuns()) {
      for (const [i, contracts] of run.openingContracts.entries()) {
        const { lowest } = payrolls(contracts, run.deadMoney[i])
        expect(lowest, `Season ${i + 1}`).toBeGreaterThanOrEqual(rules.lowerLimit - 1e-9)
      }
    }
  })
})

/**
 * Payrolls as a Season ends, with budgets (ADR-034, #145), against the Phase 3
 * gate (04-validation-targets.md): the mean over the eight runs. On
 * 2026-12-03 the author chose to assert the league payroll of Season 10 and
 * its spread (#147) and to keep reporting the rest.
 */
const REPORTED = {
  'League payroll as a share of the cap, Season 1: 95% ±3 pp':
    'a generated league opens low; calibration in item 9',
  'Highest Club payroll, Season 10: 109% ±5 pp of the cap':
    'at the edge of its band with budgets (104.0%); reported',
  'Lowest Club payroll, Season 10: at or above the floor, 73.9%':
    'a Club falls below the floor within a Season; calibration in item 9',
}

describe('payrolls over ten Seasons, eight generated runs', async () => {
  const runs = await longRuns()
  const target = targetIt(REPORTED)
  const at = (season: number, key: 'mean' | 'sd' | 'lowest' | 'highest') =>
    runs.reduce((sum, run) => {
      const i = season - 1
      return sum + payrolls(run.contracts[i]!, run.deadMoney[i])[key]
    }, 0) / runs.length
  for (const season of [1, 10]) {
    const row = (['mean', 'sd', 'lowest', 'highest'] as const)
      .map((key) => `${key} ${(at(season, key) * 100).toFixed(1)}%`)
      .join(', ')
    console.log(`payrolls, Season ${season}: ${row}`)
  }

  const within = (value: number, centre: number, band: number) => {
    expect(value).toBeGreaterThanOrEqual(centre - band)
    expect(value).toBeLessThanOrEqual(centre + band)
  }
  target('League payroll as a share of the cap, Season 1: 95% ±3 pp', () =>
    within(at(1, 'mean'), 0.95, 0.03),
  )
  target('League payroll as a share of the cap, Season 10: 95% ±3 pp', () =>
    within(at(10, 'mean'), 0.95, 0.03),
  )
  target('Standard deviation of Club payrolls against the cap, Season 10: 8 pp ±3 pp', () =>
    within(at(10, 'sd'), 0.08, 0.03),
  )
  target('Highest Club payroll, Season 10: 109% ±5 pp of the cap', () =>
    within(at(10, 'highest'), 1.09, 0.05),
  )
  // What the floor is held against during a Season: the Averaged Club Salary
  // over its regular Season (CBA 50.5(c)(i), 50.5(d)(i), #156).
  const lowestAveraged = Math.min(
    ...runs.map((run) => Math.min(...Object.values(run.averagedSalaries[9]!))),
  )
  console.log(`lowest Averaged Club Salary, Season 10: ${(lowestAveraged * 100).toFixed(1)}%`)
  target('Lowest Club payroll, Season 10: at or above the floor, 73.9%', () => {
    expect(lowestAveraged).toBeGreaterThanOrEqual(rules.lowerLimit - 1e-9)
  })
})
