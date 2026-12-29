import {
  averagedClubSalaries,
  budgetOf,
  countedPayroll,
  displayName,
  farmOf,
  naturalPosition,
  offseasonPayroll,
  playoffCapCharge,
  projectedCapCharges,
  type Club,
  type Contract,
  type DeadMoney,
  type Player,
} from '@ahm/sim'

/**
 * The Club's payroll against the cap, its floor and its budget (ADR-031,
 * ADR-034, #165): every contract it holds, its dead money, and what it has
 * signed for the Seasons ahead. During a Season, what the cap has charged so far
 * and where the regular Season is heading; between Seasons, the payroll for the
 * Season ahead as the windows count it.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  const { clubId } = season

  const playing = season.phase === 'season'
  const state = playing ? season.state : season.state.ended
  // Between Seasons, the Club as it stands in the windows, not as the Season ended.
  const clubs: readonly Club[] = season.state.clubs
  const club = clubs.find((candidate) => candidate.id === clubId)!
  const rules = state.capRules
  const dead: readonly DeadMoney[] = season.state.deadMoney[clubId] ?? []
  const waived = playing ? season.state.waivers.filter((w) => w.clubId === clubId) : []
  const longTerm = playing ? season.state.longTermInjured : {}

  const row = (player: Player, where: 'active' | 'farm' | 'waivers') => ({
    id: player.id,
    name: displayName(player),
    position: naturalPosition(player),
    age: player.age,
    where,
    longTermInjured: player.id in longTerm,
    contract: contractView(player.contract),
  })
  const players = [
    ...[...club.skaters, ...club.goalies].map((p) => row(p, 'active')),
    ...farmOf(club).map((p) => row(p, 'farm')),
    ...waived.map((w) => row(w.player, 'waivers')),
  ].sort((a, b) => (b.contract?.capHit ?? 0) - (a.contract?.capHit ?? 0))

  const names = await loadNames(
    season.careerId,
    dead.map((entry) => entry.playerId),
  )
  const running = [...club.skaters, ...club.goalies, ...farmOf(club), ...waived.map((w) => w.player)]
    .map((p) => p.contract)
    .filter((c): c is Contract => (c?.years ?? 0) > 0)

  return {
    phase: season.phase,
    // The Season being played, or between Seasons the one ahead.
    year: season.state.year,
    clubName: club.name,
    currency: rules.upperLimit,
    floor: rules.lowerLimit,
    budget: budgetOf(club),
    minimum: rules.minimum,
    season: playing
      ? {
          today: countedPayroll(season.state, club),
          charged: season.state.capCharged[clubId] ?? 0,
          projected: projectedCapCharges(season.state)[clubId] ?? 0,
          averaged: averagedClubSalaries(season.state)[clubId] ?? 0,
          regularOver: season.state.playoffs !== null,
          playoffCap:
            season.state.playoffs !== null && rules.playoffs === 'dressed'
              ? playoffCapCharge(season.state, clubId, season.state.lineups[clubId]!)
              : null,
        }
      : null,
    ahead: playing ? null : offseasonPayroll(season.state, clubId),
    players,
    dead: dead.map((entry) => ({
      playerId: entry.playerId,
      name: names.get(entry.playerId) ?? entry.playerId,
      capHit: entry.capHit,
      years: entry.years,
      retained: entry.retained === true,
    })),
    commitments: commitments(running, dead, season.state.year),
  }
})
