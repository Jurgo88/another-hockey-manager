import { beforeAll, describe, expect, it } from 'vitest'
import { pickKey, type Trade } from '../src/domain/trade.js'
import { isGoalie, positionGroup } from '../src/domain/player.js'
import { validateLineup } from '../src/engine/lineup.js'
import { farmOf } from '../src/domain/club.js'
import { contractedOf, withActive } from '../src/farm/index.js'
import { deadCharge } from '../src/generate/contracts.js'
import {
  advanceDay,
  countedPayroll,
  deadlineOf,
  floorPayroll,
  draftClock,
  endSeason,
  isRegularSeasonOver,
  isSeasonOver,
  offseasonTradablePicksOf,
  offseasonTradePayroll,
  proposeOffseasonTrade,
  proposeTrade,
  proposedMoves,
  retainable,
  runDraft,
  runReSigning,
  setManagesTrades,
  setOffseasonManagesTrades,
  setRosterMoves,
  startSeason,
  tradablePicksOf,
  tradeMarketOf,
  tradeNotices,
  tradePayroll,
  tradeViolations,
  type SeasonState,
} from '../src/season/index.js'
import { playoffChance, TRADE, TradeMarket } from '../src/trade/index.js'
import { SMALL_SEASON } from './support/league.js'

/** Trades (ADR-033, #138). */

/** The small league's Season is shorter than the NHL's 40 days from its deadline to its end. */
const FORMAT = {
  ...SMALL_SEASON,
  farm: { ...SMALL_SEASON.farm, deadline: { ...SMALL_SEASON.farm.deadline, daysBeforeEnd: 10 } },
}

const side = (clubId: string, more: Partial<Trade['sides'][0]> = {}) => ({
  clubId,
  players: [],
  prospects: [],
  picks: [],
  ...more,
})

describe('the chance of the playoffs', () => {
  it('is even on the line, and sharper as Fixtures run out', () => {
    expect(playoffChance(0, 40)).toBeCloseTo(0.5)
    expect(playoffChance(5, 40)).toBeGreaterThan(0.5)
    expect(playoffChance(5, 4)).toBeGreaterThan(playoffChance(5, 40))
    expect(playoffChance(-5, 4)).toBeLessThan(playoffChance(-5, 40))
    expect(playoffChance(-1, 0)).toBe(0)
  })
})

