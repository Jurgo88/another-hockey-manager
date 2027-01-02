import { beforeAll, describe, expect, it } from 'vitest'
import { assistantRanking, movesViolations } from '../src/draft/index.js'
import {
  advanceDay,
  draftClock,
  draftNoticesOf,
  draftUntil,
  endNoticesOf,
  endSeason,
  InvalidMovesError,
  isSeasonOver,
  makePick,
  marketPayroll,
  marketRoom,
  marketRound,
  maxOfferTerm,
  offseasonScoutOf,
  offseasonTradablePicksOf,
  offseasonTradeViolations,
  proposedMoves,
  proposedOffers,
  runDraft,
  runMarket,
  runReSigning,
  runRosterMoves,
  setOffers,
  setRosterMoves,
  startNextSeason,
  startNoticesOf,
  startSeason,
  type Offseason,
  type SeasonState,
} from '../src/season/index.js'
import { SMALL_SEASON } from './support/league.js'

/** What the moves between Seasons are kept to (ADR-036). */
const LIMITS = {
  contractsMax: SMALL_SEASON.farm.contractsMax,
  loanedUntil: SMALL_SEASON.farm.loanedUntil,
}
import { contractedOf } from '../src/farm/index.js'

/** The draft room and the notices between Seasons (ADR-028 amendment, #92). */

function played(state: SeasonState): SeasonState {
  let current = state
  while (!isSeasonOver(current)) current = advanceDay(current).state
  return current
}

let off: Offseason

/** Those of a Club whose contracts ran out after the Season. */
const expiredOf = (o: Offseason, clubId: string): string[] =>
  o.ended.clubs
    .filter((c) => c.id === clubId)
    .flatMap(contractedOf)
    .map((p) => p.id)
    .filter((id) => id in o.expiring)

beforeAll(async () => {
  off = endSeason(played(await startSeason(31, undefined, SMALL_SEASON)))
})

describe('the draft room', () => {
  it('stops when a Club is on the clock, the picks before it made for the others', () => {
    // Without traded picks, each Club uses its own place (ADR-033).
    const plain = { ...off, pickOwners: {} }
    const clubId = off.order[3]!
    const room = draftUntil(plain, clubId)
    expect(draftClock(room)).toMatchObject({ pick: 4, round: 1, clubId })
    expect(room.picks.map((pick) => pick.clubId)).toEqual(off.order.slice(0, 3))
    expect(room.phase).toBe('draft')
    // The drafted are held at once, and leave the class.
    for (const pick of room.picks) {
      expect(room.prospects.some((p) => p.player.id === pick.playerId)).toBe(true)
      expect(room.draftClass.some((p) => p.id === pick.playerId)).toBe(false)
    }
  })

  it('is the same draft pick by pick as at once, with the same choices', () => {
    const clubId = off.order[2]!
    let room = off
    for (;;) {
      room = draftUntil(room, clubId)
      if (!draftClock(room)) break
      // The prospect the assistant would take, as the Club sees the class (ADR-035).
      const scout = offseasonScoutOf(room)
      const seen = room.draftClass.map((p) => scout.seen(clubId, p))
      room = makePick(room, clubId, assistantRanking(seen)[0]!.id)
    }
    const done = runDraft(room)
    const atOnce = runDraft(off)
    expect(done.picks).toEqual(atOnce.picks)
    expect(done.prospects).toEqual(atOnce.prospects)
    expect(startNextSeason(done)).toEqual(startNextSeason(off))
  })

  it('takes the prospect a Manager chooses, any Manager alike (D-04)', () => {
    // Whoever holds the first pick, after any trade (ADR-033).
    const clubId = draftClock(off)!.clubId
    const late = assistantRanking(off.draftClass).at(-1)!
    const room = makePick(draftUntil(off, clubId), clubId, late.id)
    expect(room.picks[0]).toMatchObject({ pick: 1, round: 1, clubId, playerId: late.id })
    expect(room.prospects.find((p) => p.player.id === late.id)?.player.clubId).toBe(clubId)
    // The rest of the draft goes on without him.
    expect(runDraft(room).picks.filter((p) => p.playerId === late.id)).toHaveLength(1)
  })

  it('refuses a pick out of turn, or of a prospect not in the class', () => {
    const first = draftClock(off)!.clubId
    const second = off.order.find((clubId) => clubId !== first)
    const room = draftUntil(off, first)
    expect(() => makePick(room, second!, room.draftClass[0]!.id)).toThrow(/not Club/)
    expect(() => makePick(room, first, 'nobody')).toThrow(/Not in the class/)
    expect(draftClock(runDraft(off))).toBeNull()
  })
})

