import { marketRound } from '@ahm/sim'

/**
 * Plays one round of the market (ADR-032): the Manager's offers if he declared
 * them, the assistant's otherwise, and every other Club's. Says what became of
 * each offer of his Club: taken, taken elsewhere, or not yet.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  const off = season.state
  if (off.phase !== 'market') throw createError({ statusCode: 409, message: 'errors.marketClosed' })
  const offers = offersThisRound(off, season.clubId)
  const next = marketRound(off)
  await saveOffseason(season, next)
  const clubNames = new Map(next.clubs.map((c) => [c.id, c.name]))
  const taken = new Map(
    next.signings.filter((s) => s.round === off.round).map((s) => [s.playerId, s.clubId]),
  )
  return {
    round: off.round,
    closed: next.phase === 'closed',
    results: offers.map((offer) => {
      const clubId = taken.get(offer.playerId)
      return {
        playerId: offer.playerId,
        outcome: clubId === undefined ? 'free' : clubId === season.clubId ? 'signed' : 'elsewhere',
        clubName: clubId === undefined ? null : (clubNames.get(clubId) ?? clubId),
      }
    }),
  }
})
