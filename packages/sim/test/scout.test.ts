import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  GOALIE_ATTRIBUTE_KEYS,
  SKATER_ATTRIBUTE_KEYS,
  type GoalieAttributes,
  type SkaterAttributes,
} from '../src/domain/attributes.js'
import { playerLevel, type Goalie, type Player, type Skater } from '../src/domain/player.js'
import { uniformProvenance } from '../src/domain/provenance.js'
import { NO_SCOUTING, type ScoutingState } from '../src/domain/scouting.js'
import { potentialDrift } from '../src/develop/index.js'
import { contractedOf } from '../src/farm/index.js'
import {
  assignmentViolations,
  assistantAssignments,
  afterSeason,
  confidenceAfter,
  expNeg,
  newYear,
  Scout,
  scoutedRange,
  SCOUTING,
  spreadAt,
  withAssignments,
  type PlayerView,
  type ScoutInput,
} from '../src/scout/index.js'
import {
  addOffseasonScoutingAssignments,
  addScoutingAssignments,
  assistantLineup,
  advanceDay,
  contractedSeason,
  endSeason,
  InvalidScoutingError,
  isSeasonOver,
  offseasonScoutingViolations,
  proposedMoves,
  proposedReSignings,
  runDraft,
  runReSigning,
  scoutOf,
  scoutingViolations,
  tradeMarketOf,
  startNextSeason,
  startSeason,
  type Offseason,
  type SeasonState,
  type UncontractedSeason,
} from '../src/season/index.js'
import { assistantTrades } from '../src/trade/index.js'
import { SMALL_SEASON } from './support/league.js'

/** Each Club's view of a Player, and scouting in a Season (ADR-035, #149). */

function skater(id: string, overrides: Partial<Skater> = {}): Skater {
  const attributes = Object.fromEntries(
    SKATER_ATTRIBUTE_KEYS.map((key) => [key, 10]),
  ) as unknown as SkaterAttributes
  return {
    id,
    clubId: 'own',
    firstName: 'A',
    lastName: id,
    age: 27,
    potential: 12,
    handedness: 'left',
    fatigue: 0,
    kind: 'skater',
    preferredPositions: ['C'],
    attributes,
    ...overrides,
  }
}

function scout(input: Partial<ScoutInput> = {}): Scout {
  return new Scout({
    seed: 7,
    scouting: NO_SCOUTING,
    gamesNow: () => 0,
    drift: potentialDrift,
    ...input,
  })
}

const watching = (clubId: string, playerId: string, amount: number): ScoutingState => ({
  ...NO_SCOUTING,
  watched: { [clubId]: { [playerId]: amount } },
})

describe('the narrowing', () => {
  it('computes e^-x with + - * / only, as Math.exp does to 12 places', () => {
    for (const x of [0, 0.01, 0.4, 0.5, 0.51, 1, 2.5, 7, 25, 100]) {
      expect(expNeg(x)).toBeCloseTo(Math.exp(-x), 12)
    }
  })

  it('starts from the confidence of the source and closes towards 1', () => {
    expect(confidenceAfter(0.25, 0)).toBeCloseTo(0.25, 12)
    expect(confidenceAfter(0.25, 40)).toBeCloseTo(1 - 0.75 * Math.exp(-1), 12)
    expect(spreadAt(confidenceAfter(0.25, 0))).toBeCloseTo(3.75, 12)
    expect(spreadAt(confidenceAfter(0.95, 0))).toBeCloseTo(0.25, 12)
  })

  it('narrows a Club view as it watches a Player, and only that Club view', () => {
    const player = skater('p1')
    const before = scout().view('other', player)
    const after = scout({ scouting: watching('other', 'p1', SCOUTING.player) }).view(
      'other',
      player,
    )
    expect(before.attributes.shooting!.spread).toBeCloseTo(3.75, 12)
    expect(after.attributes.shooting!.spread).toBeCloseTo(3.75 * Math.exp(-1), 12)
    expect(after.observed).toBe(40)
    const third = scout({ scouting: watching('other', 'p1', SCOUTING.player) }).view(
      'third',
      player,
    )
    expect(third.attributes.shooting!.spread).toBeCloseTo(3.75, 12)
  })

  it('counts a league Fixture once for every Club and three times for his own', () => {
    const player = skater('p1', { clubId: 'own' })
    const seen = scout({ scouting: { ...NO_SCOUTING, games: { p1: 10 } }, gamesNow: () => 5 })
    expect(seen.observed('other', player)).toBe(15)
    expect(seen.observed('own', player)).toBe(45)
  })

  it('starts each attribute from its own provenance', () => {
    const player = skater('p1', {
      provenance: {
        ...uniformProvenance(SKATER_ATTRIBUTE_KEYS, 'generated'),
        speed: { source: 'measured', confidence: 0.95 },
      },
    })
    const view = scout().view('other', player)
    expect(view.attributes.speed!.spread).toBeCloseTo(0.25, 12)
    expect(view.attributes.passing!.spread).toBeCloseTo(3.75, 12)
  })
})

