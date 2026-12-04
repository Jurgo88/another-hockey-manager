import type { Contract } from '../domain/contract.js'
import type { ClubId, Departure, PlayerId } from '../domain/player.js'
import { sortStandings } from '../domain/standings.js'
import type { RosterEntry, SeasonRecord } from './history.js'

/**
 * The league over a run of Seasons (#90), folded from the records alone
 * (ADR-025), as `07-league-over-time.md` measured the NHL for the Phase 2 gate.
 */

/** Who played: Players with a regular-Season Fixture, by their counts. */
function fixturesOf(record: SeasonRecord, playerId: PlayerId): number {
  const { skaters, goalies } = record.totals.regular
  return (skaters[playerId] ?? goalies[playerId])?.gamesPlayed ?? 0
}

export interface AgeProfile {
  /** Weighted by the Fixtures each Player played, as measured. */
  meanAge: number
  /** Shares of the Players who played. */
  oldShare: number
  youngShare: number
  oldest: number
  players: number
}

/** The age of a Season's league: those aged 31 or more are old, 23 or younger young. */
export function ageProfile(record: SeasonRecord): AgeProfile {
  const played = record.roster
    .map((entry) => ({ age: entry.age, fixtures: fixturesOf(record, entry.playerId) }))
    .filter((p) => p.fixtures > 0)
  const fixtures = played.reduce((sum, p) => sum + p.fixtures, 0)
  const share = (test: (age: number) => boolean) =>
    played.filter((p) => test(p.age)).length / played.length
  return {
    meanAge: played.reduce((sum, p) => sum + p.age * p.fixtures, 0) / fixtures,
    oldShare: share((age) => age >= 31),
    youngShare: share((age) => age <= 23),
    oldest: Math.max(...played.map((p) => p.age)),
    players: played.length,
  }
}

export interface Payrolls {
  /** Each Club's cap hits in all, as a share of the cap, by Club. */
  byClub: ReadonlyMap<ClubId, number>
  mean: number
  /** Standard deviation across Clubs. */
  sd: number
  lowest: number
  highest: number
}

/** A Player's contract as a Season ended. */
export interface RosterContract {
  playerId: PlayerId
  clubId: ClubId
  contract?: Contract
  /** What of his cap hit the farm buries, off the cap (ADR-036); none on the active Roster. */
  buried?: number
}

/**
 * What each Club paid in a Season, as shares of the cap (ADR-030, ADR-031): its
 * Roster's contracts and its dead money.
 */
export function payrolls(
  contracts: readonly RosterContract[],
  dead: Readonly<Record<ClubId, number>> = {},
): Payrolls {
  const byClub = new Map<ClubId, number>(Object.entries(dead))
  for (const entry of contracts) {
    const counted = (entry.contract?.capHit ?? 0) - (entry.buried ?? 0)
    byClub.set(entry.clubId, (byClub.get(entry.clubId) ?? 0) + counted)
  }
  const shares = [...byClub.values()]
  const mean = shares.reduce((sum, s) => sum + s, 0) / shares.length
  return {
    byClub,
    mean,
    sd: Math.sqrt(shares.reduce((sum, s) => sum + (s - mean) ** 2, 0) / shares.length),
    lowest: Math.min(...shares),
    highest: Math.max(...shares),
  }
}

export interface ReSigningRate {
  /** Regulars whose contract ran out with the Season. */
  expiring: number
  /** Of them, those on the same Club's Roster the next Season. */
  kept: number
}

/**
 * Who of a Season's regulars, 20 or more Fixtures, kept his Club when his
 * contract ran out, by what he was on expiry, as #122 measured the NHL (ADR-032).
 */
export function reSigningRates(
  record: SeasonRecord,
  contracts: readonly RosterContract[],
  next: readonly RosterContract[],
): { restricted: ReSigningRate; unrestricted: ReSigningRate } {
  const clubNext = new Map(next.map((entry) => [entry.playerId, entry.clubId]))
  const rates = { restricted: { expiring: 0, kept: 0 }, unrestricted: { expiring: 0, kept: 0 } }
  for (const { playerId, clubId, contract } of contracts) {
    if (contract?.years !== 1 || fixturesOf(record, playerId) < LEAVING_MIN_FIXTURES) continue
    const rate = rates[contract.onExpiry]
    rate.expiring++
    if (clubNext.get(playerId) === clubId) rate.kept++
  }
  return rates
}

/** Measured over Players with this many regular-Season Fixtures. */
export const LEAVING_MIN_FIXTURES = 20

export interface LeavingRow {
  playerId: PlayerId
  year: number
  age: number
  /** His ice-time third in his position group across the league, 0 the top. */
  third: 0 | 1 | 2
  /** Why he left before the next Season, or null if he stayed. */
  reason: Departure['reason'] | null
}

