import type { Club } from '../domain/club.js'
import type {
  DraftFormat,
  DraftLottery,
  DraftPick,
  MovesViolation,
  Prospect,
  RosterMoves,
} from '../domain/draft.js'
import {
  isGoalie,
  naturalPosition,
  playerLevel,
  positionGroup,
  type ClubId,
  type Player,
  type NaturalPosition,
  type PlayerId,
  type PositionGroup,
  type Skater,
  type SkaterPosition,
} from '../domain/player.js'
import type { PlayoffState } from '../domain/playoff.js'
import { develop, expectedLevel } from '../develop/index.js'
import { ACTIVE_SHAPE, ROSTER_SHAPE } from '../domain/roster.js'
import { sortStandings, type StandingsRow } from '../domain/standings.js'
import { GOALIE_ATTRIBUTE_SPREAD, SKATER_ATTRIBUTE_SPREAD } from '../develop/index.js'
import { generateDistinctNames } from '../generate/names.js'
import { generateGoalie, generateSkater } from '../generate/roster.js'
import { abilityOfLevel, FILL_ABILITY, levelOfAbility } from '../generate/talent.js'
import { gaussian, type Rng } from '../rng/index.js'

/**
 * The entry draft (ADR-024, ADR-028): the order and its lottery, a class of
 * prospects, the picks, and when a prospect is ready to join his Club.
 *
 * Pure: everything random comes from a stream the caller forks by Season
 * (D-08). Every Manager's pick and every Club's moves go through the same
 * functions; where a Club declared nothing, the assistant's choice stands
 * (D-04).
 */

// ---------------------------------------------------------------------------
// The order

/**
 * The first round's order, which every round follows. The Clubs that missed
 * the playoffs go first, worst first, through the lottery; then the playoff
 * Clubs by points, except that those who reached the format's last rounds go
 * last, by how far they went, the champion last of all.
 */