describe('the estimate', () => {
  it('is the same from the same seed, and another from another', () => {
    const player = skater('p1')
    expect(scout().view('other', player)).toEqual(scout().view('other', player))
    expect(scout({ seed: 8 }).view('other', player)).not.toEqual(scout().view('other', player))
  })

  it('differs between two Clubs looking at one Player', () => {
    const player = skater('p1')
    const one = scout().view('a', player).attributes
    const two = scout().view('b', player).attributes
    expect(SKATER_ATTRIBUTE_KEYS.some((key) => one[key]!.value !== two[key]!.value)).toBe(true)
  })

  it('shows a range centred on the estimate, which is not the truth', () => {
    const errors: number[] = []
    let offCentre = 0
    for (let i = 0; i < 400; i++) {
      const player = skater(`p${i}`)
      const view = scout().view('other', player)
      for (const key of SKATER_ATTRIBUTE_KEYS) {
        const estimate = view.attributes[key]!
        errors.push((estimate.value - 10) / estimate.spread)
        const range = scoutedRange(estimate)
        if ((range.low + range.high) / 2 !== 10) offCentre++
        expect(range.low).toBeLessThanOrEqual(Math.round(estimate.value))
        expect(range.high).toBeGreaterThanOrEqual(Math.round(estimate.value))
      }
    }
    // The error has a mean of 0 and a standard deviation of 1 spread, and is bounded by sqrt(12).
    const mean = errors.reduce((sum, e) => sum + e, 0) / errors.length
    const sd = Math.sqrt(errors.reduce((sum, e) => sum + (e - mean) ** 2, 0) / errors.length)
    expect(Math.abs(mean)).toBeLessThan(0.05)
    expect(sd).toBeGreaterThan(0.95)
    expect(sd).toBeLessThan(1.05)
    expect(Math.max(...errors.map(Math.abs))).toBeLessThanOrEqual(Math.sqrt(12))
    // Most ranges are not centred on the truth.
    expect(offCentre / errors.length).toBeGreaterThan(0.5)
  })

  it('moves with the Player when he develops, at the same error', () => {
    const player = skater('p1')
    const grown = skater('p1', {
      attributes: { ...player.attributes, shooting: 13, passing: 12 },
    })
    const before = scout().view('other', player).attributes
    const after = scout().view('other', grown).attributes
    expect(after.shooting!.value - before.shooting!.value).toBeCloseTo(3, 12)
    expect(after.passing!.value - before.passing!.value).toBeCloseTo(2, 12)
    expect(after.speed!.value).toBe(before.speed!.value)
  })

  it('keeps every estimate on the scale', () => {
    for (let i = 0; i < 200; i++) {
      const low = skater(`low${i}`, {
        attributes: Object.fromEntries(
          SKATER_ATTRIBUTE_KEYS.map((key) => [key, 1]),
        ) as unknown as SkaterAttributes,
        potential: 1,
      })
      const view = scout().view('other', low)
      for (const estimate of [...Object.values(view.attributes), view.potential]) {
        expect(estimate.value).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it('gives a Player as the Club sees him, everything else as he is', () => {
    const player = skater('p1')
    const seen = scout().seen('other', player)
    const view = scout().view('other', player)
    expect(seen.attributes.shooting).toBe(view.attributes.shooting!.value)
    expect(seen.potential).toBe(view.potential.value)
    expect(seen.id).toBe('p1')
    expect(seen.age).toBe(player.age)
  })

  it('sees a Skater whole after a Goalie of the same id, as a generated fill may be (#151)', () => {
    const state: ScoutingState = { ...NO_SCOUTING }
    const { id, clubId, firstName, lastName, age, potential, handedness, fatigue } =
      skater('fill-1')
    const goalie: Goalie = {
      ...{ id, clubId, firstName, lastName, age, potential, handedness, fatigue },
      kind: 'goalie',
      attributes: Object.fromEntries(
        GOALIE_ATTRIBUTE_KEYS.map((key) => [key, 10]),
      ) as unknown as GoalieAttributes,
    }
    scout({ scouting: state }).view('other', goalie)
    const after = scout({ scouting: state }).view('other', skater('fill-1'))
    const fresh = scout({ scouting: { ...NO_SCOUTING } }).view('other', skater('fill-1'))
    expect(after).toEqual(fresh)
    for (const estimate of Object.values(after.attributes)) {
      expect(Number.isFinite(estimate.value)).toBe(true)
    }
  })
})

describe('the spread of potential', () => {
  it('never narrows below how far development can still move it, under 23', () => {
    const young = skater('p1', { age: 18 })
    const view = scout({ scouting: watching('other', 'p1', 100_000) }).view('other', young)
    expect(view.attributes.shooting!.spread).toBeLessThan(0.001)
    expect(potentialDrift(young)).toBeGreaterThan(3.5)
    expect(view.potential.spread).toBe(potentialDrift(young))
  })

  it('narrows as an attribute does once potential has settled', () => {
    const settled = skater('p1', { age: 23 })
    expect(potentialDrift(settled)).toBe(0)
    const view = scout({ scouting: watching('other', 'p1', 100_000) }).view('other', settled)
    expect(view.potential.spread).toBeLessThan(0.001)
  })

  it('starts from the confidence of a generated value whatever the source of the attributes', () => {
    const measured = skater('p1', {
      provenance: uniformProvenance(SKATER_ATTRIBUTE_KEYS, 'measured'),
    })
    expect(scout().view('other', measured).potential.spread).toBeCloseTo(3.75, 12)
  })
})

describe('assignments', () => {
  const knows = (id: string) => id.startsWith('p')
  const open = { year: 2, playerIds: ['c1', 'c2'] }

  it('are refused past the year number, for a Player not in the league, or for a class not open', () => {
    const full = withAssignments(
      NO_SCOUTING,
      'a',
      Array.from({ length: 11 }, (_, i) => ({ kind: 'player' as const, playerId: `p${i}` })),
      null,
    )
    expect(
      assignmentViolations(
        full,
        'a',
        [
          { kind: 'player', playerId: 'x1' },
          { kind: 'class', year: 3 },
        ],
        knows,
        open,
      ),
    ).toEqual([
      { kind: 'tooMany', count: 13, max: 12 },
      { kind: 'unknownPlayer', playerId: 'x1' },
      { kind: 'noClass', year: 3 },
    ])
    expect(assignmentViolations(full, 'a', [{ kind: 'class', year: 2 }], knows, open)).toEqual([])
    expect(assignmentViolations(full, 'b', [{ kind: 'class', year: 2 }], knows, null)).toEqual([
      { kind: 'noClass', year: 2 },
    ])
  })

  it('observe at once, a class every prospect in it, and add up', () => {
    const made = withAssignments(
      NO_SCOUTING,
      'a',
      [
        { kind: 'player', playerId: 'p1' },
        { kind: 'player', playerId: 'p1' },
        { kind: 'class', year: 2 },
      ],
      open,
    )
    expect(made.watched).toEqual({ a: { p1: 80, c1: 10, c2: 10 } })
    expect(made.assignments.a).toHaveLength(3)
  })

  it('by the assistant: four on an open class and eight on the best ranked, eight alone without a class', () => {
    const ranked = Array.from({ length: 20 }, (_, i) => `p${i}`)
    const withClass = assistantAssignments(open, ranked)
    expect(withClass.filter((a) => a.kind === 'class')).toHaveLength(4)
    expect(
      withClass.filter((a) => a.kind === 'player').map((a) => a.kind === 'player' && a.playerId),
    ).toEqual(ranked.slice(0, 8))
    expect(assistantAssignments(null, ranked)).toHaveLength(8)
  })

  it('start again in a new year, and what is kept of those who left is dropped', () => {
    const scouting = afterSeason(
      withAssignments(NO_SCOUTING, 'a', [{ kind: 'player', playerId: 'p1' }], null),
      { p1: 20, p2: 3, gone: 50 },
    )
    expect(scouting.games).toEqual({ p1: 20, p2: 3, gone: 50 })
    const next = newYear(afterSeason(scouting, { p1: 5 }), (id) => id !== 'gone')
    expect(next).toEqual({ games: { p1: 25, p2: 3 }, watched: { a: { p1: 40 } }, assignments: {} })
  })
})

describe('scouting in a Season', () => {
  let opening: SeasonState
  let ended: SeasonState
  let off: Offseason

  beforeAll(async () => {
    opening = await startSeason(31, undefined, SMALL_SEASON)
    let current = opening
    while (!isSeasonOver(current)) current = advanceDay(current).state
    ended = current
    off = endSeason(ended)
  })

  it('opens with the assistant scouting eight of the other Clubs Players for every Club', () => {
    for (const club of opening.clubs) {
      const made = opening.scouting.assignments[club.id]!
      expect(made).toHaveLength(8)
      const own = new Set(contractedOf(club).map((p) => p.id))
      for (const assignment of made) {
        expect(assignment.kind).toBe('player')
        if (assignment.kind === 'player') expect(own.has(assignment.playerId)).toBe(false)
      }
    }
  })

  it('narrows every Club view of those who play, more for their own Club', () => {
    const club = ended.clubs[0]!
    const player = club.skaters.find(
      (p) => (ended.totals.regular.skaters[p.id]?.gamesPlayed ?? 0) > 5,
    )!
    const other = ended.clubs[1]!.id
    const games =
      (ended.totals.regular.skaters[player.id]?.gamesPlayed ?? 0) +
      (ended.totals.playoffs.skaters[player.id]?.gamesPlayed ?? 0)
    const watched = ended.scouting.watched[other]?.[player.id] ?? 0
    // In the Season, from its totals; between Seasons, folded in.
    expect(scoutOf(ended).observed(other, player)).toBe(games + watched)
    expect(scoutOf(ended).observed(club.id, player)).toBe(3 * games)
    expect(scoutOf(opening).observed(club.id, player)).toBe(0)
    expect(off.scouting.games[player.id]).toBe(games)
    const view = (s: SeasonState) => scoutOf(s).view(other, player).attributes.shooting!.spread
    expect(view(ended)).toBeLessThan(view(opening))
  })

  it('starts a new scouting year with the Offseason, and the assistant scouts the class at the draft', () => {
    expect(off.scouting.assignments).toEqual({})
    const drafted = runDraft(off)
    for (const club of off.clubs) {
      const made = drafted.scouting.assignments[club.id]!
      expect(made.filter((a) => a.kind === 'class')).toHaveLength(4)
      expect(made.filter((a) => a.kind === 'player')).toHaveLength(8)
    }
    // Every prospect of the class is watched 40 by every Club.
    const prospect = off.draftClass[0]!.id
    expect(drafted.scouting.watched[off.clubs[0]!.id]![prospect]).toBe(40)
  })

  it('leaves a Club that made its own assignments to them', () => {
    const clubId = off.clubs[0]!.id
    const declared = addOffseasonScoutingAssignments(off, clubId, [
      { kind: 'class', year: off.year },
    ])
    const drafted = runDraft(declared)
    expect(drafted.scouting.assignments[clubId]).toEqual([{ kind: 'class', year: off.year }])
    // The class is closed once the draft is made.
    expect(
      offseasonScoutingViolations(drafted, clubId, [{ kind: 'class', year: off.year }]),
    ).toEqual([{ kind: 'noClass', year: off.year }])
  })

  it('carries scouting into the next Season, where a Manager adds assignments and is refused as data', () => {
    const clubId = off.clubs[0]!.id
    // A Club that made one assignment keeps eleven for the Season; the assistant spent the others'.
    const declared = addOffseasonScoutingAssignments(off, clubId, [
      { kind: 'class', year: off.year },
    ])
    const next = startNextSeason(declared)
    expect(next.scouting.games).toEqual(off.scouting.games)
    const made = next.scouting.assignments[clubId]!.length
    expect(made).toBe(1)
    expect(
      scoutingViolations(next, next.clubs[1]!.id, [
        { kind: 'player', playerId: next.clubs[0]!.skaters[0]!.id },
      ]),
    ).toEqual([{ kind: 'tooMany', count: 13, max: 12 }])
    const target = next.clubs[1]!.skaters[0]!.id
    const after = addScoutingAssignments(next, clubId, [{ kind: 'player', playerId: target }])
    expect(after.scouting.assignments[clubId]).toHaveLength(made + 1)
    expect(after.scouting.watched[clubId]![target]).toBe(
      (next.scouting.watched[clubId]?.[target] ?? 0) + SCOUTING.player,
    )
    expect(scoutingViolations(next, clubId, [{ kind: 'player', playerId: 'nobody' }])).toEqual(
      expect.arrayContaining([{ kind: 'unknownPlayer', playerId: 'nobody' }]),
    )
    expect(() =>
      addScoutingAssignments(next, clubId, [{ kind: 'class', year: next.year + 1 }]),
    ).toThrow(InvalidScoutingError)
  })

  it('reads a Season stored before scouting as one with nothing observed', () => {
    const stored: Partial<SeasonState> = { ...opening }
    delete stored.scouting
    expect(contractedSeason(stored as UncontractedSeason).scouting).toEqual(NO_SCOUTING)
  })

  describe('is honest (Phase 3 gate, #154)', () => {
    /** Every estimate a decision reads is the one first seen, whatever the truth is later. */
    const freezeEstimates = () => {
      const frozen = new Map<string, PlayerView>()
      return vi.spyOn(Scout.prototype, 'seen').mockImplementation(function <P extends Player>(
        this: Scout,
        clubId: string,
        player: P,
      ): P {
        const key = `${clubId}|${player.id}`
        let view = frozen.get(key)
        if (!view) frozen.set(key, (view = this.view(clubId, player)))
        const attributes = Object.fromEntries(
          Object.entries(view.attributes).map(([name, estimate]) => [name, estimate.value]),
        )
        return { ...player, attributes: attributes as never, potential: view.potential.value }
      })
    }

    /** Every Player a phase between Seasons holds, wherever he is. */
    const withTruth = (state: Offseason, change: (p: Player) => Player): Offseason => {
      const each = <P extends Player>(p: P): P => change(p) as P
      return {
        ...state,
        clubs: state.clubs.map((c) => ({
          ...c,
          skaters: c.skaters.map(each),
          goalies: c.goalies.map(each),
          ...(c.farm ? { farm: c.farm.map(each) } : {}),
        })),
        prospects: state.prospects.map((p) => ({ ...p, player: each(p.player) })),
        draftClass: state.draftClass.map(each),
        undrafted: state.undrafted.map(each),
        freeAgents: state.freeAgents.map((a) => ({ ...a, player: each(a.player) })),
      }
    }

    it('changes no assistant decision when the truth changes and every estimate is held fixed', () => {
      // Every estimate is the one first seen, whatever the truth is later.
      const spy = freezeEstimates()
      try {
        const decide = (state: Offseason) => {
          const drafted = runDraft(state)
          const reSigned = runReSigning(drafted)
          return {
            picks: drafted.picks,
            reSignings: state.clubs.map((c) => proposedReSignings(drafted, c.id)),
            moves: state.clubs.map((c) => proposedMoves(reSigned, c.id)),
          }
        }
        const before = decide(off)
        // Each Club's best Skater as he is becomes the league's worst, and its worst its best.
        const swing = new Map<string, number>()
        for (const club of off.clubs) {
          const byLevel = [...club.skaters].sort((a, b) => playerLevel(b) - playerLevel(a))
          swing.set(byLevel[0]!.id, 1)
          swing.set(byLevel.at(-1)!.id, 20)
        }
        const changed = withTruth(off, (p) => {
          const to = swing.get(p.id)
          if (to === undefined) return p
          const attributes = Object.fromEntries(Object.keys(p.attributes).map((k) => [k, to]))
          return { ...p, attributes: attributes as never, potential: to }
        })
        expect(decide(changed)).toEqual(before)
      } finally {
        spy.mockRestore()
      }
    })

    it('changes no trade or Lineup in a Season when the truth changes and every estimate is held fixed', async () => {
      // The first day the assistant proposes a trade, with a deadline to trade up to.
      const format = {
        ...SMALL_SEASON,
        farm: {
          ...SMALL_SEASON.farm,
          deadline: { ...SMALL_SEASON.farm.deadline, daysBeforeEnd: 10 },
        },
      }
      let mid = await startSeason(7, undefined, format)
      while (assistantTrades(tradeMarketOf(mid)).length === 0 && !isSeasonOver(mid)) {
        mid = advanceDay(mid).state
      }
      const spy = freezeEstimates()
      try {
        const decide = (state: SeasonState) => ({
          trades: assistantTrades(tradeMarketOf(state)),
          lineups: state.clubs.map((c) =>
            assistantLineup(state, c.id, state.lineups[c.id]!.tactics),
          ),
        })
        const before = decide(mid)
        expect(before.trades.length).toBeGreaterThan(0)
        // Each Club's best Skater as he is becomes the league's worst, and its
        // worst its best: the league's talent changes too, not only who has it.
        const swing = new Map<string, number>()
        for (const club of mid.clubs) {
          const byLevel = [...club.skaters].sort((a, b) => playerLevel(b) - playerLevel(a))
          swing.set(byLevel[0]!.id, 1)
          swing.set(byLevel.at(-1)!.id, 20)
        }
        const change = <P extends Player>(p: P): P => {
          const to = swing.get(p.id)
          if (to === undefined) return p
          const attributes = Object.fromEntries(Object.keys(p.attributes).map((k) => [k, to]))
          return { ...p, attributes: attributes as never, potential: to }
        }
        const changed: SeasonState = {
          ...mid,
          clubs: mid.clubs.map((c) => ({
            ...c,
            skaters: c.skaters.map(change),
            goalies: c.goalies.map(change),
            ...(c.farm ? { farm: c.farm.map(change) } : {}),
          })),
        }
        expect(decide(changed)).toEqual(before)
      } finally {
        spy.mockRestore()
      }
    })

    it('holds the truth inside the range for at least 80% of attributes, whatever the confidence', () => {
      for (const confidence of [0.25, 0.5, 0.75, 0.9]) {
        for (const games of [0, 20, 82]) {
          let inside = 0
          let shown = 0
          const watcher = scout({ gamesNow: () => games })
          for (let i = 0; i < 300; i++) {
            const player = skater(`h${i}`, {
              provenance: uniformProvenance(SKATER_ATTRIBUTE_KEYS, 'derived', confidence),
            })
            const view = watcher.view('other', player)
            for (const estimate of Object.values(view.attributes)) {
              const { low, high } = scoutedRange(estimate)
              shown++
              if (low <= 10 && 10 <= high) inside++
            }
          }
          expect(
            inside / shown,
            `confidence ${confidence}, ${games} Fixtures`,
          ).toBeGreaterThanOrEqual(0.8)
        }
      }
    })

    it('narrows the range of a Player who plays Season by Season, for every Club', () => {
      for (const club of ended.clubs) {
        for (const player of [...ended.clubs[0]!.skaters, ...ended.clubs[1]!.goalies]) {
          const spreads = [1, 2, 3].map((seasons) => {
            const played = afterSeason(NO_SCOUTING, { [player.id]: 60 * seasons })
            return scout({ scouting: played }).view(club.id, player).attributes
          })
          for (const key of Object.keys(spreads[0]!)) {
            expect(spreads[1]![key]!.spread).toBeLessThan(spreads[0]![key]!.spread)
            expect(spreads[2]![key]!.spread).toBeLessThan(spreads[1]![key]!.spread)
          }
        }
      }
    })

    it('never shows potential under 23 narrower than development can still move it', () => {
      for (const age of [18, 19, 20, 21, 22]) {
        const young = skater(`y${age}`, { age })
        for (const amount of [0, 400, 4000]) {
          const view = scout({ scouting: watching('other', young.id, amount) }).view('other', young)
          expect(view.potential.spread).toBeGreaterThanOrEqual(potentialDrift(young))
        }
      }
    })

    it('shows two Clubs that scouted a Player differently different estimates', () => {
      const player = skater('two')
      const scouting: ScoutingState = {
        ...NO_SCOUTING,
        watched: { a: { two: 120 }, b: { two: 0 } },
      }
      const look = scout({ scouting })
      expect(look.view('a', player).attributes).not.toEqual(look.view('b', player).attributes)
      expect(look.view('a', player).observed).not.toBe(look.view('b', player).observed)
    })
  })
})
