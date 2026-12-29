import { InvalidReSigningsError, setReSignings } from '@ahm/sim'

/**
 * The Manager's own re-signings, in place of the assistant's (ADR-032, FR-40,
 * #165): whom he keeps, each at his ask, and for how long. Whoever he does not
 * name is let go when the window closes.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  if (season.state.phase !== 'resign') {
    throw createError({ statusCode: 409, message: 'errors.reSigningClosed' })
  }
  const reSignings = reSigningsOf((await readBody<Record<string, unknown>>(event)).reSignings)
  if (!reSignings) throw createError({ statusCode: 400, message: 'errors.invalidReSignings' })

  try {
    await saveOffseason(season, setReSignings(season.state, season.clubId, reSignings))
  } catch (error) {
    if (error instanceof InvalidReSigningsError) {
      throw createError({
        statusCode: 422,
        message: 'errors.invalidReSignings',
        data: error.violations,
      })
    }
    throw error
  }
  return { ok: true }
})
