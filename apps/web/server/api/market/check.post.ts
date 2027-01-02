import { marketPayroll, offerViolations } from '@ahm/sim'

/** The rules the Manager's offers break, and the payroll they leave if every one is taken. */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const { clubId, state: off } = await requireOffseason(manager.id)
  if (off.phase !== 'market') throw createError({ statusCode: 409, message: 'errors.marketClosed' })
  const offers = offersOf(off, await readBody(event))
  if (!offers) throw createError({ statusCode: 400, message: 'errors.invalidOffers' })
  return {
    violations: offerViolations(off, clubId, offers),
    payroll: marketPayroll(off, clubId, offers),
  }
})
