import type { Club, ClubId, FreeAgent, Offer, Offseason, PlayerId } from '@ahm/sim'
import {
  displayName,
  freeAgentAsk,
  isGoalie,
  MARKET,
  maxOfferTerm,
  naturalPosition,
  positionGroup,
  proposedOffers,
} from '@ahm/sim'
import { rolesIn, statLine } from './trades'

/**
 * The free-agent market in the application (ADR-032, #169). The Manager makes
 * his Club's offers round by round, or leaves a round to the assistant, whose
 * offers fill the page until he changes them. Of a free agent he sees what is
 * public (the author's choice of 2026-12-29, until scouting's view in item 12):
 * age, position, where he comes from, last Season's statistics and role, and his
 * ask, never an attribute.
 */

/** Shares of the ask an offer may name, in steps of 5 points (the author's choice of 2027-01-01). */
export const OFFER_SHARES: readonly number[] = [0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25]

/** What an offer at a share of the ask costs: within the band, the minimum and the maximum. */
export function offerCapHit(off: Offseason, playerId: PlayerId, years: number, share: number) {
  const ask = freeAgentAsk(off, playerId, years).capHit
  const { minimum, maximum } = off.ended.capRules
  const low = Math.max(minimum, ask * MARKET.band.low)
  const high = Math.min(maximum, ask * MARKET.band.high)
  return Math.min(high, Math.max(low, ask * share))
}

/** The step of the ask nearest an offer's cap hit, as the page shows it. */
export function shareOf(off: Offseason, offer: Offer): number {
  const ask = freeAgentAsk(off, offer.playerId, offer.years).capHit
  const share = offer.capHit / ask
  return OFFER_SHARES.reduce((best, s) => (Math.abs(s - share) < Math.abs(best - share) ? s : best))
}

/**
 * The offers a request names, priced at their share of the ask. Null when the
 * request is not a list of offers; a Player who is no free agent is priced at
 * nothing, and the rules name him.
 */
export function offersOf(off: Offseason, body: unknown): Offer[] | null {
  const list = (body as { offers?: unknown } | null)?.offers
  if (!Array.isArray(list)) return null
  const agents = new Set(off.freeAgents.map((a) => a.player.id))
  const offers: Offer[] = []
  for (const item of list as unknown[]) {
    const { playerId, years, share } = (item ?? {}) as Record<string, unknown>
    if (typeof playerId !== 'string' || !Number.isInteger(years) || typeof share !== 'number') {
      return null
    }
    if (!OFFER_SHARES.some((s) => Math.abs(s - share) < 1e-9)) return null
    const term = years as number
    const priced = agents.has(playerId) && term >= 1
    offers.push({
      playerId,
      years: term,
      capHit: priced ? offerCapHit(off, playerId, term, share) : 0,
    })
  }
  return offers
}

/**
 * The Club's offers this round: its own if it declared them, the assistant's
 * otherwise. In the first round its offers to its own Players testing the market
 * stand whatever it declares, at their ask, unless it offers them more (ADR-032).
 */
export function offersThisRound(off: Offseason, clubId: ClubId): Offer[] {
  const offers = [...(off.offers[clubId] ?? proposedOffers(off, clubId))]
  if (off.round !== 1) return offers
  for (const agent of off.freeAgents) {
    if (agent.standing?.clubId !== clubId) continue
    if (offers.some((o) => o.playerId === agent.player.id)) continue
    const { years } = agent.standing
    offers.push({
      playerId: agent.player.id,
      years,
      capHit: freeAgentAsk(off, agent.player.id, years).capHit,
    })
  }
  return offers
}

/** A free agent as any Manager sees him: public facts and what he asks of this Club. */
export function publicAgent(
  off: Offseason,
  agent: FreeAgent,
  clubId: ClubId,
  roles: (club: Club) => Map<PlayerId, string>,
) {
  const { player } = agent
  const from =
    agent.origin === 'outside'
      ? null
      : (off.ended.clubs.find((c) => c.id === player.clubId) ?? null)
  const maxTerm = maxOfferTerm(off, player.id, clubId)
  return {
    id: player.id,
    name: displayName(player),
    age: player.age,
    position: naturalPosition(player),
    group: positionGroup(player),
    goalie: isGoalie(player),
    origin: agent.origin,
    from: from ? { id: from.id, name: from.name } : null,
    role: agent.origin === 'league' && from ? (roles(from).get(player.id) ?? null) : null,
    lastSeason: statLine(off.ended.totals.regular, player),
    // His own Club's offer stands in the first round (ADR-032).
    standing: off.round === 1 && agent.standing?.clubId === clubId ? agent.standing.years : null,
    drawn: freeAgentAsk(off, player.id).years,
    asks: Array.from({ length: maxTerm }, (_, i) => {
      const years = i + 1
      return { years, capHit: freeAgentAsk(off, player.id, years).capHit }
    }),
  }
}

/** Every free agent as the page lists him: by group, then by what he asks, highest first. */
export function publicAgents(off: Offseason, clubId: ClubId) {
  const cache = new Map<ClubId, Map<PlayerId, string>>()
  const roles = (club: Club) => {
    if (!cache.has(club.id)) cache.set(club.id, rolesIn(club, off.ended.totals.regular))
    return cache.get(club.id)!
  }
  const order = { forward: 0, defence: 1, goalie: 2 } as const
  return off.freeAgents
    .map((agent) => publicAgent(off, agent, clubId, roles))
    .sort(
      (a, b) =>
        order[a.group] - order[b.group] ||
        b.asks[0]!.capHit - a.asks[0]!.capHit ||
        (a.id < b.id ? -1 : 1),
    )
}
