import { beforeAll, describe, expect, it } from 'vitest'
import { renderCareer, renderClubHistory } from '../src/cli/format.js'
import {
  leadingScorer,
  simulateSeason,
  simulateSeasons,
  type SimulatedRun,
} from '../src/cli/season.js'
import {
  careerTotals,
  clubHistory,
  goalieCareer,
  skaterCareer,
  type PlayoffResult,
} from '../src/stats/history.js'
import { points } from '../src/stats/match.js'
import { SMALL_SEASON } from './support/league.js'

/** Season history and Player careers, read from the records of a run (#86), in the small Competition. */

const { structure, playoffs: bracket } = SMALL_SEASON
const DIVISION_SIZE = structure.divisions[0]!.clubIds.length
const ROUNDS = bracket.winsPerRound.length
const QUALIFIED = 2 ** ROUNDS

describe('Season history and careers', () => {
  let run: SimulatedRun

  beforeAll(async () => {
    run = await simulateSeasons(4, 2, undefined, SMALL_SEASON)
  })

  it('keeps one record for each Season, in order', () => {
    expect(run.seasons.map((season) => [season.year, season.seasonId])).toEqual([
      [1, 's4'],
      [2, 's4-y2'],
    ])
  })

  it('keeps each rostered Player’s contract as the Season ended (#165)', () => {
    for (const [i, season] of run.seasons.entries()) {
      const contracts = new Map(run.contracts[i]!.map((e) => [e.playerId, e.contract]))
      expect(season.roster.length).toBeGreaterThan(0)
      for (const entry of season.roster) {
        expect(entry.contract).toBeDefined()
        expect(entry.contract).toEqual(contracts.get(entry.playerId))
      }
    }
  })

  it('gives each Club one line a Season, with its places and how far it went', () => {
    const lines = run.clubs.map((club) => clubHistory(run.seasons, club.id))
    for (const history of lines) expect(history.map((line) => line.year)).toEqual([1, 2])

    for (const [i, season] of run.seasons.entries()) {
      const ofSeason = lines.map((history) => history[i]!)
      expect(ofSeason.map((line) => line.leagueRank).sort((a, b) => a - b)).toEqual(
        run.clubs.map((_, rank) => rank + 1),
      )
      expect(
        ofSeason.every((line) => line.divisionRank >= 1 && line.divisionRank <= DIVISION_SIZE),
      ).toBe(true)

      const results = ofSeason.map((line) => line.playoffs)
      const count = (test: (result: PlayoffResult) => boolean) => results.filter(test).length
      expect(count((r) => r.kind === 'missed')).toBe(run.clubs.length - QUALIFIED)
      expect(count((r) => r.kind === 'champion')).toBe(1)
      // The Clubs in are halved each round, and one loses the final.
      for (let round = 1; round <= ROUNDS; round++) {
        expect(count((r) => r.kind === 'lost' && r.round === round)).toBe(QUALIFIED / 2 ** round)
      }
      const champion = ofSeason.find((line) => line.playoffs.kind === 'champion')!
      expect(champion.row.clubId).toBe(season.champion)
    }
  })

  it('gives a Player one line for each Season they played, summing to their career', () => {
    const id = leadingScorer(run)
    const career = skaterCareer(run.seasons, id)
    expect(career.map((line) => line.regular)).toEqual(
      run.seasons.map((season) => season.totals.regular.skaters[id]),
    )
    const total = careerTotals(career).regular!
    expect(points(total)).toBe(career.reduce((sum, line) => sum + points(line.regular!), 0))
    expect(total.gamesPlayed).toBe(career.reduce((sum, line) => sum + line.regular!.gamesPlayed, 0))
  })

  it('has no line for a Season in which a Player did not play', () => {
    // Regular Season or playoffs: a Goalie may play only in the playoffs.
    const played = new Set(
      run.seasons.flatMap((season) => [
        ...Object.keys(season.totals.regular.goalies),
        ...Object.keys(season.totals.playoffs.goalies),
      ]),
    )
    const idle = run.clubs.flatMap((club) => club.goalies).find((goalie) => !played.has(goalie.id))
    if (idle) expect(goalieCareer(run.seasons, idle.id)).toEqual([])
    expect(skaterCareer(run.seasons, 'nobody')).toEqual([])
    expect(careerTotals([])).toEqual({ regular: null, playoffs: null })
  })

  it('keeps the last regular Season as simulateSeason gives the first (#90)', async () => {
    const [run, season] = await Promise.all([
      simulateSeasons(4, 1, undefined, SMALL_SEASON),
      simulateSeason(4, undefined, SMALL_SEASON),
    ])
    const { clubs, lineups, fixtures, matches } = season
    expect(run.last).toEqual({ clubs, lineups, fixtures, matches, season: season.season })
  })

  it('prints a Club history and a career', () => {
    const club = run.clubs[0]!
    const history = renderClubHistory(run, club.id)
    expect(history).toContain(club.name)
    expect(history.split('\n').length).toBeGreaterThanOrEqual(4)

    const id = leadingScorer(run)
    const player = run.players.get(id)!
    const career = renderCareer(run, id)
    expect(career).toContain(player.lastName)
    expect(career).toContain('Total')

    const goalie = run.clubs[0]!.goalies[0]!
    expect(renderCareer(run, goalie.id)).toContain('SV%')
  })
})