const groupOf = (entry: RosterEntry) =>
  entry.position === 'G'
    ? 'goalie'
    : entry.position === 'LD' || entry.position === 'RD'
      ? 'defence'
      : 'forward'

/**
 * Who of a Season's regulars left before the next, Season after Season: every
 * record but the last, which has no next. Skaters are ranked by ice time per
 * Fixture, Goalies by Fixtures, as measured.
 */
export function leavingRows(records: readonly SeasonRecord[]): LeavingRow[] {
  return records.slice(0, -1).flatMap((record, i) => {
    const gone = new Map(records[i + 1]!.departures.map((d) => [d.playerId, d.reason]))
    return roleThirds(record).map(({ entry, third }) => ({
      playerId: entry.playerId,
      year: record.year,
      age: entry.age,
      third,
      reason: gone.get(entry.playerId) ?? null,
    }))
  })
}

export type Group = 'forward' | 'defence' | 'goalie'

/** A regular with his role in a Season: his third of his group, 0 the top. */
export interface RoleThird {
  entry: RosterEntry
  group: Group
  third: 0 | 1 | 2
}

/**
 * A Season's regulars, 20 or more Fixtures, each with his third of role in his
 * group across the league: Skaters ranked by ice time per Fixture, Goalies by
 * Fixtures, as measured (ADR-027, #122). Forwards first, then defence, Goalies.
 */
export function roleThirds(record: SeasonRecord): RoleThird[] {
  const regulars = record.roster.filter(
    (entry) => fixturesOf(record, entry.playerId) >= LEAVING_MIN_FIXTURES,
  )
  return (['forward', 'defence', 'goalie'] as const).flatMap((group) => {
    const ranked = regulars
      .filter((entry) => groupOf(entry) === group)
      .map((entry) => {
        const fixtures = fixturesOf(record, entry.playerId)
        const skater = record.totals.regular.skaters[entry.playerId]
        return { entry, score: skater ? skater.iceTimeSeconds / fixtures : fixtures }
      })
      .sort((a, b) => b.score - a.score || (a.entry.playerId < b.entry.playerId ? -1 : 1))
    return ranked.map(({ entry }, rank) => ({
      entry,
      group,
      third: Math.min(2, Math.floor((rank / ranked.length) * 3)) as 0 | 1 | 2,
    }))
  })
}

/**
 * The mean cap share of each third of role in each group, among a Season's
 * regulars with a contract as it ended (Phase 3 gate, ADR-030).
 */
export function shareByThird(
  record: SeasonRecord,
  contracts: readonly RosterContract[],
): Record<Group, [number, number, number]> {
  const capHit = new Map(contracts.map((entry) => [entry.playerId, entry.contract?.capHit]))
  const sums: Record<Group, { sum: number; count: number }[]> = {
    forward: [0, 1, 2].map(() => ({ sum: 0, count: 0 })),
    defence: [0, 1, 2].map(() => ({ sum: 0, count: 0 })),
    goalie: [0, 1, 2].map(() => ({ sum: 0, count: 0 })),
  }
  for (const { entry, group, third } of roleThirds(record)) {
    const hit = capHit.get(entry.playerId)
    if (hit === undefined) continue
    sums[group][third]!.sum += hit
    sums[group][third]!.count++
  }
  const means = (group: Group) =>
    sums[group].map(({ sum, count }) => (count > 0 ? sum / count : 0)) as [number, number, number]
  return { forward: means('forward'), defence: means('defence'), goalie: means('goalie') }
}

/** The share of a Season's regulars paid the league minimum, within `tolerance` of the cap. */
export function atMinimumShare(
  record: SeasonRecord,
  contracts: readonly RosterContract[],
  minimum: number,
  tolerance = 1e-9,
): number {
  const capHit = new Map(contracts.map((entry) => [entry.playerId, entry.contract?.capHit]))
  const regulars = roleThirds(record).filter(
    ({ entry }) => capHit.get(entry.playerId) !== undefined,
  )
  const low = regulars.filter(({ entry }) => capHit.get(entry.playerId)! <= minimum + tolerance)
  return low.length / regulars.length
}

/**
 * The term of each standard contract signed between two Seasons, by the
 * Player's third of role in the Season before (Phase 3 gate, #127): a contract
 * is new when he held none as that Season ended, or one in its last Season, or
 * one with another cap hit. Its term is its Seasons as the next Season ends,
 * that one included.
 */