describe('moves that break the rules, as data', () => {
  it('names the rule and the Player', () => {
    const drafted = runReSigning(runDraft(off))
    const club = drafted.clubs[0]!
    const stranger = drafted.prospects.find((p) => p.player.clubId !== club.id)!.player.id
    expect(
      movesViolations(
        club,
        drafted.prospects,
        { callUps: [stranger], releases: ['nobody'] },
        LIMITS,
      ),
    ).toEqual([
      { kind: 'notProspect', playerId: stranger },
      { kind: 'notOnRoster', playerId: 'nobody' },
    ])
    const someone = club.skaters[0]!.id
    expect(
      movesViolations(
        club,
        drafted.prospects,
        { callUps: [], releases: [someone, someone] },
        LIMITS,
      ),
    ).toContainEqual({
      kind: 'releasedTwice',
      playerId: someone,
    })
    try {
      setRosterMoves(drafted, club.id, { callUps: [stranger], releases: [] })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidMovesError)
      expect((error as InvalidMovesError).violations).toEqual([
        { kind: 'notProspect', playerId: stranger },
      ])
    }
  })
})

describe('notices between Seasons', () => {
  it('tell each Club who left it after the Season, and whose rights it lost', () => {
    const all = off.clubs.flatMap((club) => endNoticesOf(off, club.id))
    const left = off.departures.filter((d) => d.reason === 'retired' || d.reason === 'unsigned')
    expect(all.filter((n) => n.kind === 'retired' || n.kind === 'unsigned')).toHaveLength(
      left.length,
    )
    expect(all.filter((n) => n.kind === 'rightsExpired')).toHaveLength(off.undrafted.length)
    expect(left.length).toBeGreaterThan(0)
  })

  it('tell each Club whom it drafted', () => {
    const drafted = runReSigning(runDraft(off))
    for (const club of drafted.clubs) {
      const notices = draftNoticesOf(drafted, club.id)
      expect(notices.map((n) => n.playerId)).toEqual(
        drafted.picks.filter((p) => p.clubId === club.id).map((p) => p.playerId),
      )
    }
  })

  it('name everyone who arrives as the next Season starts, and everyone released', () => {
    const drafted = runReSigning(runDraft(off))
    const next = startNextSeason(drafted)
    let calledUp = 0
    for (const club of next.clubs) {
      const notices = startNoticesOf(drafted, next, club.id)
      // A Player who tested the market and came back did not arrive.
      const ended = drafted.ended.clubs.find((c) => c.id === club.id)!
      // Everyone a Club holds, active Roster and farm (ADR-036).
      const before = new Set(contractedOf(ended).map((p) => p.id))
      const arrived = contractedOf(club)
        .filter((p) => !before.has(p.id))
        .map((p) => p.id)
      expect(
        notices
          .filter((n) => n.kind === 'calledUp' || n.kind === 'joined')
          .map((n) => n.playerId)
          .sort(),
      ).toEqual(arrived.sort())
      const proposal = proposedMoves(drafted, club.id)
      expect(
        notices
          .filter((n) => n.kind === 'calledUp')
          .map((n) => n.playerId)
          .sort(),
      ).toEqual([...proposal.callUps].sort())
      expect(
        notices
          .filter((n) => n.kind === 'released')
          .map((n) => n.playerId)
          .sort(),
      ).toEqual([...proposal.releases].sort())
      calledUp += proposal.callUps.length
    }
    expect(calledUp).toBeGreaterThan(0)
  })

  it('tell each Club what became of those it let go or released: signed elsewhere, or unsigned (#165)', () => {
    const drafted = runReSigning(runDraft(off))
    const next = startNextSeason(drafted)
    const market = runMarket(drafted)
    let told = 0
    for (const club of next.clubs) {
      const notices = startNoticesOf(drafted, next, club.id)
      const released = market.rosterMoves[club.id]?.released ?? []
      const left = new Set([...expiredOf(drafted, club.id), ...released])
      expect(
        notices
          .filter((n) => n.kind === 'signedElsewhere')
          .map((n) => [n.playerId, n.kind === 'signedElsewhere' ? n.clubId : ''])
          .sort(),
      ).toEqual(
        market.signings
          .filter((s) => left.has(s.playerId) && s.clubId !== club.id)
          .map((s) => [s.playerId, s.clubId])
          .sort(),
      )
      expect(
        notices
          .filter((n) => n.kind === 'unsigned')
          .map((n) => n.playerId)
          .sort(),
      ).toEqual(
        market.departures
          .filter((d) => d.reason === 'unsigned' && left.has(d.playerId))
          .map((d) => d.playerId)
          .sort(),
      )
      told += notices.filter((n) => n.kind === 'signedElsewhere' || n.kind === 'unsigned').length
    }
    expect(told).toBeGreaterThan(0)
  })

  it('count a class drafted only as the Season starts as called up, not joined', () => {
    const next = startNextSeason(off)
    const atOnce = runDraft(off)
    for (const club of next.clubs) {
      expect(startNoticesOf(off, next, club.id)).toEqual(startNoticesOf(atOnce, next, club.id))
    }
  })
})

