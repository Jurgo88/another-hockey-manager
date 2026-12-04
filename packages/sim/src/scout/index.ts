import {
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  GOALIE_ATTRIBUTE_KEYS,
  SKATER_ATTRIBUTE_KEYS,
} from '../domain/attributes.js'
import { isSkater, type ClubId, type Player, type PlayerId } from '../domain/player.js'
import { DEFAULT_CONFIDENCE, type AttributeProvenance } from '../domain/provenance.js'
import type { ScoutingAssignment, ScoutingState, ScoutingViolation } from '../domain/scouting.js'
import { createRng } from '../rng/index.js'

/**
 * Each Club's view of a Player (ADR-035): for every attribute and for
 * `potential`, the true value plus an error. The error is a fixed draw for that
 * Club, Player and attribute, from a stream forked from the run's seed (D-08),
 * times a spread that narrows as the Club observes him. The draw does not move,
 * so when he develops every Club's estimate moves with him.
 *
 * Pure arithmetic throughout: the draw is a sum of uniforms and the narrowing
 * a series, so no `log`, `cos`, `exp` or fractional power can differ in its last
 * bit between platforms (D-01, #143).
 *
 * Nothing in the simulation reads a view yet (#149); the assistant's decisions
 * move over to it in 8b.
 */

/**
 * How scouting narrows, as starting values (ADR-035), refitted with the long
 * run. An object, so a calibration can patch it.
 */
export const SCOUTING = {
  /** Assignments every Club has in a scouting year: an Offseason and the Season after it. */
  assignments: 12,
  /** The spread, in attribute points, at confidence 0. */
  maxSpread: 5,
  /** The observation over which what is left unknown falls by a factor of e. */
  scale: 40,
  /** What a league Fixture a Player plays adds to every Club's observation of him... */
  fixture: 1,
  /** ...and to his own Club's, which watches him as a coach does. */
  ownFixture: 3,
  /** What an assignment on one Player adds. */
  player: 40,
  /** What an assignment on the draft class adds to each prospect in it. */
  classMember: 10,
  /** The confidence `potential` starts from: it is never measured, so always that of a generated value. */
  potentialConfidence: DEFAULT_CONFIDENCE.generated,
  /** Of the assistant's assignments, those on the draft class while one is open; the rest go to Players. */
  assistantClass: 4,
}

/** An estimate and how far it can be trusted: its spread, in attribute points, as one standard deviation. */
export interface Estimate {
  value: number
  spread: number
}

/** A Club's view of one Player. */
export interface PlayerView {
  attributes: Readonly<Record<string, Estimate>>
  potential: Estimate
  /** How much the Club has observed him, Fixtures and assignments together. */
  observed: number
}

/** What a Scout reads from the run. */
export interface ScoutInput {
  seed: number
  scouting: ScoutingState
  /** League Fixtures a Player has played in the Season under way, not yet in `scouting.games`. */
  gamesNow: (playerId: PlayerId) => number
  /**
   * How far a Player's `potential` can still move by development, in points
   * (ADR-028): its spread never goes below it. Zero once it has settled.
   */
  drift: (player: Player) => number
}

/** sqrt(3): a sum of four uniforms has variance 1/3. */
const SQRT_3 = 1.7320508075688772

/**
 * e^-x for x >= 0: halved until small, a Taylor series, squared back. Only
 * + - * / are used, which IEEE rounds the same on every platform (#143).
 */
export function expNeg(x: number): number {
  let reduced = x
  let halvings = 0
  while (reduced > 0.5) {
    reduced /= 2
    halvings++
  }
  let term = 1
  let sum = 1
  for (let n = 1; n <= 14; n++) {
    term *= -reduced / n
    sum += term
  }
  for (let i = 0; i < halvings; i++) sum *= sum
  return sum
}

/** Confidence after `observed`, from `start`: c = 1 - (1 - c0)·e^(-s/scale). */
export function confidenceAfter(start: number, observed: number): number {
  return 1 - (1 - start) * expNeg(observed / SCOUTING.scale)
}

/** The spread at a confidence: 5·(1 - c). */
export function spreadAt(confidence: number): number {
  return SCOUTING.maxSpread * (1 - confidence)
}

/**
 * How many spreads each side of the estimate a range shows (#154): at 1.25 the
 * truth lies inside it for about 85% of the attributes of a Player nobody has
 * watched, above the 80% the Phase 3 gate asks; at 1 it was 76%. Display only:
 * no decision reads it.
 */
export const RANGE_SPREADS = 1.25

/**
 * The range a Manager is shown for an estimate (ADR-035): centred on the
 * estimate, not on the truth, `RANGE_SPREADS` spreads each side, rounded and
 * clamped to the scale. The truth lies inside it most of the time, but not in
 * its middle.
 */
