/**
 * Hands the Club's trades to its Manager, or back to the assistant (ADR-033
 * amendment, #167). The Season's state follows when it is next read.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  const { managesTrades } = await readBody<Record<string, unknown>>(event)
  if (typeof managesTrades !== 'boolean') {
    throw createError({ statusCode: 400, message: 'errors.invalidSettings' })
  }
  await saveManagesTrades(season.careerId, managesTrades)
  return { ok: true }
})
