import { budgetOf, displayName, marketPayroll, marketRoom, MARKET, rosterGaps } from '@ahm/sim'

/**
 * The market page (ADR-032, #169): the round, every free agent as public facts
 * with what he asks of the Manager's Club, its offers this round (its own if
 * declared, the assistant's otherwise), the room and payroll they leave, and
 * who has signed where so far.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const { clubId, state: off } = await requireOffseason(manager.id)
  if (off.phase !== 'market' && off.phase !== 'closed') {
    throw createError({ statusCode: 409, message: 'errors.marketNotOpen' })
  }
  const rules = off.ended.capRules
  const club = off.clubs.find((c) => c.id === clubId)!
  const open = off.phase === 'market'
  const offers = open ? offersThisRound(off, clubId) : []
  const names = new Map(
    [...off.clubs, ...off.ended.clubs].flatMap((c) =>
      [...c.skaters, ...c.goalies].map((p) => [p.id, p] as const),
    ),
  )
  const clubNames = new Map(off.clubs.map((c) => [c.id, c.name]))
  return {
    year: off.year,
    open,
    round: off.round,
    clubId,
    clubName: club.name,
    currency: rules.upperLimit,
    floor: rules.lowerLimit,
    budget: budgetOf(club),
    band: MARKET.band,
    shares: OFFER_SHARES,
    payroll: marketPayroll(off, clubId, offers),
    room: marketRoom(off, clubId),
    gaps: rosterGaps(off, clubId),
    agents: open ? publicAgents(off, clubId) : [],
    declared: open && off.offers[clubId] !== undefined,
    offers: offers.map((offer) => ({ ...offer, share: shareOf(off, offer) })),
    signings: [...off.signings].reverse().map((s) => {
      const player = names.get(s.playerId)
      return {
        round: s.round,
        playerId: s.playerId,
        name: player ? displayName(player) : s.playerId,
        clubId: s.clubId,
        clubName: clubNames.get(s.clubId) ?? s.clubId,
      }
    }),
  }
})
