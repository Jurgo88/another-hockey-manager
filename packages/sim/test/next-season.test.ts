import { beforeAll, describe, expect, it } from 'vitest'
import { develop } from '../src/develop/index.js'
import { validateLineup } from '../src/engine/lineup.js'
import { playerLevel } from '../src/domain/player.js'
import { ACTIVE_SHAPE, ROSTER_SHAPE } from '../src/domain/roster.js'
import { contractedOf, regularOnFarm } from '../src/farm/index.js'
import { createRng } from '../src/rng/index.js'
import {
  advanceDay,
  isSeasonOver,
  nextSeason,
  recordOf,
  deadlineOf,
  startSeason,
  type SeasonState,
} from '../src/season/index.js'
import { SMALL_SEASON } from './support/league.js'

/** Moving from one Season to the next (#85), in the small Competition (ADR-014). */

const SEED = 5

function playToChampion(state: SeasonState): SeasonState {
  let current = state
  while (!isSeasonOver(current)) current = advanceDay(current).state
  return current
}

/** Through stored JSON, as the application keeps a Season between requests (ADR-014). */
const stored = (state: SeasonState): SeasonState => JSON.parse(JSON.stringify(state)) as SeasonState

describe('nextSeason', () => {
  let start: SeasonState
  let ended: SeasonState
  let next: SeasonState

  beforeAll(async () => {
    start = await startSeason(SEED, undefined, SMALL_SEASON)
    ended = playToChampion(start)
    next = nextSeason(ended)
  })

  it('refuses a Season without a champion', () => {
    expect(() => nextSeason(start)).toThrow(/no champion/)
  })

  it('keeps the first Season as it was before there were more', () => {
    expect(start.year).toBe(1)
    expect(start.fixtures[0]!.seasonId).toBe(`s${SEED}`)
  })

  it('counts the Season, and hands what is kept of the last one to the caller (#86)', () => {
    expect(next.year).toBe(2)
    expect(recordOf(ended)).toEqual({
      seasonId: `s${SEED}`,
      year: 1,
      champion: ended.playoffs!.champion,
      standings: ended.standings,
      playoffs: ended.playoffs,
      totals: ended.totals,
      draft: [],
      departures: [],
      transfers: ended.transfers,
      deadline: deadlineOf(ended),
      roster: expect.any(Array) as unknown,
    })
    const [first] = recordOf(ended).roster
    const player = ended.clubs[0]!.skaters[0]!
    expect(first).toEqual({
      playerId: player.id,
      clubId: ended.clubs[0]!.id,
      age: player.age,
      position: player.preferredPositions[0],
      level: playerLevel(player),
      // His contract as the Season ended (#165).
      contract: player.contract,
    })
    expect(recordOf(playToChampion(next)).departures).toEqual(next.departures)
    expect(() => recordOf(start)).toThrow(/no champion/)
  })

  it('makes every Player who stays a year older and rested', () => {
    const before = new Map(ended.clubs.flatMap(contractedOf).map((p) => [p.id, p]))
    const stayed = next.clubs.flatMap(contractedOf).filter((player) => before.has(player.id))
    // The market moves some Players to other Clubs (ADR-032), and the farm
    // turns over faster than an active Roster (ADR-036).
    expect(stayed.length).toBeGreaterThan(before.size * 0.7)
    for (const player of stayed) {
      expect(player.age).toBe(before.get(player.id)!.age + 1)
      expect(player.fatigue).toBe(0)
    }
  })

  it('develops every Player by the age he played at, on a stream of his own (ADR-022)', () => {
    const club = ended.clubs[0]!
    const games = ended.standings.find((row) => row.clubId === club.id)!.gamesPlayed
    const after = new Map(next.clubs.flatMap(contractedOf).map((p) => [p.id, p]))
    for (const player of contractedOf(club).filter((p) => after.has(p.id))) {
      const { skaters, goalies } = ended.totals.regular
      const dressed = (skaters[player.id] ?? goalies[player.id])?.gamesPlayed ?? 0
      // A regular for his affiliate develops as one (ADR-036).
      const expected = develop(player, createRng(SEED).fork(`develop:y1:${player.id}`), {
        regular: dressed * 2 >= games || regularOnFarm(club, player),
      })
      const developed = after.get(player.id)!
      expect(developed.attributes).toEqual(expected.attributes)
      expect(developed.provenance).toEqual(expected.provenance)
      expect(developed.potential).toBe(expected.potential)
    }
    const changed = ended.clubs
      .flatMap(contractedOf)
      .filter((p) => after.has(p.id))
      .filter((p) => JSON.stringify(after.get(p.id)!.attributes) !== JSON.stringify(p.attributes))
    expect(changed.length).toBeGreaterThan(after.size / 2)
  })

  it('lets some Players leave, and records who and why (ADR-023, ADR-027, ADR-032)', () => {
    const before = new Map(ended.clubs.flatMap(contractedOf).map((p) => [p.id, p]))
    const after = new Set(next.clubs.flatMap(contractedOf).map((p) => p.id))
    const gone = [...before.keys()].filter((id) => !after.has(id))
    const fromRosters = next.departures.filter((d) => d.reason !== 'rights-expired')
    expect(fromRosters.map((d) => d.playerId).sort()).toEqual(gone.sort())
    // About 3 a Club in the NHL (ADR-028), more with a farm (ADR-036); a small
    // league leans on its outside pool more.
    expect(gone.length).toBeGreaterThan(next.clubs.length)
    expect(gone.length).toBeLessThan(next.clubs.length * 10)
    for (const departure of fromRosters) {
      const player = before.get(departure.playerId)!
      expect(departure.clubId).toBe(player.clubId)
      expect(departure.age).toBe(player.age)
      expect(next.absent[departure.playerId]).toBeUndefined()
    }
    // Some Players sign with another Club in the market (ADR-032).
    const clubOf = new Map(next.clubs.flatMap(contractedOf).map((p) => [p.id, p.clubId]))
    expect(
      [...before.values()].some((p) => clubOf.has(p.id) && clubOf.get(p.id) !== p.clubId),
    ).toBe(true)
    // Rights expire only for the oldest class the league opened with (#90).
    const opening = new Map(ended.prospects.map((p) => [p.player.id, p]))
    for (const departure of next.departures.filter((d) => d.reason === 'rights-expired')) {
      expect(opening.get(departure.playerId)?.year).toBe(-2)
    }
  })

  it('fills every gap with a prospect or an undrafted Player, so each Club keeps its shape (ADR-036)', () => {
    const before = new Set(ended.clubs.flatMap(contractedOf).map((p) => p.id))
    for (const club of next.clubs) {
      // The active Roster the assistant keeps, and the rest on the farm.
      const defence = club.skaters.filter((s) => ['LD', 'RD'].includes(s.preferredPositions[0]!))
      expect(club.skaters.length - defence.length).toBe(ACTIVE_SHAPE.forwards)
      expect(defence.length).toBe(ACTIVE_SHAPE.defence)
      expect(club.goalies.length).toBe(ACTIVE_SHAPE.goalies)
      const all = contractedOf(club)
      const goalies = all.filter((p) => p.kind === 'goalie').length
      const allDefence = all.filter(
        (p) => p.kind === 'skater' && ['LD', 'RD'].includes(p.preferredPositions[0]!),
      ).length
      // The shape of its contracts, but for a Player or two moved through waivers at camp.
      expect(
        Math.abs(all.length - goalies - allDefence - ROSTER_SHAPE.forwards),
      ).toBeLessThanOrEqual(4)
      expect(Math.abs(allDefence - ROSTER_SHAPE.defence)).toBeLessThanOrEqual(4)
      expect(Math.abs(goalies - ROSTER_SHAPE.goalies)).toBeLessThanOrEqual(2)
      expect(all.length).toBeLessThanOrEqual(next.farmRules.contractsMax)
      for (const player of all) {
        if (before.has(player.id)) continue
        const drafted = next.draft.some((p) => p.playerId === player.id && p.clubId === club.id)
        const held = ended.prospects.some((p) => p.player.id === player.id)
        // Or a Player from outside the league signed in the market (ADR-032).
        const outside = player.id.startsWith('fa-y2-')
        expect(drafted || held || outside || player.id.startsWith(`${club.id}-y2-u`)).toBe(true)
        expect(player.clubId).toBe(club.id)
        expect(Object.values(player.provenance!).every((p) => p.source === 'generated')).toBe(true)
      }
    }
    const ids = next.clubs.flatMap(contractedOf).map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('has no departures before the first Season', () => {
    expect(start.departures).toEqual([])
  })

  it('starts the table, the counts and the schedule again', () => {
    expect(next.nextFixture).toBe(0)
    expect(next.playoffs).toBeNull()
    expect(next.standings.every((row) => row.gamesPlayed === 0)).toBe(true)
    expect(next.totals.regular.skaters).toEqual({})
    expect(next.fatigue).toEqual({})
    expect(next.lastPlayed).toEqual({})
    expect(next.goalieHistory).toEqual({})
    expect(next.fixtures).toHaveLength(start.fixtures.length)
  })

  it('draws the schedule from a stream of its own (D-08)', () => {
    expect(next.fixtures[0]!.seasonId).toBe(`s${SEED}-y2`)
    const pairs = (state: SeasonState) =>
      state.fixtures.slice(0, 50).map((f) => `${f.day}:${f.homeClubId}-${f.awayClubId}`)
    expect(pairs(next)).not.toEqual(pairs(start))
  })

  it('carries an absence over the summer by the calendar', () => {
    const [long, short] = ended.clubs[0]!.skaters.map((skater) => skater.id)
    const last = ended.fixtures.at(-1)!.day
    const after = nextSeason({ ...ended, absent: { [long!]: 365 + 20, [short!]: last + 5 } })
    expect(after.absent).toEqual({ [long!]: 20 })
  })

  it('keeps a Lineup that is still valid, and rebuilds one that is not with its Tactics', () => {
    // A Club whose Lineup lost nobody, to leaving or to the farm, keeps it.
    for (const club of next.clubs) {
      if (validateLineup(ended.lineups[club.id]!, club).length === 0) {
        expect(next.lineups[club.id]).toEqual(ended.lineups[club.id])
      } else {
        expect(validateLineup(next.lineups[club.id]!, club)).toEqual([])
        expect(next.lineups[club.id]!.tactics).toEqual(ended.lineups[club.id]!.tactics)
      }
    }
    const broken = ended.clubs[0]

    const gone = ended.lineups[broken!.id]!.lines[0].centre
    const tactics = { ...ended.lineups[broken!.id]!.tactics, matchup: 'exploit' as const }
    const shorter = {
      ...ended,
      clubs: ended.clubs.map((club) =>
        club.id === broken!.id
          ? { ...club, skaters: club.skaters.filter((skater) => skater.id !== gone) }
          : club,
      ),
      lineups: { ...ended.lineups, [broken!.id]: { ...ended.lineups[broken!.id]!, tactics } },
    }
    const rebuilt = nextSeason(shorter).lineups[broken!.id]!
    expect(JSON.stringify(rebuilt)).not.toContain(gone)
    expect(rebuilt.tactics).toEqual(tactics)
  })

  it('plays several Seasons in a row from one seed, however often it is stored', () => {
    let straight = next
    let reloaded = stored(next)
    for (let year = 2; year <= 3; year++) {
      straight = playToChampion(straight)
      // Stopped and reloaded on some day in the middle as well as between Seasons.
      for (let day = 0; day < 10; day++) reloaded = stored(advanceDay(reloaded).state)
      reloaded = playToChampion(reloaded)
      if (year < 3) {
        straight = nextSeason(straight)
        reloaded = stored(nextSeason(stored(reloaded)))
      }
    }
    expect(straight.year).toBe(3)
    expect(stored(straight)).toEqual(reloaded)
  })
})
