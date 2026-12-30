import { advanceDay, startSeason, type SeasonState } from '@ahm/sim'
import { beforeAll, describe, expect, it } from 'vitest'
import { publicAssets, rolesIn, seasonScene, stanceOf, tradeOf } from '../server/utils/trades'
import { SMALL_SEASON } from '../../../packages/sim/test/support/league'

/** Trades as the application reads them (#167). */

describe('a trade as a request names it', () => {
  it('puts the Manager’s Club first, as the one proposing', () => {
    const trade = tradeOf(
      {
        partner: 'bos',
        give: { players: ['a', 'a'], retained: { a: 0.5, b: 0.5 } },
        take: { picks: [{ year: 2, round: 1, clubId: 'bos' }], prospects: ['p'] },
      },
      'ana',
    )
    expect(trade).toEqual({
      sides: [
        { clubId: 'ana', players: ['a'], prospects: [], picks: [], retained: { a: 0.5 } },
        {
          clubId: 'bos',
          players: [],
          prospects: ['p'],
          picks: [{ year: 2, round: 1, clubId: 'bos' }],
        },
      ],
    })
  })

  it('is refused when shaped like no trade', () => {
    expect(tradeOf({ partner: 'ana', give: {}, take: {} }, 'ana')).toBeNull()
    expect(tradeOf({ partner: 'bos', give: { players: [1] }, take: {} }, 'ana')).toBeNull()
    expect(tradeOf({ partner: 'bos', give: { retained: { a: 2 } }, take: {} }, 'ana')).toBeNull()
    expect(
      tradeOf({ partner: 'bos', give: {}, take: { picks: [{ year: '2', round: 1 }] } }, 'ana'),
    ).toBeNull()
    expect(tradeOf(null, 'ana')).toBeNull()
  })
})

describe('another Club as the Manager sees it in a trade (the author’s choice of 2026-12-29)', () => {
  let state: SeasonState
  beforeAll(async () => {
    state = await startSeason(3, undefined, SMALL_SEASON)
    for (let i = 0; i < 12; i++) state = advanceDay(state).state
  })

  it('shows public facts only: no attribute, level or potential', () => {
    const scene = seasonScene(state)
    const club = state.clubs[1]!
    const assets = publicAssets(scene, club, [], null)
    expect(assets.players.length).toBeGreaterThan(0)
    for (const player of assets.players) {
      for (const hidden of ['attributes', 'level', 'potential', 'provenance']) {
        expect(player).not.toHaveProperty(hidden)
      }
      expect(JSON.stringify(player)).not.toMatch(/attributes|potential/)
    }
    for (const prospect of assets.prospects) {
      expect(prospect).not.toHaveProperty('level')
      expect(prospect).not.toHaveProperty('potential')
    }
  })

  it('shows where a Club stands and the Players its assistant offers now (#167)', () => {
    const scene = seasonScene(state)
    const market = scene.market()
    for (const club of state.clubs) {
      const assets = publicAssets(scene, club, [], null)
      const stance = stanceOf(market, club.id)
      expect(assets.stance).toBe(stance)
      expect(stance).toBe(market.sells(club.id) ? 'sells' : market.buys(club.id) ? 'buys' : 'waits')
      for (const player of assets.players) {
        // Only a seller offers anyone during a Season, and never a Goalie.
        if (player.offered) expect(stance === 'sells' && !player.goalie).toBe(true)
      }
    }
  })

  it('ranks a Club’s Players by ice time, leaving out whoever has not played', () => {
    const club = state.clubs[1]!
    const roles = rolesIn(club, state.totals.regular)
    const forwards = [...roles.entries()].filter(([, role]) => role.startsWith('F'))
    expect(forwards.map(([, role]) => role)).toContain('F1')
    const ice = (id: string) => {
      const s = state.totals.regular.skaters[id]!
      return s.iceTimeSeconds / s.gamesPlayed
    }
    const first = forwards.find(([, role]) => role === 'F1')![0]
    for (const [id] of forwards) expect(ice(first)).toBeGreaterThanOrEqual(ice(id))
    const unplayed = club.skaters.find((p) => !(p.id in state.totals.regular.skaters))
    if (unplayed) expect(roles.has(unplayed.id)).toBe(false)
  })
})