describe('a trade during a Season', () => {
  let start: SeasonState
  let mid: SeasonState
  beforeAll(async () => {
    start = await startSeason(7, undefined, FORMAT)
    mid = start
    // Into the Season, a few days before the deadline.
    while (mid.fixtures[mid.nextFixture]!.day < deadlineOf(mid) - 6) mid = advanceDay(mid).state
  })

  const clubs = () => [mid.clubs[0]!, mid.clubs[1]!] as const
  const someone = (index: number) => {
    const club = clubs()[index]!
    // The cheapest Skater of its active Roster: a trade of him fits under any cap.
    return [...club.skaters]
      .filter((p) => p.contract && p.contract.years >= 1)
      .sort((p, q) => p.contract!.capHit - q.contract!.capHit)[0]!
  }

  it('is refused for what a Club does not hold, and for picks it does not own', () => {
    const [x, y] = clubs()
    const theirs = someone(1)
    expect(
      tradeViolations(mid, { sides: [side(x.id, { players: [theirs.id] }), side(y.id)] }),
    ).toContainEqual({ kind: 'notHeld', clubId: x.id, id: theirs.id })
    const pick = { year: mid.year + 1, round: 1, clubId: y.id }
    expect(
      tradeViolations(mid, { sides: [side(x.id, { picks: [pick] }), side(y.id)] }),
    ).toContainEqual({
      kind: 'pickNotOwned',
      clubId: x.id,
      pick,
    })
    const far = { year: mid.year + 4, round: 1, clubId: x.id }
    expect(
      tradeViolations(mid, { sides: [side(x.id, { picks: [far] }), side(y.id)] }),
    ).toContainEqual({
      kind: 'pickOutOfRange',
      pick: far,
    })
  })

  it('is refused when it leaves a Club below the floor during the regular Season (#156)', () => {
    const [x, y] = [start.clubs[0]!, start.clubs[1]!]
    // As the Season opens, a Club giving away its dearest Skaters for nothing.
    const dearest = [...x.skaters]
      .filter((p) => (p.contract?.years ?? 0) >= 1)
      .sort((p, q) => q.contract!.capHit - p.contract!.capHit)
      .slice(0, 6)
    const charity: Trade = {
      sides: [side(x.id, { players: dearest.map((p) => p.id) }), side(y.id)],
    }
    const left = floorPayroll(start, x) - dearest.reduce((sum, p) => sum + p.contract!.capHit, 0)
    expect(left).toBeLessThan(start.capRules.lowerLimit)
    expect(tradeViolations(start, charity)).toContainEqual({ kind: 'belowFloor', clubId: x.id })
    // The Club receiving them takes nothing away from its own payroll.
    expect(tradeViolations(start, charity)).not.toContainEqual({ kind: 'belowFloor', clubId: y.id })
  })

  it('keeps at most half a cap hit, and never takes it below the minimum', () => {
    const [x, y] = clubs()
    const dearest = [...x.skaters].sort((p, q) => q.contract!.capHit - p.contract!.capHit)[0]!
    const over: Trade = {
      sides: [side(x.id, { players: [dearest.id], retained: { [dearest.id]: 0.6 } }), side(y.id)],
    }
    expect(tradeViolations(mid, over)).toContainEqual({
      kind: 'retainedTooMuch',
      playerId: dearest.id,
      share: 0.6,
      max: 0.5,
    })
    expect(retainable(mid.capRules, dearest)).toBe(0.5)
    // The cheapest is paid the minimum: nothing of it can be kept.
    expect(retainable(mid.capRules, someone(0))).toBeCloseTo(0)
  })

  it('is closed from the deadline', () => {
    const [x, y] = clubs()
    const trade: Trade = { sides: [side(x.id, { players: [someone(0).id] }), side(y.id)] }
    expect(tradeViolations(mid, trade, deadlineOf(mid))).toEqual([{ kind: 'closed' }])
  })

  it('moves a Player with his contract, less what is kept, which his old Club pays as dead money', () => {
    // To the Club with the most room under the cap.
    const x = mid.clubs[0]!
    const y = [...mid.clubs.slice(1)].sort(
      (p, q) => countedPayroll(mid, p) - countedPayroll(mid, q),
    )[0]!
    // The cheapest paid at least twice the minimum, so that half can be kept.
    const player = [...x.skaters]
      .filter((p) => p.contract!.capHit >= 2 * mid.capRules.minimum)
      .sort((p, q) => p.contract!.capHit - q.contract!.capHit)[0]!
    const pick = { year: mid.year + 1, round: 1, clubId: y.id }
    const trade: Trade = {
      sides: [
        side(x.id, { players: [player.id], retained: { [player.id]: 0.5 } }),
        side(y.id, { picks: [pick] }),
      ],
    }
    expect(tradeViolations(mid, trade)).toEqual([])
    // Declared by both: a Manager answering for his Club.
    const managed = setManagesTrades(mid, y.id, true)
    const { state, made } = proposeTrade(managed, trade, true)
    expect(made).toBe(true)
    const moved = contractedOf(state.clubs.find((c) => c.id === y.id)!).find(
      (p) => p.id === player.id,
    )!
    expect(moved.clubId).toBe(y.id)
    expect(moved.contract!.capHit).toBeCloseTo(player.contract!.capHit / 2)
    expect(moved.contract!.retained).toBe(true)
    expect(deadCharge(state.deadMoney[x.id])).toBeCloseTo(
      deadCharge(mid.deadMoney[x.id]) + player.contract!.capHit / 2,
    )
    expect(state.pickOwners[pickKey(pick)]).toBe(x.id)
    expect(state.transfers.at(-1)).toMatchObject({
      playerId: player.id,
      fromClubId: x.id,
      toClubId: y.id,
      kind: 'trade',
    })
    // A contract retained once is not retained again.
    const again: Trade = {
      sides: [side(y.id, { players: [player.id], retained: { [player.id]: 0.5 } }), side(x.id)],
    }
    expect(tradeViolations(state, again)).toContainEqual({
      kind: 'retainedTwice',
      playerId: player.id,
    })
  })

  it("is answered by the other Club's assistant, or by its Manager when he trades himself", () => {
    // A Club far enough above the floor to give a Player away (CBA 50.5(c)(i)).
    const y = [...mid.clubs].sort((a, b) => floorPayroll(mid, b) - floorPayroll(mid, a))[0]!
    const x = mid.clubs.find((c) => c.id !== y.id)!
    // Its cheapest Skater: a trade of him fits under any cap.
    const cheapest = [...y.skaters]
      .filter((p) => p.contract && p.contract.years >= 1)
      .sort((p, q) => p.contract!.capHit - q.contract!.capHit)[0]!
    // Nothing for a Player: no assistant gains by it.
    const gift: Trade = { sides: [side(x.id), side(y.id, { players: [cheapest.id] })] }
    expect(proposeTrade(mid, gift).made).toBe(false)
    expect(tradeMarketOf(mid).accepts(gift, y.id)).toBe(false)
    // A Manager who trades himself declares his answer; the assistant's does not count for him.
    const managed = setManagesTrades(mid, y.id, true)
    expect(proposeTrade(managed, gift).made).toBe(false)
    expect(proposeTrade(managed, gift, true).made).toBe(true)
  })

  it("answers a proposal by the rules of the assistant's own search (#167)", () => {
    const { ctx } = tradeMarketOf(mid)
    // The rules over a gain given: what each Club gains by any trade.
    const asIf = (chance: number, gains: (clubId: string) => number = () => 0.05, more = {}) => {
      const market = new TradeMarket({ ...ctx, chance: () => chance, ...more })
      market.gain = (_trade, clubId) => gains(clubId)
      return market
    }
    const [x, y] = clubs()
    // During a Season a seller offers the Players with a short contract, and no Goalie.
    const offered = contractedOf(y).filter((p) => asIf(0.1).offers(p))
    expect(offered.length).toBeGreaterThan(0)
    expect(offered.every((p) => !isGoalie(p) && p.contract!.years <= TRADE.offeredYears)).toBe(true)
    const player = offered[0]!
    const goalie = y.goalies[0]!
    const theirs = contractedOf(x).find((p) => !isGoalie(p))!
    const [pick, ours] = [tradablePicksOf(mid, x.id)[0]!, tradablePicksOf(mid, y.id)[0]!]
    const sale: Trade = {
      sides: [side(x.id, { picks: [pick] }), side(y.id, { players: [player.id] })],
    }
    // Only a Club out of the race sells.
    expect(asIf(0.1).accepts(sale, y.id)).toBe(true)
    expect(asIf(0.5).accepts(sale, y.id)).toBe(false)
    expect(asIf(0.9).accepts(sale, y.id)).toBe(false)
    // It asks the answer at least, more the further the deadline is, and its share of the gain.
    expect(asIf(0.1, () => TRADE.answer * 0.9).accepts(sale, y.id)).toBe(false)
    const early = asIf(0.1, () => 0.05, { toDeadline: 0.5 })
    expect(early.asked()).toBeGreaterThan(0.05)
    expect(early.accepts(sale, y.id)).toBe(false)
    expect(asIf(0.1, (id) => (id === y.id ? 0.05 : 0.1)).accepts(sale, y.id)).toBe(false)
    // A Goalie it does not offer during a Season, whatever it is paid.
    const forGoalie: Trade = { sides: [sale.sides[0], side(y.id, { players: [goalie.id] })] }
    expect(asIf(0.1).accepts(forGoalie, y.id)).toBe(false)
    // Its search trades a Player for a payment: no Player for a Player, no trade without one.
    const swap: Trade = {
      sides: [side(x.id, { players: [theirs.id] }), side(y.id, { players: [player.id] })],
    }
    const picksOnly: Trade = { sides: [sale.sides[0], side(y.id, { picks: [ours] })] }
    for (const chance of [0.1, 0.5, 0.9]) {
      expect(asIf(chance).accepts(swap, y.id)).toBe(false)
      expect(asIf(chance).accepts(picksOnly, y.id)).toBe(false)
    }
    // Only a Club in the race buys, for the answer at least.
    const purchase: Trade = {
      sides: [side(x.id, { players: [theirs.id] }), side(y.id, { picks: [ours] })],
    }
    expect(asIf(0.9).accepts(purchase, y.id)).toBe(true)
    expect(asIf(0.9, () => TRADE.answer * 0.9).accepts(purchase, y.id)).toBe(false)
    expect(asIf(0.5).accepts(purchase, y.id) || asIf(0.1).accepts(purchase, y.id)).toBe(false)
    // Between Seasons any Club sells and buys anyone, for the answer at least.
    const between = (gain: number) =>
      asIf(0.5, () => gain, { now: 1, between: true, toDeadline: 0 })
    for (const trade of [sale, forGoalie, swap, picksOnly, purchase])
      expect(between(0.05).accepts(trade, y.id)).toBe(true)
    expect(between(TRADE.answer * 0.9).accepts(picksOnly, y.id)).toBe(false)
    // A Season's first day is of the Season: with the whole of it ahead, nobody sells yet.
    const first = tradeMarketOf(start)
    expect(first.ctx.now).toBe(1)
    expect(first.ctx.between).toBe(false)
    expect(start.clubs.some((c) => first.sells(c.id) || first.buys(c.id))).toBe(false)
  })

  it("leaves no Player in his old Club's Lineup once a call-up can take his place (#160)", () => {
    // A Club far enough above the floor to give a Player away (CBA 50.5(c)(i)).
    const held = [...mid.clubs].sort((a, b) => floorPayroll(mid, b) - floorPayroll(mid, a))[0]!
    const y = [...mid.clubs]
      .filter((c) => c.id !== held.id)
      .sort((p, q) => countedPayroll(mid, p) - countedPayroll(mid, q))[0]!
    const lineup = mid.lineups[held.id]!
    const dressedBy = (s: SeasonState, clubId: string) =>
      s.lineups[clubId]!.lines.flatMap((line) => [line.leftWing, line.centre, line.rightWing])
    // Its spares on the farm: nobody is left on the active Roster to replace a dressed Player.
    const x = withActive(
      held,
      new Set([
        lineup.starter,
        lineup.backup,
        ...dressedBy(mid, held.id),
        ...lineup.pairings.flatMap((p) => [p.leftDefence, p.rightDefence]),
      ]),
    )
    const before = { ...mid, clubs: mid.clubs.map((c) => (c.id === x.id ? x : c)) }
    // Its cheapest dressed forward: a trade of him fits under any cap.
    const out = x.skaters
      .filter((p) => positionGroup(p) === 'forward')
      .sort((p, q) => p.contract!.capHit - q.contract!.capHit)[0]!
    const trade: Trade = { sides: [side(x.id, { players: [out.id] }), side(y.id)] }
    const managed = setManagesTrades(setManagesTrades(before, x.id, true), y.id, true)
    const { state, made, violations } = proposeTrade(managed, trade, true)
    expect(violations).toEqual([])
    expect(made).toBe(true)
    // With no spare he stays, as an injured Player does (FR-27)...
    expect(dressedBy(state, x.id)).toContain(out.id)
    // ...until the day's call-ups bring one.
    const next = advanceDay(state).state
    expect(dressedBy(next, x.id)).not.toContain(out.id)
    expect(new Set(dressedBy(next, x.id)).size).toBe(12)
  })

  it('calls up a Goalie when a trade leaves a Club with one, and plays on (#167)', () => {
    // The assistant trades no Goalie during a Season; a Manager may. A Club with
    // room under the cap gives its backup for a Skater.
    const byRoom = [...mid.clubs].sort((p, q) => countedPayroll(mid, p) - countedPayroll(mid, q))
    const [x, y] = [byRoom[0]!, byRoom[1]!]
    const backup = mid.lineups[x.id]!.backup
    const skater = [...y.skaters]
      .filter((p) => (p.contract?.years ?? 0) >= 1)
      .sort((p, q) => p.contract!.capHit - q.contract!.capHit)[0]!
    expect(farmOf(x).some(isGoalie)).toBe(true)
    const trade: Trade = {
      sides: [side(x.id, { players: [backup] }), side(y.id, { players: [skater.id] })],
    }
    const managed = setManagesTrades(setManagesTrades(mid, x.id, true), y.id, true)
    const { state, made, violations } = proposeTrade(managed, trade, true)
    expect(violations).toEqual([])
    expect(made).toBe(true)
    const after = state.clubs.find((c) => c.id === x.id)!
    expect(after.goalies).toHaveLength(2)
    expect(after.goalies.map((g) => g.id)).not.toContain(backup)
    expect(validateLineup(state.lineups[x.id]!, after)).toEqual([])
    // The days after play, with the Goalie he became in the Lineup.
    let next = state
    for (let i = 0; i < 3; i++) next = advanceDay(next).state
    expect(next.lineups[x.id]!.backup).not.toBe(backup)
  })

  it('names the picks a Club may trade, and what a trade leaves its cap charge at (#167)', () => {
    const [x, y] = clubs()
    const picks = tradablePicksOf(mid, x.id)
    const rounds = mid.draftFormat.rounds
    const owned = [1, 2, 3].flatMap((ahead) =>
      Array.from({ length: rounds }, (_, r) =>
        mid.clubs.filter((c) => {
          const ref = { year: mid.year + ahead, round: r + 1, clubId: c.id }
          return (mid.pickOwners[pickKey(ref)] ?? c.id) === x.id
        }),
      ).flat(),
    )
    expect(picks).toHaveLength(owned.length)
    expect(picks.every((p) => p.year > mid.year && p.year <= mid.year + 3)).toBe(true)
    const player = someone(1)
    const trade: Trade = { sides: [side(x.id), side(y.id, { players: [player.id] })] }
    const mine = tradePayroll(mid, trade, x.id)
    const theirs = tradePayroll(mid, trade, y.id)
    expect(mine.after).toBeGreaterThan(mine.before)
    expect(theirs.after).toBeLessThan(theirs.before)
  })

  it('tells both Clubs who left and who joined', () => {
    const [x, y] = clubs()
    const trade: Trade = {
      sides: [side(x.id, { players: ['p1'] }), side(y.id, { players: ['p2'] })],
    }
    expect(tradeNotices([trade], x.id, 9)).toEqual([
      { kind: 'traded', day: 9, playerId: 'p1', clubId: y.id },
      { kind: 'acquired', day: 9, playerId: 'p2', fromClubId: y.id },
    ])
    expect(tradeNotices([trade], 'other', 9)).toEqual([])
  })

  it('never has the assistant trade a Club whose Manager trades himself', () => {
    const managed = setManagesTrades(start, start.clubs[0]!.id, true)
    let state = managed
    while (!isRegularSeasonOver(state)) state = advanceDay(state).state
    const id = start.clubs[0]!.id
    expect(
      state.transfers.filter(
        (t) => t.kind === 'trade' && (t.fromClubId === id || t.toClubId === id),
      ),
    ).toEqual([])
  })
})