describe('the market, round by round (#169)', () => {
  let market: Offseason
  beforeAll(() => {
    market = runRosterMoves(runReSigning(runDraft(off)))
  })

  it('is the market played at once when nobody declares, round after round', () => {
    expect(market.phase).toBe('market')
    let stepped = market
    while (stepped.phase === 'market') stepped = marketRound(stepped)
    expect(stepped).toEqual(runMarket(market))
  })

  it("makes a Club's declared offers in place of the assistant's, any Manager alike (D-04)", () => {
    // A Club the assistant would have offer to someone not its own.
    const club = market.clubs.find((c) =>
      proposedOffers(market, c.id).some(
        (o) => market.freeAgents.find((a) => a.player.id === o.playerId)?.standing?.clubId !== c.id,
      ),
    )!
    const next = marketRound(setOffers(market, club.id, []))
    // Only its offers to its own Players testing the market stand in the first round.
    const standing = new Set(
      market.freeAgents.filter((a) => a.standing?.clubId === club.id).map((a) => a.player.id),
    )
    const signed = next.signings.filter((s) => s.clubId === club.id && s.round === 1)
    expect(signed.every((s) => standing.has(s.playerId))).toBe(true)
    const signedByAssistant = marketRound(market).signings.filter((s) => s.clubId === club.id)
    expect(signedByAssistant.length).toBeGreaterThan(0)
  })

  it('names the room, the payroll offers leave and the longest term a Club may offer', () => {
    const club = market.clubs[0]!
    const room = marketRoom(market, club.id)
    expect(Math.min(room.forward, room.defence, room.goalie)).toBeGreaterThanOrEqual(0)
    const offers = proposedOffers(market, club.id)
    const payroll = marketPayroll(market, club.id, offers)
    expect(marketPayroll(market, club.id, []).after).toBeCloseTo(payroll.before)
    expect(payroll.after).toBeGreaterThanOrEqual(payroll.before)
    const { maxTerm } = market.ended.capRules
    const agent = market.freeAgents.find((a) => a.origin === 'league')!
    const other = market.clubs.find((c) => c.id !== agent.player.clubId)!
    expect(maxOfferTerm(market, agent.player.id, agent.player.clubId)).toBe(maxTerm.ownClub)
    expect(maxOfferTerm(market, agent.player.id, other.id)).toBe(maxTerm.otherClub)
  })

  it('closes trades while its rounds are played, and opens them once it has closed', () => {
    const [x, y] = market.clubs
    const pick = offseasonTradablePicksOf(market, x!.id)[0]!
    const trade = {
      sides: [
        { clubId: x!.id, players: [], prospects: [], picks: [pick] },
        { clubId: y!.id, players: [], prospects: [], picks: [] },
      ],
    } as const
    expect(offseasonTradeViolations(market, trade)).toEqual([{ kind: 'closed' }])
    const closed = runMarket(market)
    expect(closed.phase).toBe('closed')
    expect(offseasonTradeViolations(closed, trade)).not.toContainEqual({ kind: 'closed' })
  })
})
