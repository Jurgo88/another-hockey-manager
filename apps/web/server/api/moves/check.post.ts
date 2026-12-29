import { InvalidMovesError, rosterMovesPayroll, setRosterMoves } from '@ahm/sim'

/** Kinds of violation after which the moves still name Players the Club holds, so they can be priced. */
const PRICED = new Set(['overCap', 'overBudget', 'cannotDress', 'tooManyContracts'])

/**
 * What call-ups and releases would leave, before they are declared (#165): the
 * payroll for the Season ahead, buyouts included, and the rules they break.
 * Nothing is stored.
 */
export default defineEventHandler(async (event) => {
  const manager = await requireManager(event)
  const { clubId, state: off } = await requireOffseason(manager.id)
  if (off.phase !== 'roster') throw createError({ statusCode: 409, message: 'errors.draftFirst' })
  const { callUps, releases } = await readBody<Record<string, unknown>>(event)
  const ids = (value: unknown) =>
    Array.isArray(value) && value.every((id) => typeof id === 'string') ? value : null
  const moves = { callUps: ids(callUps), releases: ids(releases) }
  if (!moves.callUps || !moves.releases) {
    throw createError({ statusCode: 400, message: 'errors.invalidMoves' })
  }
  const declared = { callUps: moves.callUps, releases: moves.releases }

  let violations: readonly { kind: string }[] = []
  try {
    setRosterMoves(off, clubId, declared)
  } catch (error) {
    if (!(error instanceof InvalidMovesError)) throw error
    violations = error.violations
  }
  return {
    payroll: violations.every((v) => PRICED.has(v.kind))
      ? rosterMovesPayroll(off, clubId, declared).after
      : null,
    violations,
  }
})
