import { isFollowed, proposeOffseasonTrade, proposeTrade, tradeNotices } from '@ahm/sim'

/**
 * The Manager proposes a trade (ADR-033, FR-41, #167). During a Season it is
 * made before the next day, up to the deadline; between Seasons in the draft,
 * re-signing and Roster windows. The other Club's assistant answers at once, and
 * a refusal says no more than that (R-09). A trade that breaks a rule is
 * refused with the rules named.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  const { clubId } = season
  const trade = tradeOf(await readBody(event), clubId)
  if (!trade) throw createError({ statusCode: 400, message: 'errors.invalidTrade' })

  const refused = (violations: readonly unknown[]) =>
    createError({ statusCode: 422, message: 'errors.invalidTrade', data: violations })

  if (season.phase === 'season') {
    const { state } = season
    if (isFollowed(state, clubId)) {
      throw createError({ statusCode: 409, message: 'errors.fixtureFollowed' })
    }
    if (!seasonWindow(state).open)
      throw createError({ statusCode: 409, message: 'errors.tradesClosed' })
    const day = tradeDay(state)
    const result = proposeTrade(state, trade)
    if (result.violations.length > 0) throw refused(result.violations)
    if (!result.made) return { made: false }
    await saveState(season, result.state)
    await saveNotices(season.id, tradeNotices([trade], clubId, day))
    return { made: true }
  }

  const off = season.state
  if (!OFFSEASON_TRADE_PHASES.includes(off.phase)) {
    throw createError({ statusCode: 409, message: 'errors.tradesClosed' })
  }
  const result = proposeOffseasonTrade(off, trade)
  if (result.violations.length > 0) throw refused(result.violations)
  if (!result.made) return { made: false }
  // A declaration of the open window the trade broke gave way to the assistant's.
  const dropped =
    (clubId in off.reSignings && !(clubId in result.off.reSignings)) ||
    (clubId in off.moves && !(clubId in result.off.moves))
  await saveOffseason(
    season,
    result.off,
    tradeNotices([trade], clubId, off.ended.fixtures.at(-1)!.day),
  )
  return { made: true, dropped }
})
