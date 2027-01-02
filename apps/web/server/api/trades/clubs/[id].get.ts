import { offseasonTradablePicksOf, tradablePicksOf } from '@ahm/sim'

/**
 * Another Club as the Manager may trade with it (#167): its Players, prospects
 * and picks, public facts only (the author's choice of 2026-12-29), with last
 * Season's statistics during a Season.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  const id = getRouterParam(event, 'id') ?? ''
  const playing = season.phase === 'season'
  const scene = playing ? seasonScene(season.state) : offseasonScene(season.state)
  const club = scene.clubs.find((c) => c.id === id)
  if (!club || id === season.clubId) {
    throw createError({ statusCode: 404, message: 'errors.unknownClub' })
  }
  const picks = playing
    ? tradablePicksOf(season.state, id)
    : offseasonTradablePicksOf(season.state, id)
  // During a Season the one before is in the record; between Seasons the one just ended is current.
  const record =
    playing && scene.year > 1 ? await loadRecord(season.careerId, scene.year - 1) : null
  return {
    id: club.id,
    name: club.name,
    ...publicAssets(scene, club, picks, record?.totals.regular ?? null),
  }
})
