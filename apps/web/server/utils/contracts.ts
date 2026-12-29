import type { Contract, DeadMoney } from '@ahm/sim'

/**
 * A contract as a Manager reads it (ADR-030, #165). Money stays a share of the
 * cap here; the page shows it in the league's currency, the share times the cap
 * the Competition declares.
 */
export interface ContractView {
  capHit: number
  /** Seasons left, the current one included; 0 between Seasons once it has run out. */
  years: number
  kind: Contract['kind']
  onExpiry: Contract['onExpiry']
  /** Part of it is kept by the Club that traded him (ADR-033). */
  retained: boolean
}

export function contractView(contract: Contract | null | undefined): ContractView | null {
  if (!contract) return null
  return {
    capHit: contract.capHit,
    years: contract.years,
    kind: contract.kind,
    onExpiry: contract.onExpiry,
    retained: contract.retained === true,
  }
}

/** What a Club has signed for one Season ahead, as shares of the cap. */
export interface Commitment {
  year: number
  contracts: number
  dead: number
}

/**
 * What a Club has committed, Season by Season, while anything runs (#165):
 * every contract and every entry of dead money with that many Seasons left.
 * `firstYear` is the Season a contract's first year left belongs to: the one
 * being played, or between Seasons the one ahead.
 */
export function commitments(
  contracts: readonly Contract[],
  dead: readonly DeadMoney[],
  firstYear: number,
): Commitment[] {
  const longest = Math.max(0, ...contracts.map((c) => c.years), ...dead.map((d) => d.years))
  return Array.from({ length: longest }, (_, i) => ({
    year: firstYear + i,
    contracts: contracts.filter((c) => c.years > i).reduce((sum, c) => sum + c.capHit, 0),
    dead: dead.filter((d) => d.years > i).reduce((sum, d) => sum + d.capHit, 0),
  }))
}

/** Re-signings as a request names them, or null when they are not a list of Player and term. */
export function reSigningsOf(value: unknown): { playerId: string; years: number }[] | null {
  if (!Array.isArray(value)) return null
  const valid = value.every(
    (entry) =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as { playerId?: unknown }).playerId === 'string' &&
      typeof (entry as { years?: unknown }).years === 'number',
  )
  return valid
    ? (value as { playerId: string; years: number }[]).map(({ playerId, years }) => ({
        playerId,
        years,
      }))
    : null
}
