import { runRosterMoves } from '@ahm/sim'

/**
 * Closes the Roster window and opens the market (ADR-032, #169). The Manager's
 * moves are made if he declared them, the assistant's otherwise, and every
 * other Club's as the assistant decides (D-04).
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  if (season.state.phase !== 'roster') {
    throw createError({ statusCode: 409, message: 'errors.draftFirst' })
  }
  await saveOffseason(season, runRosterMoves(season.state))
  return { ok: true }
})
