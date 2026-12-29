import type { Contract } from '@ahm/sim'
import { describe, expect, it } from 'vitest'
import { commitments, contractView, reSigningsOf } from '../server/utils/contracts'

/** Contracts and the cap as a Manager reads them (#165). */

const contract = (capHit: number, years: number): Contract => ({
  capHit,
  years,
  kind: 'standard',
  onExpiry: 'unrestricted',
})

describe('what a Club has committed by Season', () => {
  it('counts each contract and dead money for as many Seasons as it has left', () => {
    const rows = commitments(
      [contract(0.05, 3), contract(0.02, 1), contract(0.01, 0)],
      [{ playerId: 'x', capHit: 0.004, years: 2 }],
      5,
    )
    expect(rows.map((r) => r.year)).toEqual([5, 6, 7])
    expect(rows[0]!.contracts).toBeCloseTo(0.07, 12)
    expect(rows[1]!.contracts).toBeCloseTo(0.05, 12)
    expect(rows[2]!.contracts).toBeCloseTo(0.05, 12)
    expect(rows.map((r) => r.dead)).toEqual([0.004, 0.004, 0])
  })

  it('is empty when nothing runs on', () => {
    expect(commitments([contract(0.01, 0)], [], 2)).toEqual([])
  })
})

describe('a contract as shown', () => {
  it('says whether part of it is retained, and is null without a contract', () => {
    expect(contractView({ ...contract(0.03, 2), retained: true })?.retained).toBe(true)
    expect(contractView(contract(0.03, 2))?.retained).toBe(false)
    expect(contractView(undefined)).toBeNull()
  })
})

describe('re-signings as a request names them', () => {
  it('takes a list of Player and term, and nothing else', () => {
    expect(reSigningsOf([{ playerId: 'a', years: 3, extra: 1 }])).toEqual([
      { playerId: 'a', years: 3 },
    ])
    expect(reSigningsOf([])).toEqual([])
    expect(reSigningsOf([{ playerId: 'a', years: '3' }])).toBeNull()
    expect(reSigningsOf([{ years: 3 }])).toBeNull()
    expect(reSigningsOf('a')).toBeNull()
    expect(reSigningsOf([null])).toBeNull()
  })
})
