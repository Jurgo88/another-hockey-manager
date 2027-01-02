import {
  offseasonTradePayroll,
  offseasonTradeViolations,
  tradePayroll,
  tradeViolations,
} from '@ahm/sim'

/**
 * What a trade would leave, before it is proposed (#167): the rules it breaks,
 * and the Club's payroll before and after it, as the cap counts it now. During a
 * Season, the cap charge over the regular Season; between Seasons, the payroll
 * for the Season ahead. Nothing is stored, and the other Club is not asked.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const season = await loadSeason(manager.id)
  if (!season) throw createError({ statusCode: 404, message: 'errors.noSeason' })
  const trade = tradeOf(await readBody(event), season.clubId)
  if (!trade) throw createError({ statusCode: 400, message: 'errors.invalidTrade' })
  if (season.phase === 'season') {
    const violations = tradeViolations(season.state, trade)
    return {
      violations,
      payroll: priced(violations) ? tradePayroll(season.state, trade, season.clubId) : null,
    }
  }
  const off = season.state
  const violations = OFFSEASON_TRADE_PHASES.includes(off.phase)
    ? offseasonTradeViolations(off, trade)
    : [{ kind: 'closed' as const }]
  return {
    violations,
    payroll: priced(violations) ? offseasonTradePayroll(off, trade, season.clubId) : null,
  }
})
