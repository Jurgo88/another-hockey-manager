/** What the Manager leaves to the assistant (#167): his Club's trades, and the farm from item 11c. */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  return { managesTrades: season.managesTrades }
})
