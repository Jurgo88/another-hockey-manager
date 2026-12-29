import { reSigningPayroll, reSigningViolations } from '@ahm/sim'

/** Kinds of violation that leave nothing to price: the re-signings name no valid term or Player. */
const UNPRICED = new Set(['notExpiring', 'reSignedTwice', 'termOutOfRange'])

/**
 * What re-signings would leave, before they are declared (#165): the payroll for
 * the Season ahead, and the rules they break. Nothing is stored.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const { clubId, state: off } = await requireOffseason(manager.id)
  if (off.phase !== 'resign') {
    throw createError({ statusCode: 409, message: 'errors.reSigningClosed' })
  }
  const reSignings = reSigningsOf((await readBody<Record<string, unknown>>(event)).reSignings)
  if (!reSignings) throw createError({ statusCode: 400, message: 'errors.invalidReSignings' })
  const violations = reSigningViolations(off, clubId, reSignings)
  return {
    payroll: violations.some((v) => UNPRICED.has(v.kind))
      ? null
      : reSigningPayroll(off, clubId, reSignings).after,
    violations,
  }
})
