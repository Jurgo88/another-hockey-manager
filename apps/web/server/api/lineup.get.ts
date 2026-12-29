import { daysOut, deadCharge, displayName, fatigueBeforeNext, isFollowed } from '@ahm/sim'
import type { LineupPage } from '~~/shared/types/lineup'

export default defineEventHandler(async (event): Promise<LineupPage> => {
  const manager = await requireManager(event)
  const { clubId, state } = await requireSeason(manager.id)
  const club = state.clubs.find((candidate) => candidate.id === clubId)!
  const fatigue = fatigueBeforeNext(state, clubId)

  const rules = state.capRules
  return {
    lineup: state.lineups[clubId]!,
    locked: isFollowed(state, clubId),
    playoffCap:
      state.playoffs !== null && rules.playoffs === 'dressed'
        ? { dead: deadCharge(state.deadMoney[clubId]), currency: rules.upperLimit }
        : null,
    players: [
      ...club.skaters.map((skater) => ({
        id: skater.id,
        name: displayName(skater),
        positions: skater.preferredPositions,
        out: daysOut(state, skater.id),
        fatigue: fatigue[skater.id] ?? 0,
        capHit: skater.contract?.capHit ?? 0,
      })),
      ...club.goalies.map((goalie) => ({
        id: goalie.id,
        name: displayName(goalie),
        positions: ['G'],
        out: daysOut(state, goalie.id),
        capHit: goalie.contract?.capHit ?? 0,
      })),
    ],
  }
})
