import { reSigningNoticesOf, runReSigning } from '@ahm/sim'

/**
 * Closes the re-signing window and opens the Roster window (ADR-032, #165).
 * The Manager's re-signings are made if he declared them, the assistant's
 * otherwise, and every other Club's as the assistant decides (D-04).
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  if (season.state.phase !== 'resign') {
    throw createError({ statusCode: 409, message: 'errors.reSigningClosed' })
  }
  const off = runReSigning(season.state)
  await saveOffseason(season, off, reSigningNoticesOf(off, season.clubId))
  return { ok: true }
})
