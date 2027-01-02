/** Drops the Manager's offers for this round: the assistant's make them (ADR-032). */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  const off = season.state
  if (off.phase !== 'market') throw createError({ statusCode: 409, message: 'errors.marketClosed' })
  const offers = Object.fromEntries(
    Object.entries(off.offers).filter(([clubId]) => clubId !== season.clubId),
  )
  await saveOffseason(season, { ...off, offers })
  return { ok: true }
})
