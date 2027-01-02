import { marketRound } from '@ahm/sim'

/**
 * Leaves the rest of the market to the assistant (ADR-032): this round with the
 * Manager's offers if he declared them, then the assistant's, round after round
 * until the market closes.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await requireOffseason(manager.id)
  let off = season.state
  if (off.phase !== 'market') throw createError({ statusCode: 409, message: 'errors.marketClosed' })
  while (off.phase === 'market') off = marketRound(off)
  await saveOffseason(season, off)
  return { ok: true }
})
