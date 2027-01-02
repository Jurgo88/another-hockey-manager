import {
  advanceDay,
  endSeason,
  freeAgentAsk,
  isSeasonOver,
  MARKET,
  maxOfferTerm,
  offerViolations,
  proposedOffers,
  runRosterMoves,
  startSeason,
  type Offseason,
} from '@ahm/sim'
import { beforeAll, describe, expect, it } from 'vitest'
import { offersOf, offersThisRound, OFFER_SHARES, publicAgents } from '../server/utils/market'
import { SMALL_SEASON } from '../../../packages/sim/test/support/league'

/** The free-agent market as the application reads it (#169). */

describe('the market as a Manager sees it', () => {
  let off: Offseason
  beforeAll(async () => {
    let state = await startSeason(5, undefined, SMALL_SEASON)
    while (!isSeasonOver(state)) state = advanceDay(state).state
    off = runRosterMoves(endSeason(state))
  })
  const clubId = () => off.clubs[0]!.id

  it('opens with free agents, each shown by public facts only', () => {
    expect(off.phase).toBe('market')
    const agents = publicAgents(off, clubId())
    expect(agents.length).toBe(off.freeAgents.length)
    expect(agents.length).toBeGreaterThan(0)
    for (const agent of agents) {
      for (const hidden of ['attributes', 'level', 'potential', 'provenance', 'contract']) {
        expect(agent).not.toHaveProperty(hidden)
      }
      expect(JSON.stringify(agent)).not.toMatch(/attributes|potential/)
      // What he asks of this Club, for every term it may offer.
      expect(agent.asks.map((a) => a.years)).toEqual(
        Array.from({ length: maxOfferTerm(off, agent.id, clubId()) }, (_, i) => i + 1),
      )
      if (agent.origin !== 'league') expect(agent.role).toBeNull()
    }
  })

  it('prices an offer at a step of the ask, within the band', () => {
    const agent = off.freeAgents[0]!.player
    const ask = freeAgentAsk(off, agent.id, 1).capHit
    const { minimum, maximum } = off.ended.capRules
    for (const share of OFFER_SHARES) {
      const [offer] = offersOf(off, { offers: [{ playerId: agent.id, years: 1, share }] })!
      expect(offer!.capHit).toBeGreaterThanOrEqual(Math.max(minimum, ask * MARKET.band.low) - 1e-12)
      expect(offer!.capHit).toBeLessThanOrEqual(Math.min(maximum, ask * MARKET.band.high) + 1e-12)
    }
    // Not a list, a share between the steps, a term that is no whole number.
    expect(offersOf(off, { offers: 'all' })).toBeNull()
    expect(offersOf(off, { offers: [{ playerId: agent.id, years: 1, share: 1.02 }] })).toBeNull()
    expect(offersOf(off, { offers: [{ playerId: agent.id, years: 1.5, share: 1 }] })).toBeNull()
    // A Player who is no free agent is priced at nothing, and the rules name him.
    const stranger = offersOf(off, { offers: [{ playerId: 'nobody', years: 1, share: 1 }] })!
    expect(offerViolations(off, clubId(), stranger)).toContainEqual({
      kind: 'notFreeAgent',
      playerId: 'nobody',
    })
  })

  it("shows the assistant's offers until the Manager declares his own", () => {
    expect(offersThisRound(off, clubId())).toEqual(proposedOffers(off, clubId()))
    // Declaring none leaves only the offers to its own Players testing the market.
    const declared = { ...off, offers: { [clubId()]: [] } }
    const standing = off.freeAgents.filter((a) => a.standing?.clubId === clubId())
    expect(offersThisRound(declared, clubId()).map((o) => o.playerId)).toEqual(
      standing.map((a) => a.player.id),
    )
  })
})