export function signingTerms(
  records: readonly SeasonRecord[],
  contracts: readonly (readonly RosterContract[])[],
): { third: 0 | 1 | 2; term: number }[] {
  return records.slice(0, -1).flatMap((record, i) => {
    const before = new Map(contracts[i]!.map((entry) => [entry.playerId, entry.contract]))
    const thirds = new Map(roleThirds(record).map((role) => [role.entry.playerId, role.third]))
    return contracts[i + 1]!.flatMap(({ playerId, contract }) => {
      const third = thirds.get(playerId)
      if (third === undefined || !contract || contract.kind !== 'standard') return []
      const old = before.get(playerId)
      const fresh = !old || old.years === 1 || old.capHit !== contract.capHit
      return fresh ? [{ third, term: contract.years }] : []
    })
  })
}

/**
 * Each Club's strength as a Season ended: the mean level of the Lineup the
 * assistant would dress from everyone it holds, its 12 best forwards, 6 best
 * defencemen and best Goalie by level (Phase 3 gate).
 */
export function lineupStrengths(record: SeasonRecord): Map<ClubId, number> {
  const byClub = new Map<ClubId, RosterEntry[]>()
  for (const entry of record.roster)
    byClub.set(entry.clubId, [...(byClub.get(entry.clubId) ?? []), entry])
  const best = (entries: readonly RosterEntry[], group: Group, n: number) =>
    entries
      .filter((entry) => groupOf(entry) === group)
      .map((entry) => entry.level)
      .sort((a, b) => b - a)
      .slice(0, n)
  return new Map(
    [...byClub].map(([clubId, entries]) => {
      const levels = [
        ...best(entries, 'forward', 12),
        ...best(entries, 'defence', 6),
        ...best(entries, 'goalie', 1),
      ]
      return [clubId, levels.reduce((sum, level) => sum + level, 0) / levels.length] as const
    }),
  )
}

/** The share of rows whose Player left. */
export function leavingRate(rows: readonly LeavingRow[]): number {
  return rows.filter((row) => row.reason !== null).length / rows.length
}

export interface TableDynamics {
  /** Mean correlation of Club points from one Season to the next. */
  correlation: number
  /** Mean share of the top `size` still there the next Season. */
  topStays: number
  bottomStays: number
  /** The most Seasons in a row any Club spent in the top `size`. */
  longestTopRun: number
  /** How many Clubs finished first. */
  firstPlaceClubs: number
}

/** How the table moves across a run (`size` is 8 in the NHL's measurement). */
export function tableDynamics(records: readonly SeasonRecord[], size = 8): TableDynamics {
  const order = records.map((record) => sortStandings(record.standings).map((row) => row.clubId))
  const points = records.map(
    (record) => new Map(record.standings.map((row) => [row.clubId, row.points])),
  )
  const clubs = order[0]!
  const pairs = records.slice(1).map((_, i) => i)
  const stays = (pick: (ranked: readonly ClubId[]) => readonly ClubId[]) =>
    mean(
      pairs.map(
        (i) => pick(order[i]!).filter((club) => pick(order[i + 1]!).includes(club)).length / size,
      ),
    )

  let longestTopRun = 0
  for (const club of clubs) {
    let run = 0
    for (const ranked of order) {
      run = ranked.slice(0, size).includes(club) ? run + 1 : 0
      longestTopRun = Math.max(longestTopRun, run)
    }
  }
  return {
    correlation: mean(
      pairs.map((i) =>
        correlation(
          clubs.map((club) => points[i]!.get(club)!),
          clubs.map((club) => points[i + 1]!.get(club)!),
        ),
      ),
    ),
    topStays: stays((ranked) => ranked.slice(0, size)),
    bottomStays: stays((ranked) => ranked.slice(-size)),
    longestTopRun,
    firstPlaceClubs: new Set(order.map((ranked) => ranked[0])).size,
  }
}

/** The standard deviation of Club points in a Season. */
export function pointsSpread(record: SeasonRecord): number {
  const points = record.standings.map((row) => row.points)
  const centre = mean(points)
  return Math.sqrt(points.reduce((sum, p) => sum + (p - centre) ** 2, 0) / (points.length - 1))
}

/** The age bands of the career-shape assertion (`04-validation-targets.md`). */
export const LEVEL_AGE_BANDS = [
  { label: '21 or younger', from: 0, to: 21 },
  { label: '22-24', from: 22, to: 24 },
  { label: '25-27', from: 25, to: 27 },
  { label: '28-30', from: 28, to: 30 },
  { label: '31-33', from: 31, to: 33 },
  { label: '34 or older', from: 34, to: 99 },
] as const

