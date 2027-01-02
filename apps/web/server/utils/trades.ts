import type {
  Club,
  ClubId,
  Offseason,
  PickRef,
  Player,
  PlayerId,
  Prospect,
  SeasonState,
  SeasonTotals,
  Trade,
  TradeMarket,
  TradeSide,
  TradeViolation,
} from '@ahm/sim'
import {
  contractedOf,
  deadlineOf,
  displayName,
  farmOf,
  isGoalie,
  naturalPosition,
  offseasonTradeMarketOf,
  points,
  positionGroup,
  retainable,
  savePercentage,
  tradeMarketOf,
} from '@ahm/sim'
import { contractView } from './contracts'

/**
 * Trades in the application (ADR-033, FR-41, #167). The Manager proposes; the
 * other Club's assistant answers at once. Of another Club's Players he sees only
 * what is public (the author's choice of 2026-12-29, until scouting's view in
 * item 12): age, position, statistics, ice time, his role in his Club and his
 * contract, never an attribute.
 */

/** The phases between Seasons a Manager may trade in: every window but the market's rounds (#169). */
export const OFFSEASON_TRADE_PHASES: readonly Offseason['phase'][] = [
  'draft',
  'resign',
  'roster',
  'closed',
]

/** Rules a trade breaks that leave nothing to price: the sides do not hold what they give. */
const UNPRICED = new Set<TradeViolation['kind']>([
  'closed',
  'sameClub',
  'empty',
  'notHeld',
  'pickNotOwned',
  'pickOutOfRange',
])

/** Whether the payroll a trade leaves can be read: what it moves is held by its sides. */
export function priced(violations: readonly TradeViolation[]): boolean {
  return !violations.some((v) => UNPRICED.has(v.kind))
}

/** The next day with Fixtures, on which a trade proposed now is made. */
export function tradeDay(state: SeasonState): number {
  return state.fixtures[state.nextFixture]?.day ?? state.fixtures.at(-1)!.day + 1
}

/** When the Manager may trade, as the page tells him. */
export type TradeWindow =
  | { open: true; kind: 'season'; day: number; deadline: number; daysLeft: number }
  | { open: true; kind: 'offseason'; phase: Offseason['phase'] }
  | { open: false; kind: 'season' | 'offseason'; reason: 'deadline' | 'playoffs' | 'market' }

export function seasonWindow(state: SeasonState): TradeWindow {
  if (state.playoffs !== null) return { open: false, kind: 'season', reason: 'playoffs' }
  const day = tradeDay(state)
  const deadline = deadlineOf(state)
  if (day >= deadline) return { open: false, kind: 'season', reason: 'deadline' }
  return { open: true, kind: 'season', day, deadline, daysLeft: deadline - day }
}

export function offseasonWindow(off: Offseason): TradeWindow {
  return OFFSEASON_TRADE_PHASES.includes(off.phase)
    ? { open: true, kind: 'offseason', phase: off.phase }
    : { open: false, kind: 'offseason', reason: 'market' }
}

/** A side of a trade as a request names it. */
interface SideBody {
  players?: unknown
  prospects?: unknown
  picks?: unknown
  retained?: unknown
}

const ids = (value: unknown): string[] | null =>
  value === undefined
    ? []
    : Array.isArray(value) && value.every((id) => typeof id === 'string')
      ? [...new Set(value)]
      : null

const picksOf = (value: unknown): PickRef[] | null => {
  if (value === undefined) return []
  if (!Array.isArray(value)) return null
  const picks: PickRef[] = []
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return null
    const { year, round, clubId } = entry as Record<string, unknown>
    if (!Number.isInteger(year) || !Number.isInteger(round) || typeof clubId !== 'string') {
      return null
    }
    picks.push({ year: year as number, round: round as number, clubId })
  }
  return picks
}

