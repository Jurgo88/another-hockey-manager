import type { ClubId, PlayerId } from './player.js'

/**
 * What a run keeps of scouting (ADR-035): counts only, plain JSON (ADR-014). A
 * Club's estimate of a Player is recomputed from these and a draw of its own
 * (D-08), so nothing here is a value anyone believes.
 */
export interface ScoutingState {
  /**
   * League Fixtures each Player played in the Seasons already ended, regular
   * Season and playoffs, folded from their records (D-03). The Season under way
   * adds its own from its totals.
   */
  games: Readonly<Record<PlayerId, number>>
  /** How much each Club has observed each Player by assignment, non-zero entries only. */
  watched: Readonly<Record<ClubId, Readonly<Record<PlayerId, number>>>>
  /**
   * Each Club's assignments in the scouting year under way: an Offseason and the
   * Season after it. Kept to count them against the year's number and to show them.
   */
  assignments: Readonly<Record<ClubId, readonly ScoutingAssignment[]>>
}

/** One scouting assignment: one Player, or the draft class about to be picked from. */
export type ScoutingAssignment =
  | { kind: 'player'; playerId: PlayerId }
  /** The class of the draft before Season `year`. */
  | { kind: 'class'; year: number }

/**
 * A rule assignments break (ADR-035). Data, as a Lineup's violations are, so a
 * Manager reads it in his own language.
 */
export type ScoutingViolation =
  /** The Club would make more assignments this scouting year than every Club has. */
  | { kind: 'tooMany'; count: number; max: number }
  | { kind: 'unknownPlayer'; playerId: PlayerId }
  /** No draft class is open to scout, or not the one named. */
  | { kind: 'noClass'; year: number }

export const NO_SCOUTING: ScoutingState = { games: {}, watched: {}, assignments: {} }