export function scoutedRange(
  estimate: Estimate,
  options: { min?: number; max?: number } = {},
): { low: number; high: number; spread: number } {
  const { min = ATTRIBUTE_MIN, max = ATTRIBUTE_MAX } = options
  const half = RANGE_SPREADS * estimate.spread
  return {
    low: Math.max(min, Math.min(max, Math.round(estimate.value - half))),
    high: Math.min(max, Math.max(min, Math.round(estimate.value + half))),
    spread: estimate.spread,
  }
}

const keysOf = (player: Player): readonly string[] =>
  isSkater(player) ? SKATER_ATTRIBUTE_KEYS : GOALIE_ATTRIBUTE_KEYS

const clampToScale = (value: number) => Math.max(ATTRIBUTE_MIN, Math.min(ATTRIBUTE_MAX, value))

/** The errors drawn over each scouting state, by seed, Club and Player: pure, so kept. */
const banks = new WeakMap<ScoutingState, Map<string, readonly number[]>>()

/**
 * Every Club's view of the Players of one run at one moment, computed when
 * asked and kept (ADR-035): a caller makes one for a day, or a round between
 * Seasons, and asks it as often as it likes.
 */
export class Scout {
  private readonly views = new WeakMap<Player, Map<ClubId, PlayerView>>()
  private readonly estimated = new WeakMap<PlayerView, Readonly<Record<string, number>>>()
  private readonly errors: Map<string, readonly number[]>

  constructor(private readonly input: ScoutInput) {
    // The errors never change while the scouting state stands, so every Scout
    // over it shares them: a Season's days ask the same of thousands of Players.
    let bank = banks.get(input.scouting)
    if (!bank) banks.set(input.scouting, (bank = new Map<string, readonly number[]>()))
    this.errors = bank
  }

  /** The run whose Players it sees. */
  get seed(): number {
    return this.input.seed
  }

  /**
   * How much `clubId` has observed a Player (ADR-035): every league Fixture he
   * played counts for every Club, more for his own, and what the Club's
   * assignments added.
   */
  observed(clubId: ClubId, player: Player): number {
    const { scouting, gamesNow } = this.input
    const games = (scouting.games[player.id] ?? 0) + gamesNow(player.id)
    const perFixture = clubId === player.clubId ? SCOUTING.ownFixture : SCOUTING.fixture
    return games * perFixture + (scouting.watched[clubId]?.[player.id] ?? 0)
  }

  /** `clubId`'s view of a Player. */
  view(clubId: ClubId, player: Player): PlayerView {
    // Kept by the Player as he is: a copy of him, traded or signed, is seen again.
    let byClub = this.views.get(player)
    if (!byClub) this.views.set(player, (byClub = new Map<ClubId, PlayerView>()))
    const known = byClub.get(clubId)
    if (known) return known
    const view = this.computed(clubId, player)
    byClub.set(clubId, view)
    return view
  }

  /**
   * A Player as `clubId` sees him: his estimates in place of his attributes and
   * `potential`, unrounded and on the scale, everything else as he is. What an
   * assistant decision reads in place of the Player (8b).
   */
  seen<P extends Player>(clubId: ClubId, player: P): P {
    const view = this.view(clubId, player)
    const attributes = this.estimated.get(view)!
    return { ...player, attributes, potential: view.potential.value }
  }

  private computed(clubId: ClubId, player: Player): PlayerView {
    const observed = this.observed(clubId, player)
    const keys = keysOf(player)
    // By how many too: a generated fill's id may name a Goalie in one run of the
    // phase between Seasons and a Skater in another.
    const count = keys.length + 1
    const errorKey = `${this.input.seed}|${clubId}|${player.id}|${count}`
    let errors = this.errors.get(errorKey)
    if (!errors) {
      errors = errorsOf(this.input.seed, clubId, player.id, count)
      this.errors.set(errorKey, errors)
    }
    const provenance = player.provenance as
      Readonly<Record<string, AttributeProvenance>> | undefined
    const values = player.attributes as unknown as Readonly<Record<string, number>>
    // confidenceAfter for every attribute, with e^(-s/scale) worked out once.
    const decay = expNeg(observed / SCOUTING.scale)
    const spreadFrom = (start: number) => spreadAt(1 - (1 - start) * decay)
    const attributes: Record<string, Estimate> = {}
    const estimated: Record<string, number> = {}
    keys.forEach((key, i) => {
      const spread = spreadFrom(provenance?.[key]?.confidence ?? DEFAULT_CONFIDENCE.generated)
      const value = clampToScale(values[key]! + errors[i]! * spread)
      attributes[key] = { value, spread }
      estimated[key] = value
    })
    const spread = Math.max(spreadFrom(SCOUTING.potentialConfidence), this.input.drift(player))
    const potential = {
      value: clampToScale(player.potential + errors[keys.length]! * spread),
      spread,
    }
    const view = { attributes, potential, observed }
    this.estimated.set(view, estimated)
    return view
  }
}

/**
 * The fixed errors of `clubId`'s view of a Player, one for each attribute in
 * order and then `potential`, from a stream of their own (D-08). Each is a sum
 * of four uniforms scaled to a standard deviation of 1: bell-shaped, bounded at
 * about 3.5, and pure arithmetic.
 */