const retainedOf = (
  value: unknown,
  players: readonly string[],
): Record<PlayerId, number> | null => {
  if (value === undefined) return {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const kept: Record<PlayerId, number> = {}
  for (const [id, share] of Object.entries(value)) {
    if (typeof share !== 'number' || !Number.isFinite(share) || share < 0 || share > 1) return null
    // A share kept of a Player not given means nothing; nought is no retention.
    if (players.includes(id) && share > 0) kept[id] = share
  }
  return kept
}

function sideOf(clubId: ClubId, body: unknown): TradeSide | null {
  if (typeof body !== 'object' || body === null) return null
  const side = body as SideBody
  const players = ids(side.players)
  const prospects = ids(side.prospects)
  const picks = picksOf(side.picks)
  if (!players || !prospects || !picks) return null
  const retained = retainedOf(side.retained, players)
  if (!retained) return null
  return {
    clubId,
    players,
    prospects,
    picks,
    ...(Object.keys(retained).length > 0 ? { retained } : {}),
  }
}

/**
 * A trade as a request names it: the other Club, what the Manager's Club gives
 * and what it takes. His Club always proposes, so it is the first side; the
 * other answers. Null when the request is shaped like no trade.
 */
export function tradeOf(body: unknown, clubId: ClubId): Trade | null {
  if (typeof body !== 'object' || body === null) return null
  const { partner, give, take } = body as Record<string, unknown>
  if (typeof partner !== 'string' || partner === clubId) return null
  const mine = sideOf(clubId, give)
  const theirs = sideOf(partner, take)
  return mine && theirs ? { sides: [mine, theirs] } : null
}

/** A Player's line in a Season's totals: public statistics. */
export function statLine(totals: SeasonTotals | null, player: Player) {
  if (!totals) return null
  if (isGoalie(player)) {
    const stats = totals.goalies[player.id]
    if (!stats) return null
    return {
      gamesPlayed: stats.gamesPlayed,
      points: null,
      iceSeconds: null,
      savePercentage: stats.shotsAgainst > 0 ? savePercentage(stats) : null,
    }
  }
  const stats = totals.skaters[player.id]
  if (!stats) return null
  return {
    gamesPlayed: stats.gamesPlayed,
    points: points(stats),
    iceSeconds: stats.gamesPlayed > 0 ? stats.iceTimeSeconds / stats.gamesPlayed : null,
    savePercentage: null,
  }
}

/**
 * Each Player's role in his Club, public: his rank in his group by ice time per
 * Fixture, a Goalie's by Fixtures played, among those who played. Not ADR-027's
 * role, which ranks a Player who did not play by his level.
 */
export function rolesIn(club: Club, totals: SeasonTotals | null): Map<PlayerId, string> {
  const roles = new Map<PlayerId, string>()
  if (!totals) return roles
  const groups = [
    ['forward', 'F'],
    ['defence', 'D'],
    ['goalie', 'G'],
  ] as const
  for (const [group, letter] of groups) {
    const ranked = contractedOf(club)
      .filter((p) => positionGroup(p) === group)
      .map((p) => {
        const line = statLine(totals, p)
        const score =
          !line || line.gamesPlayed === 0
            ? 0
            : group === 'goalie'
              ? line.gamesPlayed
              : (line.iceSeconds ?? 0)
        return { id: p.id, score }
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    ranked.forEach((entry, i) => roles.set(entry.id, `${letter}${i + 1}`))
  }
  return roles
}

/**
 * Where a Club stands in trades now, read from the table as everyone reads it
 * (#167): during a Season it sells out of the race and buys in it, and its
 * assistant answers by that; between Seasons any Club does both.
 */
export type Stance = 'sells' | 'buys' | 'waits' | 'any'

export function stanceOf(market: TradeMarket, clubId: ClubId): Stance {
  if (market.ctx.between) return 'any'
  return market.sells(clubId) ? 'sells' : market.buys(clubId) ? 'buys' : 'waits'
}

/** What every Club's Player shows in a trade: public facts, his contract and what may be kept of it. */
export function publicPlayer(
  player: Player,
  where: 'active' | 'farm',
  role: string | null,
  now: ReturnType<typeof statLine>,
  before: ReturnType<typeof statLine>,
  rules: Parameters<typeof retainable>[0],
) {
  return {
    id: player.id,
    name: displayName(player),
    age: player.age,
    position: naturalPosition(player),
    group: positionGroup(player),
    goalie: isGoalie(player),
    where,
    role,
    now,
    before,
    contract: contractView(player.contract),
    retainable: player.contract?.retained ? 0 : retainable(rules, player),
  }
}

/** A Club's Players a trade may move now: under contract past this Season, and between Seasons not expiring. */
export function tradablePlayers(
  club: Club,
  expiring: Readonly<Record<PlayerId, unknown>> = {},
): { player: Player; where: 'active' | 'farm' }[] {
  const farm = new Set(farmOf(club).map((p) => p.id))
  return contractedOf(club)
    .filter((p) => (p.contract?.years ?? 0) >= 1 && !(p.id in expiring))
    .map((player) => ({
      player,
      where: farm.has(player.id) ? ('farm' as const) : ('active' as const),
    }))
}

/** A prospect as another Club's is public: who he is and where he was drafted. */
export function publicProspect(prospect: Prospect) {
  const { player } = prospect
  return {
    id: player.id,
    name: displayName(player),
    age: player.age,
    position: naturalPosition(player),
    group: positionGroup(player),
    drafted: { year: prospect.year, round: prospect.round, pick: prospect.pick },
  }
}

/** A pick as the page names it: its draft, round and the Club whose place it keeps. */
export function pickView(pick: PickRef, clubs: readonly Club[]) {
  return {
    ...pick,
    clubName: clubs.find((c) => c.id === pick.clubId)?.name ?? pick.clubId,
  }
}

/** What a trade is read against, in a Season or between Seasons. */
export interface TradeScene {
  clubs: readonly Club[]
  prospects: readonly Prospect[]
  rules: SeasonState['capRules']
  /** Players whose contracts ran out, between Seasons: not tradable. */
  expiring: Readonly<Record<PlayerId, unknown>>
  /** The Season being played, or between Seasons the one just ended. */
  totals: SeasonTotals
  year: number
  window: TradeWindow
  /** The assistants' market, made when first asked for. */
  market: () => TradeMarket
}

/** A market made once, when first asked for: it reads every Club's view. */
function once(make: () => TradeMarket): () => TradeMarket {
  let made: TradeMarket | null = null
  return () => (made ??= make())
}

export function seasonScene(state: SeasonState): TradeScene {
  return {
    clubs: state.clubs,
    prospects: state.prospects,
    rules: state.capRules,
    expiring: {},
    totals: state.totals.regular,
    year: state.year,
    window: seasonWindow(state),
    market: once(() => tradeMarketOf(state)),
  }
}

export function offseasonScene(off: Offseason): TradeScene {
  return {
    clubs: off.clubs,
    prospects: off.prospects,
    rules: off.ended.capRules,
    expiring: off.expiring,
    totals: off.ended.totals.regular,
    year: off.year,
    window: offseasonWindow(off),
    market: once(() => offseasonTradeMarketOf(off)),
  }
}

/**
 * A Club's Players, prospects and picks as another Club sees them in a trade:
 * public facts only, and which Players its assistant offers now (#167).
 */
export function publicAssets(
  scene: TradeScene,
  club: Club,
  picks: readonly PickRef[],
  before: SeasonTotals | null,
) {
  const roles = rolesIn(club, scene.totals)
  const market = scene.market()
  const sells = market.sells(club.id)
  return {
    stance: stanceOf(market, club.id),
    players: tradablePlayers(club, scene.expiring).map(({ player, where }) => ({
      ...publicPlayer(
        player,
        where,
        roles.get(player.id) ?? null,
        statLine(scene.totals, player),
        statLine(before, player),
        scene.rules,
      ),
      offered: sells && market.offers(player),
    })),
    prospects: scene.prospects.filter((p) => p.player.clubId === club.id).map(publicProspect),
    picks: picks.map((pick) => pickView(pick, scene.clubs)),
  }
}