export function draftOrder(
  format: DraftFormat,
  standings: readonly StandingsRow[],
  playoffs: PlayoffState,
  rng: Rng,
): ClubId[] {
  const worstFirst = sortStandings(standings)
    .reverse()
    .map((row) => row.clubId)
  const qualified = new Set(playoffs.bracket.seeds.map((seed) => seed.clubId))
  const rounds = playoffs.bracket.rounds
  const lastRound = (clubId: ClubId) =>
    rounds.findLast((round) =>
      round.series.some((s) => s.higherSeed.clubId === clubId || s.lowerSeed.clubId === clubId),
    )?.round ?? 0
  const roundCount = Math.max(...rounds.map((round) => round.round), 0)
  // A Club that reached one of the last `deepRunsLast` rounds; the champion one more.
  const depth = (clubId: ClubId) => {
    if (!qualified.has(clubId)) return 0
    const reached = lastRound(clubId) + (playoffs.champion === clubId ? 1 : 0)
    return Math.max(0, reached - (roundCount - format.deepRunsLast))
  }

  const missed = worstFirst.filter((clubId) => !qualified.has(clubId))
  const playoff = worstFirst
    .filter((clubId) => qualified.has(clubId))
    .map((clubId, index) => ({ clubId, index, depth: depth(clubId) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index)
    .map((entry) => entry.clubId)
  return [...drawLottery(missed, format.lottery, rng), ...playoff]
}

/**
 * The lottery over Clubs in order, worst first. Each draw picks a winner by the
 * odds of his place, among Clubs that have not yet won, for the next pick. A
 * winner who would move up more than `maxJump` places moves up that many, and
 * the pick goes to the worst Club not yet placed.
 */
export function drawLottery(clubs: readonly ClubId[], lottery: DraftLottery, rng: Rng): ClubId[] {
  const order = [...clubs]
  const oddsOf = new Map(clubs.map((clubId, place) => [clubId, lottery.odds[place] ?? 0]))
  const winners = new Set<ClubId>()
  for (let pick = 0; pick < Math.min(lottery.draws, order.length); pick++) {
    const entries = clubs.filter((clubId) => !winners.has(clubId) && oddsOf.get(clubId)! > 0)
    const total = entries.reduce((sum, clubId) => sum + oddsOf.get(clubId)!, 0)
    if (total <= 0) break
    let ticket = rng.next() * total
    const winner =
      entries.find((clubId) => (ticket -= oddsOf.get(clubId)!) < 0) ?? entries[entries.length - 1]!
    winners.add(winner)
    const at = order.indexOf(winner)
    order.splice(at, 1)
    // A winner already placed above the pick, by a capped draw before, stays where he is.
    order.splice(Math.min(at, Math.max(pick, at - lottery.maxJump)), 0, winner)
  }
  return order
}

// ---------------------------------------------------------------------------
// The class

/**
 * How a class is laid out (ADR-028), in the units development moves a Player
 * in: multiples of his group's attribute spread above or below the level of an
 * undrafted fill at his group. One ladder serves Skaters and Goalies alike.
 *
 * THE VALUES ARE FITTED in #89 against the draft table of the Phase 2 gate, and
 * refitted in #90, once a league opens with prospects: a pick now arrives half a
 * spread better and with half a spread less room, the same ceiling, so a class
 * competes with the four held before it and the league's age holds.
 */
export const DRAFT_CLASS = {
  /**
   * Level above a fill by place in the class, from 0 the best to 1 the last,
   * joined by straight lines. With four rounds of a class half as large again,
   * round 1 is the first sixth and round 4 ends at two thirds. The measured
   * classes fall steeply after round 1 and then run flat: rounds 2 to 4 take
   * three Seasons to debut alike, and differ in how many become regulars.
   */
  level: [
    [0, 1.8],
    [1 / 6, 0.2],
    [2 / 3, -0.4],
    [1, -0.9],
  ],
  /** Room to grow at 18 above his level, by place, the same way. */
  room: [
    [0, 1.5],
    [1 / 6, 0.95],
    [2 / 3, 0.5],
    [1, 0.3],
  ],
  /** Noise about each place on the level ladder. */
  noise: 0.3,
  /**
   * A Goalie sits this many spreads lower on both ladders: the generated
   * league's Goalies sit closer to a fill than its Skaters do.
   */
  goalieShift: 0.2,
  /** Room fewer at 19. */
  roomLessAt19: 0.15,
  /** Noise of the room, only ever upwards. */
  roomNoise: 0.3,
  /** Shares of a class by position, and of those aged 19. */
  goalies: 0.1,
  defence: 0.32,
  aged19: 0.2,
} as const

/** A ladder's value at a place, between its points by a straight line. */
export function onLadder(ladder: readonly (readonly [number, number])[], place: number): number {
  for (let i = 1; i < ladder.length; i++) {
    const [q1, v1] = ladder[i]!
    if (place <= q1 || i === ladder.length - 1) {
      const [q0, v0] = ladder[i - 1]!
      return v0 + ((v1 - v0) * (place - q0)) / (q1 - q0)
    }
  }
  return ladder[0]![1]
}

/** How widely an attribute is spread across a league, in each group (ADR-022). */
export function groupSpread(group: PositionGroup): number {
  return group === 'goalie' ? GOALIE_ATTRIBUTE_SPREAD : SKATER_ATTRIBUTE_SPREAD
}

/** The level of an undrafted fill at a group, the ladder's zero. */
export function fillLevel(group: PositionGroup): number {
  return levelOfAbility(FILL_ABILITY[group])
}

/** How far a level sits above a fill at his group, in spreads: comparable across groups. */
export function aboveFill(level: number, group: PositionGroup): number {
  return (level - fillLevel(group)) / groupSpread(group)
}

/**
 * A class of `size` prospects for the draft before Season `year`, generated
 * with the generator's one-Player functions (ADR-024) at confidence 0.25, and
 * held by no Club. The places on the ladder are fixed; the seed decides who
 * holds them, their positions, ages and the noise.
 */
export function generateClass(rng: Rng, year: number, size: number): Player[] {
  const c = DRAFT_CLASS
  const goalies = Math.round(size * c.goalies)
  const defence = Math.round(size * c.defence)
  const forwardPositions: SkaterPosition[] = ['C', 'LW', 'RW']
  const positions = rng.shuffle(
    Array.from({ length: size }, (_, i): SkaterPosition | 'G' =>
      i < goalies
        ? 'G'
        : i < goalies + defence
          ? (['LD', 'RD'] as const)[i % 2]!
          : forwardPositions[i % 3]!,
    ),
  )
  const names = generateDistinctNames(rng, size)

  return positions.map((position, i) => {
    const group: PositionGroup =
      position === 'G' ? 'goalie' : position === 'LD' || position === 'RD' ? 'defence' : 'forward'
    const spread = groupSpread(group)
    const place = (i + 0.5) / size
    const shift = group === 'goalie' ? c.goalieShift : 0
    const z = onLadder(c.level, place) - shift + gaussian(rng) * c.noise
    const age = rng.chance(c.aged19) ? 19 : 18
    const room =
      onLadder(c.room, place) -
      shift -
      (age === 19 ? c.roomLessAt19 : 0) +
      Math.abs(gaussian(rng)) * c.roomNoise
    const level = fillLevel(group) + z * spread
    const ability = abilityOfLevel(level)
    const headroom = Math.max(0, abilityOfLevel(level + Math.max(0, room) * spread) - ability)
    const spec = {
      id: `draft-y${year}-${i}`,
      clubId: '',
      person: names[i]!,
      ability,
      age,
      headroom,
    }
    return position === 'G'
      ? generateGoalie(rng, spec)
      : generateSkater(rng, { ...spec, natural: position })
  })
}

// ---------------------------------------------------------------------------
// The picks

/**
 * The assistant's view of a prospect: the top of his range, how far his
 * `potential` sits above a fill at his group, then his level the same way
 * (ADR-028). Need at a position is not part of it.
 */
export function assistantRanking<P extends Player>(prospects: readonly P[]): P[] {
  const score = (player: Player) => {
    const group = positionGroup(player)
    return {
      top: aboveFill(player.potential, group),
      now: aboveFill(playerLevel(player), group),
    }
  }
  return prospects
    .map((player) => ({ player, ...score(player) }))
    .sort(
      (a, b) =>
        b.top - a.top ||
        b.now - a.now ||
        (a.player.id < b.player.id ? -1 : a.player.id > b.player.id ? 1 : 0),
    )
    .map((entry) => entry.player)
}

/**
 * Every pick of a draft, round by round in the order of the first: the first
 * prospect on the Club's list still available, or the assistant's choice. The
 * prospects come back held by the Clubs that picked them.
 */
export function makePicks(
  format: DraftFormat,
  year: number,
  order: readonly ClubId[],
  draftClass: readonly Player[],
  lists: Readonly<Record<ClubId, readonly PlayerId[]>>,
): { picks: DraftPick[]; prospects: Prospect[] } {
  const { picks, prospects } = continuePicks(format, year, order, draftClass, lists, [])
  return { picks, prospects }
}

/** The next pick after `made` picks: its number, round and Club, or null once the draft is over. */
export function onTheClock(
  format: DraftFormat,
  order: readonly ClubId[],
  made: number,
  ownerOf: PickOwner = (_round, clubId) => clubId,
): { pick: number; round: number; clubId: ClubId; fromClubId: ClubId } | null {
  if (order.length === 0 || made >= format.rounds * order.length) return null
  const round = Math.floor(made / order.length) + 1
  const fromClubId = order[made % order.length]!
  return { pick: made + 1, round, clubId: ownerOf(round, fromClubId), fromClubId }
}

/**
 * Who uses a pick of a round that keeps a Club's place in the order: the Club
 * itself unless it was traded (ADR-033).
 */
export type PickOwner = (round: number, clubId: ClubId) => ClubId

/** The next pick, made with `player`: it goes to the Club on the clock (ADR-028 amendment, #92). */
export function takePick(
  format: DraftFormat,
  year: number,
  order: readonly ClubId[],
  made: number,
  player: Player,
  ownerOf?: PickOwner,
): { pick: DraftPick; prospect: Prospect } {
  const clock = onTheClock(format, order, made, ownerOf)
  if (!clock) throw new Error('The draft is over')
  const { pick, round, clubId, fromClubId } = clock
  return {
    pick: {
      year,
      round,
      pick,
      clubId,
      playerId: player.id,
      ...(fromClubId !== clubId ? { fromClubId } : {}),
    },
    prospect: { player: { ...player, clubId }, year, round, pick },
  }
}

/**
 * The picks of a draft from where it stands (ADR-028 amendment, #92): each
 * Club's first listed prospect still available, or the assistant's choice,
 * until the draft is over, the class runs out, or `stop` says the Club on the
 * clock picks for itself. A draft made in parts is the draft made at once.
 * The assistant ranks the class as the Club on the clock sees it (`view`,
 * ADR-035); the prospect it takes is the one as he is.
 */
export function continuePicks(
  format: DraftFormat,
  year: number,
  order: readonly ClubId[],
  available: readonly Player[],
  lists: Readonly<Record<ClubId, readonly PlayerId[]>>,
  made: readonly DraftPick[],
  stop: (clubId: ClubId) => boolean = () => false,
  ownerOf?: PickOwner,
  view: (clubId: ClubId, player: Player) => Player = (_clubId, player) => player,
): { picks: DraftPick[]; prospects: Prospect[]; available: Player[] } {
  const left = new Map(available.map((player) => [player.id, player]))
  // The assistant's order is total, so ranking once equals ranking what is left,
  // once for each Club.
  const rankings = new Map<ClubId, PlayerId[]>()
  const rankingOf = (clubId: ClubId): PlayerId[] => {
    const known = rankings.get(clubId)
    if (known) return known
    const ranked = assistantRanking(available.map((player) => view(clubId, player))).map(
      (player) => player.id,
    )
    rankings.set(clubId, ranked)
    return ranked
  }
  const picks = [...made]
  const prospects: Prospect[] = []
  for (;;) {
    const clock = onTheClock(format, order, picks.length, ownerOf)
    if (!clock || left.size === 0 || stop(clock.clubId)) break
    const listed = (lists[clock.clubId] ?? []).find((id) => left.has(id))
    const player = left.get(listed ?? rankingOf(clock.clubId).find((id) => left.has(id))!)!
    const taken = takePick(format, year, order, picks.length, player, ownerOf)
    left.delete(player.id)
    picks.push(taken.pick)
    prospects.push(taken.prospect)
  }
  return { picks, prospects, available: [...left.values()] }
}

/**
 * The prospects a league holds as it opens (ADR-028 amendment, #90): the
 * classes of its last `rightsSeasons` drafts, those before Season 1 and the
 * Seasons before it, as if the league had been running. Each class is
 * generated and picked by the assistant in an order drawn at random, then
 * developed off a Roster for every Season since its draft, as rights held in a
 * run are. Every class draws from a stream of its own (D-08). Without them, the
 * cohorts of 18 to 21 at the start are never drafted, and leave a hole in the
 * league's ages ten Seasons on.
 */
export function openingProspects(
  format: DraftFormat,
  clubIds: readonly ClubId[],
  rng: Rng,
): Prospect[] {
  const size = Math.round(clubIds.length * format.rounds * format.classSize)
  return Array.from({ length: format.rightsSeasons }, (_, held) => 1 - held).flatMap((year) => {
    const stream = rng.fork(`opening:y${year}`)
    const order = stream.fork('order').shuffle([...clubIds])
    const { prospects } = makePicks(
      format,
      year,
      order,
      generateClass(stream.fork('class'), year, size),
      {},
    )
    return prospects.map((prospect) => {
      let player = prospect.player
      for (let season = year; season < 1; season++) {
        const grown = develop(player, stream.fork(`develop:y${season}:${player.id}`), {
          regular: false,
        })
        player = { ...grown, age: grown.age + 1 }
      }
      return { ...prospect, player }
    })
  })
}

// ---------------------------------------------------------------------------
// Call-ups and releases

const SHAPE: Readonly<Record<PositionGroup, number>> = {
  forward: ROSTER_SHAPE.forwards,
  defence: ROSTER_SHAPE.defence,
  goalie: ROSTER_SHAPE.goalies,
}

/**
 * The level a Club expects of a Player next Season (ADR-028 amendment): whom
 * to call up and whom to release is chosen a Season ahead, so a declining
 * veteran makes room before a young Player still growing.
 */
const outlook = (player: Player) => expectedLevel(player)

/**
 * How much better next Season a prospect must look than the weakest at his
 * position for a Club to release one for the other. A gap takes any ready
 * prospect; a swap wants a clear gain.
 *
 * FITTED in #90 against the leaving and age tables of the Phase 2 gate.
 *
 * `gap`: how much weaker a prospect may look than the weakest at his position
 * and still take a gap. FITTED in #130 at 4 levels: without a farm a prospect
 * has nowhere else to grow, and at 0 the draft's targets and the tenth
 * Season's scoring fell out of their bands. A stand-in until the farm
 * (ADR-036), which took it back to 0 in #133: a prospect not ready for the
 * Roster signs and grows on loan or on the farm instead.
 */
export const SWAP = { margin: 1, gap: 0 }

/**
 * When the assistant signs a prospect to his entry-level contract (ADR-036,
 * #133): once the level expected of him next Season reaches that of an
 * undrafted fill at his group, or `above` spreads of his group more, a bar
 * that does not rise with the league, and
 * while the Club holds fewer than `upTo` contracts, a loan not counted. An
 * estimate: NHL Clubs hold 45 to 50 contracts with their juniors, fewer counted.
 */
export const SIGNING = { upTo: 40, above: 0 }

/** What a Club's moves are kept to between Seasons (ADR-036). */
export interface MoveLimits {
  /** The most contracts a Club may hold, a loan not counted. */
  contractsMax: number
  /** Younger than this, a signed prospect off the active Roster plays on loan. */
  loanedUntil: number
}

/**
 * Whether a prospect too young for the farm is ready for the active Roster:
 * the level expected of him next Season reaches the weakest at his natural
 * position among the best of the Club's group, as many as the active Roster
 * keeps (ADR-036). Anywhere else he would play on loan.
 */
function readyForRoster(roster: readonly Player[], prospect: Player): boolean {
  const group = positionGroup(prospect)
  const best = roster
    .filter((p) => positionGroup(p) === group)
    .sort(byOutlook)
    .reverse()
    .slice(0, ACTIVE_GROUP[group])
  const weakest = atNatural(best, naturalOf(prospect))[0] ?? best.at(-1)
  return !weakest || outlook(prospect) >= outlook(weakest)
}

const ACTIVE_GROUP: Readonly<Record<PositionGroup, number>> = {
  forward: ACTIVE_SHAPE.forwards,
  defence: ACTIVE_SHAPE.defence,
  goalie: ACTIVE_SHAPE.goalies,
}

const byOutlook = (a: Player, b: Player) =>
  outlook(a) - outlook(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** A Club's Roster at a position group, weakest next Season first. */
function groupOf(club: Club, group: PositionGroup): Player[] {
  return [...club.skaters, ...club.goalies]
    .filter((p) => positionGroup(p) === group)
    .sort(byOutlook)
}

/** A Player's natural position, a Goalie's being his own. A Roster keeps its balance of them. */
export type Natural = NaturalPosition
export const naturalOf = naturalPosition

/** A Club's Roster at a natural position, weakest next Season first. */
function atNatural(players: readonly Player[], natural: Natural): Player[] {
  return players.filter((p) => naturalOf(p) === natural).sort(byOutlook)
}

/**
 * Whether a prospect is ready (ADR-024, ADR-028): the level expected of him next
 * Season reaches that of the weakest at his natural position on his Club's
 * Roster, or of his position group when nobody plays it. A group with nobody in
 * it takes anyone.
 */
export function isReady(club: Club, prospect: Player, tolerance = 0): boolean {
  const roster = [...club.skaters, ...club.goalies]
  const weakest =
    atNatural(roster, naturalOf(prospect))[0] ?? groupOf(club, positionGroup(prospect))[0]
  return !weakest || outlook(prospect) >= outlook(weakest) - tolerance
}

/**
 * The assistant's call-ups, releases and signings for a Club (ADR-028,
 * ADR-036). A gap, at the natural position of whoever left it, goes to the best
 * ready prospect at that position. Then, position by position, while the best
 * prospect left is ready, he is called up and the weakest at his position
 * released, each judged by the level expected of him next Season. A prospect
 * too young for the farm is called up only when he is ready for the active
 * Roster. Last, every prospect left who has reached the signing bar signs, while
 * the Club holds contracts to spare: one too young for the farm stays on loan,
 * an older one joins the Club. A Club keeps its balance of centres, wings and
 * sides.
 */
export function assistantMoves(
  club: Club,
  prospects: readonly Prospect[],
  gaps: readonly Natural[],
  limits: MoveLimits,
): RosterMoves {
  const callUps: PlayerId[] = []
  const releases: PlayerId[] = []
  const signings: PlayerId[] = []
  let roster: Player[] = [...club.skaters, ...club.goalies]
  const waiting = prospects
    .map((prospect) => prospect.player)
    .filter((player) => player.clubId === club.id)
    .sort(byOutlook)
    .reverse()
  const young = (p: Player) => p.age < limits.loanedUntil
  const callable = (p: Player) => !young(p) || readyForRoster(roster, p)
  const call = (prospect: Player) => {
    callUps.push(prospect.id)
    roster = [...roster, prospect]
    waiting.splice(waiting.indexOf(prospect), 1)
  }

  for (const natural of gaps) {
    const best = waiting.find((p) => naturalOf(p) === natural && callable(p))
    // Only into room: a Club that claimed a Player off waivers may be full (ADR-036).
    const group = best ? positionGroup(best) : null
    const room =
      group !== null && roster.filter((p) => positionGroup(p) === group).length < SHAPE[group]
    if (best && room && isReady(withRoster(club, roster), best, SWAP.gap)) call(best)
  }
  for (const natural of ['C', 'LW', 'RW', 'LD', 'RD', 'G'] as const) {
    for (;;) {
      const best = waiting.find((p) => naturalOf(p) === natural && callable(p))
      // Never one just called up: a release names a Player on the Roster.
      const weakest = atNatural(
        roster.filter((p) => !callUps.includes(p.id)),
        natural,
      )[0]
      if (!best || !weakest || outlook(best) < outlook(weakest) + SWAP.margin) break
      releases.push(weakest.id)
      roster = roster.filter((p) => p.id !== weakest.id)
      call(best)
    }
  }
  for (const prospect of [...waiting]) {
    if (prospect.contract) continue
    if (aboveFill(outlook(prospect), positionGroup(prospect)) < SIGNING.above) continue
    if (young(prospect)) signings.push(prospect.id)
    else if (roster.length < Math.min(SIGNING.upTo, limits.contractsMax)) call(prospect)
  }
  return { callUps, releases, signings }
}

function withRoster(club: Club, roster: readonly Player[]): Club {
  return {
    ...club,
    skaters: roster.filter((p): p is Skater => !isGoalie(p)),
    goalies: roster.filter(isGoalie),
  }
}

/** Why a Club's moves cannot stand, or nothing when they can (ADR-028, ADR-036). */
export function movesViolations(
  club: Club,
  prospects: readonly Prospect[],
  moves: RosterMoves,
  limits: MoveLimits,
): MovesViolation[] {
  const out: MovesViolation[] = []
  const held = new Map(
    prospects.filter((p) => p.player.clubId === club.id).map((p) => [p.player.id, p.player]),
  )
  const onRoster = new Map([...club.skaters, ...club.goalies].map((p) => [p.id, p]))
  const twice = (ids: readonly PlayerId[]) => ids.find((id, i) => ids.indexOf(id) !== i)
  const calledTwice = twice(moves.callUps)
  if (calledTwice) out.push({ kind: 'calledUpTwice', playerId: calledTwice })
  const releasedTwice = twice(moves.releases)
  if (releasedTwice) out.push({ kind: 'releasedTwice', playerId: releasedTwice })
  for (const id of moves.callUps) {
    if (!held.has(id)) out.push({ kind: 'notProspect', playerId: id })
  }
  const signings = moves.signings ?? []
  const signedTwice = twice([...signings, ...moves.callUps.filter((id) => signings.includes(id))])
  if (signedTwice) out.push({ kind: 'signedTwice', playerId: signedTwice })
  for (const id of signings) {
    const prospect = held.get(id)
    if (!prospect) out.push({ kind: 'notProspect', playerId: id })
    else if (prospect.contract) out.push({ kind: 'alreadySigned', playerId: id })
  }
  for (const id of moves.releases) {
    if (!onRoster.has(id)) out.push({ kind: 'notOnRoster', playerId: id })
  }
  if (out.length > 0) return out
  // The contracts a Club holds, a loan not counted, within the rules' limit;
  // one already above it may stay where it is (ADR-036).
  const before = onRoster.size
  const joining = signings.filter((id) => held.get(id)!.age >= limits.loanedUntil).length
  const count = before - moves.releases.length + moves.callUps.length + joining
  if (count > Math.max(limits.contractsMax, before)) {
    out.push({ kind: 'tooManyContracts', count, max: limits.contractsMax })
  }
  return out
}

/** A violation in words, for logs and errors; the application words its own (#92). */
export function describeMovesViolation(violation: MovesViolation): string {
  switch (violation.kind) {
    case 'calledUpTwice':
      return `${violation.playerId} is called up twice`
    case 'releasedTwice':
      return `${violation.playerId} is released twice`
    case 'notProspect':
      return `${violation.playerId} is not a prospect of the Club`
    case 'notOnRoster':
      return `${violation.playerId} is not on the Club's Roster`
    case 'signedTwice':
      return `${violation.playerId} is signed twice`
    case 'alreadySigned':
      return `${violation.playerId} is signed already`
    case 'tooManyContracts':
      return `${violation.count} contracts, above the ${violation.max} allowed`
    case 'cannotDress':
      return 'the Club could not dress a Lineup'
    case 'overCap':
      return `the Club would pay ${(violation.payroll * 100).toFixed(1)}% of the cap`
    case 'overBudget':
      return `the Club would pay ${(violation.payroll * 100).toFixed(1)}% of the cap, above its budget of ${(violation.budget * 100).toFixed(1)}%`
  }
}

/**
 * A Club after its moves, with who joined, who was released, and who signed to
 * stay on loan. A prospect who signs at the farm's age or older joins. The moves
 * are valid.
 */
export function applyMoves(
  club: Club,
  prospects: readonly Prospect[],
  moves: RosterMoves,
  loanedUntil: number,
): { club: Club; joined: Player[]; released: Player[]; loaned: Player[] } {
  const releasing = new Set(moves.releases)
  const signing = new Set(moves.signings ?? [])
  const players = prospects.map((p) => p.player)
  const calling = new Set([
    ...moves.callUps,
    ...players.filter((p) => signing.has(p.id) && p.age >= loanedUntil).map((p) => p.id),
  ])
  const joined = players.filter((p) => calling.has(p.id))
  const loaned = players.filter((p) => signing.has(p.id) && !calling.has(p.id))
  const released = [...club.skaters, ...club.goalies].filter((p) => releasing.has(p.id))
  const stays = (player: Player) => !releasing.has(player.id)
  return {
    club: {
      ...club,
      skaters: [...club.skaters.filter(stays), ...joined.filter((p): p is Skater => !isGoalie(p))],
      goalies: [...club.goalies.filter(stays), ...joined.filter(isGoalie)],
    },
    joined,
    released,
    loaned,
  }
}
