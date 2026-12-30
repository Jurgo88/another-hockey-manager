import {
  budgetOf,
  displayName,
  isFollowed,
  offseasonPayroll,
  offseasonTradablePicksOf,
  projectedCapCharges,
  tradablePicksOf,
  type PlayerId,
} from '@ahm/sim'

/**
 * The trade page (ADR-033, FR-41, #167): whether the Manager may trade now, what
 * his Club may give, the other Clubs, and the league's trades so far. His own
 * Players as his Roster shows them; another Club's are read one Club at a time.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  const { clubId } = season
  const playing = season.phase === 'season'
  const scene = playing ? seasonScene(season.state) : offseasonScene(season.state)
  const club = scene.clubs.find((c) => c.id === clubId)!
  const picks = playing
    ? tradablePicksOf(season.state, clubId)
    : offseasonTradablePicksOf(season.state, clubId)
  const byConfidence = season.rosterSource === 'file'
  const own = publicAssets(scene, club, picks, null)
  const levels = new Map(
    tradablePlayers(club, scene.expiring).map(({ player }) => [
      player.id,
      rosterView(player, byConfidence).level,
    ]),
  )
  const prospects = new Map(
    scene.prospects
      .filter((p) => p.player.clubId === clubId)
      .map((p) => [p.player.id, prospectView(p.player)]),
  )

  // The league's trades: during a Season every Player moved by one, between
  // Seasons every trade of the windows so far.
  const names = new Map<PlayerId, string>([
    ...playerNames(scene.clubs),
    ...scene.prospects.map((p) => [p.player.id, displayName(p.player)] as const),
  ])
  const nameOf = (id: string) => names.get(id) ?? id
  const clubNameOf = (id: string) => scene.clubs.find((c) => c.id === id)?.name ?? id
  const moves = playing
    ? season.state.transfers
        .filter((t) => t.kind === 'trade')
        .map((t) => ({
          day: t.day - season.state.regularSeason.first + 1,
          name: nameOf(t.playerId),
          from: clubNameOf(t.fromClubId),
          to: clubNameOf(t.toClubId),
        }))
        .reverse()
    : []
  const deals = playing
    ? []
    : season.state.trades.map((trade) =>
        trade.sides.map((side) => ({
          clubName: clubNameOf(side.clubId),
          gives: [
            ...side.players.map(nameOf),
            ...side.prospects.map(nameOf),
            ...side.picks.map((p) => `${p.year} R${p.round} (${clubNameOf(p.clubId)})`),
          ],
        })),
      )

  return {
    year: scene.year,
    window: scene.window,
    followed: playing && isFollowed(season.state, clubId),
    managesTrades: season.managesTrades,
    currency: scene.rules.upperLimit,
    floor: scene.rules.lowerLimit,
    budget: budgetOf(club),
    payroll: playing
      ? (projectedCapCharges(season.state)[clubId] ?? 0)
      : offseasonPayroll(season.state, clubId),
    clubId,
    clubName: club.name,
    clubs: scene.clubs
      .filter((c) => c.id !== clubId)
      .map((c) => ({ id: c.id, name: c.name, stance: stanceOf(scene.market(), c.id) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    mine: {
      players: own.players.map((p) => ({ ...p, level: levels.get(p.id) ?? null })),
      prospects: own.prospects.map((p) => ({ ...p, ...prospects.get(p.id) })),
      picks: own.picks,
    },
    moves,
    deals: deals.reverse(),
  }
})
