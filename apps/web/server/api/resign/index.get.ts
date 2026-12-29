import {
  askOf,
  budgetOf,
  expiringPlayers,
  isGoalie,
  MARKET,
  points,
  proposedReSignings,
  reSigningPayroll,
  savePercentage,
  type Player,
} from '@ahm/sim'

/**
 * The re-signing window (ADR-032, FR-40, #165): the Club's Players whose
 * contracts ran out, the role their ask is priced from, what each asks for every
 * term his Club may name, the assistant's re-signings and the Manager's own.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const { clubId, rosterSource, state: off } = await requireOffseason(manager.id)
  if (off.phase === 'draft') throw createError({ statusCode: 409, message: 'errors.draftFirst' })
  if (off.phase !== 'resign') {
    throw createError({ statusCode: 409, message: 'errors.reSigningClosed' })
  }
  const rules = off.ended.capRules
  const club = off.clubs.find((candidate) => candidate.id === clubId)!
  const byConfidence = rosterSource === 'file'
  const { skaters, goalies } = off.ended.totals.regular

  const lastSeason = (player: Player) => {
    if (isGoalie(player)) {
      const stats = goalies[player.id]
      return {
        gamesPlayed: stats?.gamesPlayed ?? 0,
        points: null,
        iceSeconds: null,
        savePercentage: stats && stats.shotsAgainst > 0 ? savePercentage(stats) : null,
      }
    }
    const stats = skaters[player.id]
    return {
      gamesPlayed: stats?.gamesPlayed ?? 0,
      points: stats ? points(stats) : 0,
      iceSeconds: stats && stats.gamesPlayed > 0 ? stats.iceTimeSeconds / stats.gamesPlayed : null,
      savePercentage: null,
    }
  }
  const terms = Array.from({ length: rules.maxTerm.ownClub }, (_, i) => i + 1)

  return {
    year: off.year,
    clubName: club.name,
    currency: rules.upperLimit,
    floor: rules.lowerLimit,
    budget: budgetOf(club),
    maxTerm: rules.maxTerm.ownClub,
    restrictedUntil: rules.restrictedUntil,
    // The chance an unrestricted Player re-signed tests the market instead (ADR-032).
    testRate: MARKET.testRate,
    payroll: reSigningPayroll(off, clubId, []).before,
    players: expiringPlayers(off, clubId).map((player) => {
      const place = off.expiring[player.id]!
      return {
        ...rosterView(player, byConfidence),
        goalie: isGoalie(player),
        expired: contractView(player.contract),
        // His place in his group across the league by last Season's role, from 1 (ADR-030).
        rank: place.rank + 1,
        regulars: place.regulars,
        lastSeason: lastSeason(player),
        drawn: askOf(off, player.id).years,
        asks: terms.map((years) => {
          const ask = askOf(off, player.id, years)
          return { years, capHit: ask.capHit, onExpiry: ask.onExpiry }
        }),
      }
    }),
    proposal: proposedReSignings(off, clubId),
    declared: off.reSignings[clubId] ?? null,
  }
})