function errorsOf(seed: number, clubId: ClubId, playerId: PlayerId, count: number): number[] {
  const rng = createRng(seed).fork(`scout:${clubId}:${playerId}`)
  return Array.from(
    { length: count },
    () => (rng.next() + rng.next() + rng.next() + rng.next() - 2) * SQRT_3,
  )
}

/** The draft class open to scout, if any, and who is in it. */
export interface OpenClass {
  year: number
  playerIds: readonly PlayerId[]
}

/** Assignments `clubId` has made in the scouting year under way. */
export function assignmentsOf(
  scouting: ScoutingState,
  clubId: ClubId,
): readonly ScoutingAssignment[] {
  return scouting.assignments[clubId] ?? []
}

/**
 * The rules `clubId`'s new assignments break (ADR-035): no more in a scouting
 * year than every Club has, only Players in the league, and a class only while
 * it is open to scout. Assigning the same Player or class again is allowed: it
 * looks closer.
 */
export function assignmentViolations(
  scouting: ScoutingState,
  clubId: ClubId,
  assignments: readonly ScoutingAssignment[],
  knows: (playerId: PlayerId) => boolean,
  open: OpenClass | null,
): ScoutingViolation[] {
  const violations: ScoutingViolation[] = []
  const count = assignmentsOf(scouting, clubId).length + assignments.length
  if (count > SCOUTING.assignments) {
    violations.push({ kind: 'tooMany', count, max: SCOUTING.assignments })
  }
  for (const assignment of assignments) {
    if (assignment.kind === 'player' && !knows(assignment.playerId)) {
      violations.push({ kind: 'unknownPlayer', playerId: assignment.playerId })
    }
    if (assignment.kind === 'class' && open?.year !== assignment.year) {
      violations.push({ kind: 'noClass', year: assignment.year })
    }
  }
  return violations
}

/**
 * Scouting with `clubId`'s assignments made: kept for the year, and what they
 * observe counted at once. A class assignment observes everyone in the class.
 * The caller has checked them.
 */
export function withAssignments(
  scouting: ScoutingState,
  clubId: ClubId,
  assignments: readonly ScoutingAssignment[],
  open: OpenClass | null,
): ScoutingState {
  if (assignments.length === 0) return scouting
  const watched = { ...scouting.watched[clubId] }
  for (const assignment of assignments) {
    const added =
      assignment.kind === 'player'
        ? [{ id: assignment.playerId, by: SCOUTING.player }]
        : (open?.playerIds ?? []).map((id) => ({ id, by: SCOUTING.classMember }))
    for (const { id, by } of added) watched[id] = (watched[id] ?? 0) + by
  }
  return {
    ...scouting,
    watched: { ...scouting.watched, [clubId]: watched },
    assignments: {
      ...scouting.assignments,
      [clubId]: [...assignmentsOf(scouting, clubId), ...assignments],
    },
  }
}

/**
 * The assistant's assignments for a Club that has made none this year
 * (ADR-035): `SCOUTING.assistantClass` on the class while one is open, and the
 * rest of the year's Players less those, to the first of `ranked`, the
 * Players it is weighing, best first. Without an open class, those on the class
 * are not made. The same for every Club (D-04).
 */
export function assistantAssignments(
  open: OpenClass | null,
  ranked: readonly PlayerId[],
): ScoutingAssignment[] {
  const onClass: ScoutingAssignment[] = open
    ? Array.from({ length: SCOUTING.assistantClass }, () => ({ kind: 'class', year: open.year }))
    : []
  const players = SCOUTING.assignments - SCOUTING.assistantClass
  const onPlayers = ranked
    .slice(0, players)
    .map((playerId): ScoutingAssignment => ({ kind: 'player', playerId }))
  return [...onClass, ...onPlayers]
}

/**
 * Scouting as a Season ends: the league Fixtures each Player played in it
 * added to his count. `played` is folded from the Season's totals (D-03).
 */
export function afterSeason(
  scouting: ScoutingState,
  played: Readonly<Record<PlayerId, number>>,
): ScoutingState {
  const games = { ...scouting.games }
  for (const [id, count] of Object.entries(played)) {
    if (count > 0) games[id] = (games[id] ?? 0) + count
  }
  return { ...scouting, games }
}

/**
 * Scouting for a new scouting year: assignments start again, and what is kept
 * of Players no longer in the league is dropped.
 */
export function newYear(
  scouting: ScoutingState,
  inLeague: (playerId: PlayerId) => boolean,
): ScoutingState {
  const keep = <V>(record: Readonly<Record<PlayerId, V>>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => inLeague(id)))
  const watched = Object.fromEntries(
    Object.entries(scouting.watched)
      .map(([clubId, byPlayer]) => [clubId, keep(byPlayer)] as const)
      .filter(([, byPlayer]) => Object.keys(byPlayer).length > 0),
  )
  return { games: keep(scouting.games), watched, assignments: {} }
}
