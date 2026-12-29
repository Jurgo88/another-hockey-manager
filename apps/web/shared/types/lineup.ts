import type { Lineup } from '@ahm/sim'

/** What the Lineup and Tactics screens work from. */
export interface LineupPage {
  lineup: Lineup
  locked: boolean
  players: {
    id: string
    name: string
    positions: readonly string[]
    out: number
    /** 0-100. A Goalie has none. */
    fatigue?: number
    /** His cap hit, as a share of the cap (ADR-030); sent where the playoff cap is shown. */
    capHit?: number
  }[]
  /**
   * In the playoffs, under rules that cap the dressed Lineup (ADR-031): the
   * Club's dead money, which counts beside the dressed, and the cap in currency.
   * Null when no such cap binds.
   */
  playoffCap?: { dead: number; currency: number } | null
}
