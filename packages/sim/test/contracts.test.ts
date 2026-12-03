import { beforeAll, describe, expect, it } from 'vitest'
import { NHL_CAP_RULES } from '../src/data/nhl-2026-27.js'
import { budgetOf, type Club } from '../src/domain/club.js'
import type { Contract } from '../src/domain/contract.js'
import type { Player } from '../src/domain/player.js'
import {
  askingContract,
  drawBudget,
  entryLevelContract,
  minimumContract,
  openingContracts,
  payroll,
  withinCap,
} from '../src/generate/contracts.js'
import { createRng } from '../src/rng/index.js'
import {
  advanceDay,
  contractedSeason,
  isSeasonOver,
  nextSeason,
  startSeason,
  type SeasonState,
  type UncontractedSeason,
} from '../src/season/index.js'
import { SMALL_SEASON } from './support/league.js'

/** Contracts in the domain (ADR-030, #125). */

const rules = NHL_CAP_RULES
const rng = () => createRng(7).fork('test')
/** Everyone a Club holds, active Roster and farm (ADR-036). */
const playersOf = (club: Club): Player[] => [...club.skaters, ...club.goalies, ...(club.farm ?? [])]

/** A Player as a Roster without contracts holds him. */
function unsigned<P extends Player>(player: P): P {
  const copy = { ...player }
  delete copy.contract
  return copy
}

const unsignedClub = (club: Club): Club => ({
  ...club,
  skaters: club.skaters.map(unsigned),
  goalies: club.goalies.map(unsigned),
})

describe('a league opens under contract', () => {
  let start: SeasonState

  beforeAll(async () => {
    start = await startSeason(1)
  })

  it('gives every Player a contract the rules allow', () => {
    for (const player of start.clubs.flatMap(playersOf)) {
      const contract = player.contract!
      expect(contract.capHit).toBeGreaterThanOrEqual(rules.minimum)
      expect(contract.capHit).toBeLessThanOrEqual(rules.maximum)
      expect(contract.years).toBeGreaterThanOrEqual(1)
      expect(contract.years).toBeLessThanOrEqual(rules.maxTerm.ownClub)
    }
  })

  it('opens no Club over the cap, and keeps the rules with the Season', () => {
    for (const club of start.clubs) {
      expect(payroll(club, rules.buried)).toBeLessThanOrEqual(1 + 1e-9)
    }
    expect(start.capRules).toBe(rules)
  })

  it('keeps a contract a roster file gives', () => {
    const given: Contract = { capHit: 0.05, years: 4, kind: 'standard', onExpiry: 'unrestricted' }
    const clubs = start.clubs.map((club, i) =>
      i === 0
        ? {
            ...club,
            skaters: club.skaters.map((s, j) => (j === 0 ? { ...s, contract: given } : s)),
          }
        : club,
    )
    const loaded = clubs.map((club) => ({
      ...club,
      skaters: club.skaters.map((s) => (s.contract === given ? s : unsigned(s))),
      goalies: club.goalies.map(unsigned),
    }))
    const opened = openingContracts(rules, loaded, rng())
    expect(opened[0]!.skaters[0]!.contract).toEqual(given)
  })
})

describe('the ask', () => {
  let player: Player

  beforeAll(async () => {
    player = (await startSeason(1)).clubs[0]!.skaters[0]!
  })

  it('pays a better place more', () => {
    const veteran = { ...player, age: 30 }
    const at = (rank: number) =>
      askingContract(rules, veteran, { rank, regulars: 468 }, rng()).capHit
    expect(at(0)).toBeGreaterThan(at(150))
    expect(at(150)).toBeGreaterThan(at(400))
  })

  it('pays a contract that leaves its Player restricted less', () => {
    const place = { rank: 20, regulars: 468 }
    const young = askingContract(rules, { ...player, age: 20 }, place, rng())
    const old = askingContract(rules, { ...player, age: 30 }, place, rng())
    expect(young.onExpiry).toBe('restricted')
    expect(old.onExpiry).toBe('unrestricted')
    expect(young.capHit).toBeLessThan(old.capHit * 0.7)
  })

  it('is the minimum for a year beyond the regulars', () => {
    const contract = askingContract(rules, player, { rank: 470, regulars: 468 }, rng())
    expect(contract).toEqual(minimumContract(rules, player))
    expect(contract.years).toBe(1)
  })

  it('makes an entry-level contract as long as the age at signing allows', () => {
    const years = (age: number) => entryLevelContract(rules, { ...player, age }).years
    expect([years(18), years(21), years(22), years(23), years(24), years(30)]).toEqual([
      3, 3, 2, 2, 1, 1,
    ])
    expect(entryLevelContract(rules, player).capHit).toBe(rules.entryLevel.capHit)
  })
})