describe('trades between Seasons', () => {
  it("drops a Club's Roster moves that a trade leaves naming a Player gone (#167)", async () => {
    let state = await startSeason(7, undefined, FORMAT)
    while (!isSeasonOver(state)) state = advanceDay(state).state
    const off = runReSigning(runDraft(endSeason(state)))
    expect(off.phase).toBe('roster')
    const [x, y] = [off.clubs[0]!, off.clubs[1]!]
    // The Manager releases nobody the assistant would not, and keeps them declared.
    const declared = setRosterMoves(off, x.id, proposedMoves(off, x.id))
    const releases = new Set(proposedMoves(off, x.id).releases)
    const player = [...x.skaters]
      .filter(
        (p) => (p.contract?.years ?? 0) >= 1 && !(p.id in off.expiring) && !releases.has(p.id),
      )
      .sort((p, q) => p.contract!.capHit - q.contract!.capHit)[0]!
    const payroll = offseasonTradePayroll(
      declared,
      {
        sides: [side(x.id, { players: [player.id] }), side(y.id)],
      },
      x.id,
    )
    expect(payroll.after).toBeLessThan(payroll.before)
    const managed = setOffseasonManagesTrades(declared, y.id, true)
    expect(managed.ended.managedTrades).toContain(y.id)
    // Moves naming a Player the Club no longer holds give way to the assistant's.
    const releasing = setRosterMoves(off, x.id, {
      ...proposedMoves(off, x.id),
      releases: [...proposedMoves(off, x.id).releases, player.id],
    })
    const { off: traded, made } = proposeOffseasonTrade(
      setOffseasonManagesTrades(releasing, y.id, true),
      { sides: [side(x.id, { players: [player.id] }), side(y.id)] },
      true,
    )
    expect(made).toBe(true)
    expect(traded.moves[x.id]).toBeUndefined()
  })

  it('names the picks of the draft about to be held until its first pick (#167)', async () => {
    let state = await startSeason(7, undefined, FORMAT)
    while (!isSeasonOver(state)) state = advanceDay(state).state
    const off = endSeason(state)
    const id = off.clubs[0]!.id
    const years = (o: typeof off) => new Set(offseasonTradablePicksOf(o, id).map((p) => p.year))
    expect(years(off)).toEqual(new Set([off.year, off.year + 1, off.year + 2]))
    expect(years(runDraft(off))).toEqual(new Set([off.year + 1, off.year + 2, off.year + 3]))
  })

  it('lets the owner of a traded pick use it in the draft', async () => {
    let state = await startSeason(7, undefined, FORMAT)
    while (!isSeasonOver(state)) state = advanceDay(state).state
    const off = endSeason(state)
    const [x, y] = [off.clubs[0]!.id, off.clubs[1]!.id]
    const pick = { year: off.year, round: 1, clubId: y }
    const owner = off.pickOwners[pickKey(pick)] ?? y
    // Whoever owns it, it goes to another Club, by its Manager's declaration.
    const to = owner === x ? off.clubs[2]!.id : x
    const managed = { ...off, ended: setManagesTrades(off.ended, to, true) }
    const {
      off: traded,
      made,
      violations,
    } = proposeOffseasonTrade(managed, { sides: [side(owner, { picks: [pick] }), side(to)] }, true)
    expect(violations).toEqual([])
    expect(made).toBe(true)
    expect(traded.pickOwners[pickKey(pick)]).toBe(to)
    const drafted = runDraft(traded)
    const used = drafted.picks.find((p) => p.round === 1 && (p.fromClubId ?? p.clubId) === y)!
    expect(used.clubId).toBe(to)
    expect(used.fromClubId).toBe(y)
    expect(draftClock(drafted)).toBeNull()
  })
})