/** The mean level of the Skaters on the Rosters as a Season ended, by age band. */
export function levelByAge(
  records: readonly SeasonRecord[],
): { label: string; level: number; players: number }[] {
  const skaters = records.flatMap((record) =>
    record.roster.filter((entry) => entry.position !== 'G'),
  )
  return LEVEL_AGE_BANDS.map(({ label, from, to }) => {
    const members = skaters.filter((entry) => entry.age >= from && entry.age <= to)
    return { label, level: mean(members.map((entry) => entry.level)), players: members.length }
  })
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

function correlation(a: readonly number[], b: readonly number[]): number {
  const ma = mean(a)
  const mb = mean(b)
  let covariance = 0
  let va = 0
  let vb = 0
  for (let i = 0; i < a.length; i++) {
    covariance += (a[i]! - ma) * (b[i]! - mb)
    va += (a[i]! - ma) ** 2
    vb += (b[i]! - mb) ** 2
  }
  return covariance / Math.sqrt(va * vb)
}

/**
 * How Players move between Clubs over a run, as `07-league-over-time.md`
 * measures it (#122, #138), folded from the records: Players with 20 Fixtures or
 * more, a Player's Club in a Season the one he played for last, and at the start
 * of the next the one he played for first, which is the Club he left in his
 * first move of that Season when he had one. A move during a Season is a trade
 * or a claim of a Player who played for both Clubs in it, before the move and
 * after, dated by its day.
 */
export interface Movement {
  /** Share of Players with 20+ Fixtures, who play the next Season, doing so for another Club. */
  anotherClubNextSeason: number
  /** Share of Players with 20+ Fixtures who moved during the Season. */
  moreThanOneClub: number
  /** Share of moves during a Season in the 14 days before the deadline. */
  nearDeadline: number
  /** Mean share of a Club's Skater ice time played by Skaters who played for it the Season before. */
  continuity: number
  /** Moves during a Season, per Season. */
  movesPerSeason: number
}

const REGULAR_FIXTURES = 20
const NEAR_DEADLINE_DAYS = 14

export function movement(records: readonly SeasonRecord[]): Movement {
  const lines = (record: SeasonRecord) =>
    new Map<PlayerId, { clubId: ClubId; gamesPlayed: number; iceTimeSeconds: number }>([
      ...Object.entries(record.totals.regular.goalies).map(
        ([id, line]) => [id, { ...line, iceTimeSeconds: 0 }] as const,
      ),
      ...Object.entries(record.totals.regular.skaters),
    ])
  const firstMove = (record: SeasonRecord, id: PlayerId) =>
    (record.transfers ?? []).find((t) => t.playerId === id)
  let eligible = 0
  let another = 0
  let regulars = 0
  let moved = 0
  let moves = 0
  let near = 0
  const continuity: number[] = []
  records.forEach((record, s) => {
    const now = lines(record)
    // Played for both: games before the move, and more after it.
    const both = (record.transfers ?? []).filter(
      (t) => t.gamesBefore > 0 && (now.get(t.playerId)?.gamesPlayed ?? 0) > t.gamesBefore,
    )
    const movers = new Set(both.map((t) => t.playerId))
    for (const [id, line] of now) {
      if (line.gamesPlayed < REGULAR_FIXTURES) continue
      regulars++
      if (movers.has(id)) moved++
    }
    for (const t of both) {
      moves++
      if (
        record.deadline !== undefined &&
        t.day >= record.deadline - NEAR_DEADLINE_DAYS &&
        t.day < record.deadline
      )
        near++
    }
    const next = records[s + 1]
    if (!next) return
    const after = lines(next)
    for (const [id, line] of now) {
      const then = after.get(id)
      if (line.gamesPlayed < REGULAR_FIXTURES || !then || then.gamesPlayed < 1) continue
      eligible++
      const startClub = firstMove(next, id)?.fromClubId ?? then.clubId
      if (startClub !== line.clubId) another++
    }
    const byClub = new Map<ClubId, { all: number; kept: number }>()
    for (const [id, line] of Object.entries(next.totals.regular.skaters)) {
      const club = byClub.get(line.clubId) ?? { all: 0, kept: 0 }
      club.all += line.iceTimeSeconds
      if (record.totals.regular.skaters[id]?.clubId === line.clubId)
        club.kept += line.iceTimeSeconds
      byClub.set(line.clubId, club)
    }
    for (const club of byClub.values()) if (club.all > 0) continuity.push(club.kept / club.all)
  })
  return {
    anotherClubNextSeason: eligible > 0 ? another / eligible : 0,
    moreThanOneClub: regulars > 0 ? moved / regulars : 0,
    nearDeadline: moves > 0 ? near / moves : 0,
    continuity:
      continuity.length > 0 ? continuity.reduce((a, b) => a + b, 0) / continuity.length : 0,
    movesPerSeason: records.length > 0 ? moves / records.length : 0,
  }
}