describe('budgets (ADR-034, #145)', () => {
  let opened: SeasonState

  beforeAll(async () => {
    opened = await startSeason(1)
  })

  it('draws every Club a budget between the floor and the cap, in whole currency', () => {
    const low = rules.lowerLimit + rules.budgets!.aboveFloor
    for (const club of opened.clubs) {
      const budget = club.budget!
      expect(budget).toBeGreaterThanOrEqual(low - 1 / rules.upperLimit)
      expect(budget).toBeLessThanOrEqual(1)
      const currency = budget * rules.upperLimit
      expect(Math.abs(currency - Math.round(currency))).toBeLessThan(1e-6)
    }
    expect(new Set(opened.clubs.map(budgetOf)).size).toBeGreaterThan(opened.clubs.length / 2)
  })

  it('draws them from the seed, one stream per Club (D-08)', async () => {
    const again = await startSeason(1)
    expect(again.clubs.map(budgetOf)).toEqual(opened.clubs.map(budgetOf))
    const other = await startSeason(2)
    expect(other.clubs.map(budgetOf)).not.toEqual(opened.clubs.map(budgetOf))
  })

  it('opens every Club at or under its budget', () => {
    for (const club of opened.clubs) {
      expect(payroll(club, rules.buried)).toBeLessThanOrEqual(budgetOf(club) + 1e-9)
    }
  })

  it('keeps a budget a Club carries, between the floor and the cap', () => {
    const club = unsignedClub(opened.clubs[0]!)
    const opening = (budget: number) =>
      openingContracts(rules, [{ ...club, budget }], rng())[0]!.budget
    expect(opening(0.9)).toBe(0.9)
    expect(opening(0.5)).toBe(rules.lowerLimit)
    expect(opening(1.2)).toBe(1)
  })

  it('draws none when the rules have no budgets: the cap is the limit', () => {
    const capOnly = { ...rules }
    delete capOnly.budgets
    expect(drawBudget(capOnly, rng())).toBeUndefined()
    const bare = unsignedClub(opened.clubs[0]!)
    delete bare.budget
    const club = openingContracts(capOnly, [bare], rng())[0]!
    expect(club.budget).toBeUndefined()
    expect(budgetOf(club)).toBe(1)
  })
})

describe('the cap at opening', () => {
  it('brings a Club over its budget down to it, the minimum untouched', async () => {
    const club = (await startSeason(1)).clubs[0]!
    const doubled = {
      ...club,
      skaters: club.skaters.map((s) =>
        s.contract!.capHit > rules.minimum
          ? { ...s, contract: { ...s.contract!, capHit: s.contract!.capHit * 3 } }
          : s,
      ),
    }
    expect(payroll(doubled, rules.buried)).toBeGreaterThan(1)
    const brought = withinCap(rules, doubled)
    expect(payroll(brought, rules.buried)).toBeCloseTo(budgetOf(club), 4)
    const minimums = (c: Club) =>
      playersOf(c).filter((p) => p.contract!.capHit === rules.minimum).length
    expect(minimums(brought)).toBe(minimums(doubled))
  })
})

describe('contracts from one Season to the next', () => {
  let ended: SeasonState
  let next: SeasonState

  beforeAll(async () => {
    let state = await startSeason(5, undefined, SMALL_SEASON)
    while (!isSeasonOver(state)) state = advanceDay(state).state
    ended = state
    next = nextSeason(ended)
  })

  it('keeps every Player on a Roster under contract', () => {
    for (const player of next.clubs.flatMap(playersOf)) {
      expect(player.contract!.years).toBeGreaterThanOrEqual(1)
    }
  })

  it('takes a Season off a running contract, and renews one that ran out', () => {
    const before = new Map(ended.clubs.flatMap(playersOf).map((p) => [p.id, p.contract!]))
    let ran = 0
    let renewed = 0
    for (const player of next.clubs.flatMap(playersOf)) {
      const was = before.get(player.id)
      if (!was) continue
      // An entry-level contract may slide a Season instead (CBA 9.1(d), ADR-036).
      const slid = was.kind === 'entry-level' && player.contract!.years === was.years
      if (was.years > 1 || slid) {
        ran++
        // A contract traded with salary kept carries less of its cap hit (ADR-033).
        const kept = player.contract!.retained && !was.retained
        if (!slid && !kept) {
          // The floor may raise it as the Season starts (ADR-031): a Club that traded salary away can fall below it.
          expect({ ...player.contract, capHit: was.capHit }).toEqual({
            ...was,
            years: was.years - 1,
          })
          expect(player.contract!.capHit).toBeGreaterThanOrEqual(was.capHit - 1e-12)
        }
      } else {
        renewed++
        expect(player.contract!.kind).toBe('standard')
      }
    }
    expect(ran).toBeGreaterThan(0)
    expect(renewed).toBeGreaterThan(0)
  })

  it('signs a called-up prospect to an entry-level contract, and the rest who join at the minimum', () => {
    const before = new Set(ended.clubs.flatMap(playersOf).map((p) => p.id))
    // A former prospect whose rights expired joins as the fill does.
    const held = (year: number) => year + SMALL_SEASON.draft.rightsSeasons > next.year
    const prospects = new Set([
      ...ended.prospects.filter((p) => held(p.year)).map((p) => p.player.id),
      ...next.draft.map((pick) => pick.playerId),
    ])
    const joined = next.clubs.flatMap(playersOf).filter((p) => !before.has(p.id))
    expect(joined.length).toBeGreaterThan(0)
    for (const player of joined) {
      const signed = prospects.has(player.id)
        ? entryLevelContract(rules, player)
        : minimumContract(rules, player)
      // The floor may since have raised it (ADR-031).
      expect({ ...player.contract, capHit: signed.capHit }).toEqual(signed)
      expect(player.contract!.capHit).toBeGreaterThanOrEqual(signed.capHit)
    }
  })

  it('leaves a prospect without a contract until he signs, and one who signs on loan too young for the farm', () => {
    for (const { player } of next.prospects) {
      if (!player.contract) continue
      expect(player.contract.kind).toBe('entry-level')
      expect(player.age).toBeLessThan(next.farmRules.loanedUntil)
    }
  })
})

describe('a Season stored before contracts', () => {
  it('gets the contracts and rules it would have opened with, the same each time', async () => {
    const start = await startSeason(3, undefined, SMALL_SEASON)
    const stored: UncontractedSeason = { ...start, clubs: start.clubs.map(unsignedClub) }
    delete stored.capRules
    expect(contractedSeason(stored)).toEqual(start)
    expect(contractedSeason(start)).toBe(start)
  })
})
