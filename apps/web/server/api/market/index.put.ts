import { InvalidOffersError, setOffers } from '@ahm/sim'

/** The Manager's own offers for this round, in place of the assistant's (ADR-032, D-04). */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  const off = season.state
  if (off.phase !== 'market') throw createError({ statusCode: 409, message: 'errors.marketClosed' })
  const offers = offersOf(off, await readBody(event))
  if (!offers) throw createError({ statusCode: 400, message: 'errors.invalidOffers' })
  try {
    await saveOffseason(season, setOffers(off, season.clubId, offers))
  } catch (error) {
    if (error instanceof InvalidOffersError) {
      throw createError({
        statusCode: 422,
        message: 'errors.invalidOffers',
        data: error.violations,
      })
    }
    throw error
  }
  return { ok: true }
})
