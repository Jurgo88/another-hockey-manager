import {
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  GOALIE_ATTRIBUTE_KEYS,
  SKATER_ATTRIBUTE_KEYS,
  type GoalieAttributes,
  type SkaterAttributes,
} from '../domain/attributes.js'
import type { Club } from '../domain/club.js'
import type { CompetitionId, CompetitionStructure } from '../domain/competition.js'
import type { Contract } from '../domain/contract.js'
import type { ClubId, Goalie, Handedness, PlayerId, Skater, SkaterPosition } from '../domain/player.js'
import {
  DEFAULT_CONFIDENCE,
  type AttributeProvenance,
  type AttributeSource,
} from '../domain/provenance.js'
import {
  NHL_ROSTER_SHAPE,
  ROSTER_SHAPE,
  type CompetitionRosters,
  type RosterProvider,
} from '../domain/roster.js'

/**
 * The roster file (ADR-020, `06-roster-file.md`): the Rosters of one Competition
 * as JSON, so a Manager can import real names and anyone can rate a Roster
 * outside the application (ADR-003).
 *
 * An attribute keeps the provenance the file gives it, and one with none arrives
 * as `rated`. Export writes every provenance, so a file exported and imported
 * again is unchanged.
 *
 * Version 2 adds contracts (ADR-030, #125): a Player may carry one, in whole
 * currency against the `capUpperLimit` the file names, so a file of one season
 * keeps its shares of the cap in a league with another. A Player without one gets
 * the contract a league opens with. Version 1 is still read.
 *
 * Version 3 adds the farm (ADR-036, #133): a Club may list Players on its farm
 * apart from its active Roster, and a Player his service for waivers. A Club then holds the shape of every contracted
 * Player, active Roster and farm together; a Club without a farm may still hold
 * the NHL Roster alone, 16-10-3, which a Season completes with a farm.
 *
 * Version 4 adds budgets (ADR-034, #145): a Club may name the most it pays in
 * wages, in whole currency against `capUpperLimit`. A Club without one draws
 * its budget as a generated league does.
 */

export const ROSTER_FILE_FORMAT = 'ahm-roster'
export const ROSTER_FILE_VERSION = 4
const VERSIONS_READ = [1, 2, 3, 4] as const


export interface RosterFile {
  format: typeof ROSTER_FILE_FORMAT
  formatVersion: (typeof VERSIONS_READ)[number]
  competitionId: CompetitionId
  /** The cap the contracts' cap hits are in, in currency; required when any Player has one. */
  capUpperLimit?: number
  clubs: readonly RosterFileClub[]
}

/** A contract as the file holds it: the cap hit in whole currency. */
export interface RosterFileContract {
  capHit: number
  years: number
  kind: Contract['kind']
  onExpiry: Contract['onExpiry']
}

export interface RosterFileClub {
  id: ClubId
  code: string
  name: string
  skaters: readonly RosterFileSkater[]
  goalies: readonly RosterFileGoalie[]
  /** On the farm, off the active Roster (version 3). */
  farmSkaters?: readonly RosterFileSkater[]
  farmGoalies?: readonly RosterFileGoalie[]
  /** The most the Club pays in wages, in whole currency (version 4, ADR-034). */
  budget?: number
}

interface RosterFilePlayer {
  id: PlayerId
  firstName: string
  lastName: string
  age: number
  potential: number
  handedness: Handedness
  contract?: RosterFileContract
  /** His service for waivers (version 3): a Player under contract without one has it estimated. */
  service?: RosterFileService
}

/** A Player's service as the file holds it (ADR-036). */
export interface RosterFileService {
  signedAt: number
  seasons: number
  games: number
  shortenedIn?: number
}

export interface RosterFileSkater extends RosterFilePlayer {
  /** The natural position first. */
  positions: readonly SkaterPosition[]
  attributes: SkaterAttributes
  provenance?: Partial<Record<keyof SkaterAttributes, AttributeProvenance>>
}

export interface RosterFileGoalie extends RosterFilePlayer {
  attributes: GoalieAttributes
  provenance?: Partial<Record<keyof GoalieAttributes, AttributeProvenance>>
}

/** A file that cannot be imported, with every problem found and where. */
export class RosterFileError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Roster file has ${problems.length} problem(s):\n${problems.join('\n')}`)
    this.name = 'RosterFileError'
  }
}

const AGE_MIN = 16
const AGE_MAX = 45
const POSITIONS: readonly SkaterPosition[] = ['LW', 'C', 'RW', 'LD', 'RD']
const FORWARD_POSITIONS: readonly SkaterPosition[] = ['LW', 'C', 'RW']
const HANDEDNESS: readonly Handedness[] = ['left', 'right']
const SOURCES: readonly AttributeSource[] = ['measured', 'derived', 'rated', 'generated']

const FILE_FIELDS = ['format', 'formatVersion', 'competitionId', 'capUpperLimit', 'clubs'] as const
const CLUB_FIELDS = [
  'id',
  'code',
  'name',
  'skaters',
  'goalies',
  'farmSkaters',
  'farmGoalies',
  'budget',
] as const
const PLAYER_FIELDS = [
  'id',
  'firstName',
  'lastName',
  'age',
  'potential',
  'handedness',
  'attributes',
  'provenance',
  'contract',
  'service',
] as const
const SKATER_FIELDS = [...PLAYER_FIELDS, 'positions'] as const
const PROVENANCE_FIELDS = ['source', 'confidence', 'note', 'seasonsAged'] as const
const CONTRACT_FIELDS = ['capHit', 'years', 'kind', 'onExpiry'] as const
const SERVICE_FIELDS = ['signedAt', 'seasons', 'games', 'shortenedIn'] as const
/** No Player plays more: a check on a typing slip, not a rule of any league. */
const GAMES_MAX = 3000
const CONTRACT_KINDS: readonly Contract['kind'][] = ['entry-level', 'standard']
const EXPIRY_STATUSES: readonly Contract['onExpiry'][] = ['restricted', 'unrestricted']
/** No contract runs longer: a check on a typing slip, not a rule of any league. */
const CONTRACT_YEARS_MAX = 10

// --- Export ---

function provenanceEntry(entry: AttributeProvenance): AttributeProvenance {
  return {
    source: entry.source,
    confidence: entry.confidence,
    ...(entry.note !== undefined ? { note: entry.note } : {}),
    ...(entry.seasonsAged !== undefined ? { seasonsAged: entry.seasonsAged } : {}),
  }
}

/** Every attribute's provenance. A Player with none is uniformly generated (ADR-008). */
function fullProvenance<K extends string>(
  keys: readonly K[],
  provenance: Readonly<Record<K, AttributeProvenance>> | undefined,
): Record<K, AttributeProvenance> {
  const generated = { source: 'generated', confidence: DEFAULT_CONFIDENCE.generated } as const
  return Object.fromEntries(
    keys.map((key) => [key, provenanceEntry(provenance?.[key] ?? generated)]),
  ) as Record<K, AttributeProvenance>
}

function filePlayer(player: Skater | Goalie, capUpperLimit: number | undefined): RosterFilePlayer {
  const { contract } = player
  return {
    id: player.id,
    firstName: player.firstName,
    lastName: player.lastName,
    age: player.age,
    potential: player.potential,
    handedness: player.handedness,
    ...(player.service ? { service: { ...player.service } } : {}),
    ...(contract && capUpperLimit !== undefined
      ? {
          contract: {
            capHit: Math.round(contract.capHit * capUpperLimit),
            years: contract.years,
            kind: contract.kind,
            onExpiry: contract.onExpiry,
          },
        }
      : {}),
  }
}

/**
 * The file for a Competition's Rosters. Contracts are written in whole currency
 * against `capUpperLimit`, which Rosters with any contract need.
 */
export function rosterFileOf(rosters: CompetitionRosters, capUpperLimit?: number): RosterFile {
  const contracted = rosters.clubs.some(
    (club) =>
      club.budget !== undefined ||
      [...club.skaters, ...club.goalies, ...(club.farm ?? [])].some((player) => player.contract),
  )
  if (contracted && capUpperLimit === undefined) {
    throw new Error('Rosters with contracts or budgets need the cap their shares are of')
  }
  const fileSkater = (skater: Skater): RosterFileSkater => ({
    ...filePlayer(skater, capUpperLimit),
    positions: [...skater.preferredPositions],
    attributes: { ...skater.attributes },
    provenance: fullProvenance(SKATER_ATTRIBUTE_KEYS, skater.provenance),
  })
  const fileGoalie = (goalie: Goalie): RosterFileGoalie => ({
    ...filePlayer(goalie, capUpperLimit),
    attributes: { ...goalie.attributes },
    provenance: fullProvenance(GOALIE_ATTRIBUTE_KEYS, goalie.provenance),
  })
  return {
    format: ROSTER_FILE_FORMAT,
    formatVersion: ROSTER_FILE_VERSION,
    competitionId: rosters.structure.id,
    ...(contracted && capUpperLimit !== undefined ? { capUpperLimit } : {}),
    clubs: rosters.clubs.map((club) => {
      const farm = club.farm ?? []
      return {
        id: club.id,
        code: club.code,
        name: club.name,
        skaters: club.skaters.map(fileSkater),
        goalies: club.goalies.map(fileGoalie),
        ...(farm.length > 0
          ? {
              farmSkaters: farm.filter((p): p is Skater => p.kind === 'skater').map(fileSkater),
              farmGoalies: farm.filter((p): p is Goalie => p.kind === 'goalie').map(fileGoalie),
            }
          : {}),
        ...(club.budget !== undefined && capUpperLimit !== undefined
          ? { budget: Math.round(club.budget * capUpperLimit) }
          : {}),
      }
    }),
  }
}

export function writeRosterFile(rosters: CompetitionRosters, capUpperLimit?: number): string {
  return `${JSON.stringify(rosterFileOf(rosters, capUpperLimit), null, 2)}\n`
}

// --- Validation ---

type Fields = Record<string, unknown>

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Collects every problem with its path, so one import reports them all. */
class Checker {
  readonly problems: string[] = []

  add(path: string, message: string): void {
    this.problems.push(`${path}: ${message}`)
  }

  /** An object with only the fields allowed, or undefined. */
  object(value: unknown, path: string, allowed: readonly string[]): Fields | undefined {
    if (!isFields(value)) {
      this.add(path, 'must be an object')
      return undefined
    }
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) this.add(`${path}.${key}`, 'is not a field of the format')
    }
    return value
  }

  array(fields: Fields, key: string, path: string): readonly unknown[] | undefined {
    const value = fields[key]
    if (Array.isArray(value)) return value as readonly unknown[]
    this.add(`${path}.${key}`, value === undefined ? 'is missing' : 'must be an array')
    return undefined
  }

  text(fields: Fields, key: string, path: string): void {
    const value = fields[key]
    if (typeof value === 'string' && value.trim() !== '') return
    this.add(`${path}.${key}`, value === undefined ? 'is missing' : 'must be non-empty text')
  }

  wholeNumber(fields: Fields, key: string, path: string, min: number, max: number): void {
    const value = fields[key]
    if (value === undefined) {
      this.add(`${path}.${key}`, 'is missing')
    } else if (typeof value !== 'number' || !Number.isInteger(value)) {
      this.add(`${path}.${key}`, `must be a whole number, got ${JSON.stringify(value)}`)
    } else if (value < min || value > max) {
      this.add(`${path}.${key}`, `${value} is outside ${min}-${max}`)
    }
  }

  oneOf(fields: Fields, key: string, path: string, values: readonly string[]): void {
    const value = fields[key]
    if (typeof value === 'string' && values.includes(value)) return
    this.add(
      `${path}.${key}`,
      value === undefined ? 'is missing' : `must be one of ${values.join(', ')}`,
    )
  }
}

function checkAttributes(
  check: Checker,
  fields: Fields,
  path: string,
  keys: readonly string[],
): void {
  const attributes = check.object(fields.attributes, `${path}.attributes`, keys)
  if (!attributes) return
  for (const key of keys) {
    check.wholeNumber(attributes, key, `${path}.attributes`, ATTRIBUTE_MIN, ATTRIBUTE_MAX)
  }
}

function checkProvenance(
  check: Checker,
  fields: Fields,
  path: string,
  keys: readonly string[],
): void {
  if (fields.provenance === undefined) return
  const provenance = check.object(fields.provenance, `${path}.provenance`, keys)
  if (!provenance) return
  for (const [key, value] of Object.entries(provenance)) {
    const at = `${path}.provenance.${key}`
    const entry = check.object(value, at, PROVENANCE_FIELDS)
    if (!entry) continue
    check.oneOf(entry, 'source', at, SOURCES)
    const { confidence, note } = entry
    if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1)) {
      check.add(`${at}.confidence`, confidence === undefined ? 'is missing' : 'must be from 0 to 1')
    }
    if (note !== undefined && typeof note !== 'string') check.add(`${at}.note`, 'must be text')
    const { seasonsAged } = entry
    if (seasonsAged !== undefined && !(Number.isInteger(seasonsAged) && (seasonsAged as number) >= 0)) {
      check.add(`${at}.seasonsAged`, 'must be a whole number from 0')
    }
  }
}

/** What the whole file decides for each Player in it. */
interface FileContext {
  version: number
  ids: Set<string>
  /** Whether the file names the cap its contracts are in. */
  capUpperLimit: boolean
}

function checkService(check: Checker, fields: Fields, path: string, file: FileContext): void {
  if (fields.service === undefined) return
  const at = `${path}.service`
  if (file.version < 3) {
    check.add(at, `is not a field of format version ${file.version}`)
    return
  }
  const service = check.object(fields.service, at, SERVICE_FIELDS)
  if (!service) return
  check.wholeNumber(service, 'signedAt', at, AGE_MIN, AGE_MAX)
  check.wholeNumber(service, 'seasons', at, 0, AGE_MAX)
  check.wholeNumber(service, 'games', at, 0, GAMES_MAX)
  if (service.shortenedIn !== undefined) check.wholeNumber(service, 'shortenedIn', at, 1, AGE_MAX)
}

function checkContract(check: Checker, fields: Fields, path: string, file: FileContext): void {
  if (fields.contract === undefined) return
  const at = `${path}.contract`
  if (file.version < 2) {
    check.add(at, `is not a field of format version ${file.version}`)
    return
  }
  if (!file.capUpperLimit) check.add(at, 'needs the file to name its capUpperLimit')
  const contract = check.object(fields.contract, at, CONTRACT_FIELDS)
  if (!contract) return
  check.wholeNumber(contract, 'capHit', at, 0, Number.MAX_SAFE_INTEGER)
  check.wholeNumber(contract, 'years', at, 1, CONTRACT_YEARS_MAX)
  check.oneOf(contract, 'kind', at, CONTRACT_KINDS)
  check.oneOf(contract, 'onExpiry', at, EXPIRY_STATUSES)
}

function checkPlayer(check: Checker, fields: Fields, path: string, file: FileContext): void {
  const { ids } = file
  check.text(fields, 'id', path)
  check.text(fields, 'firstName', path)
  check.text(fields, 'lastName', path)
  check.wholeNumber(fields, 'age', path, AGE_MIN, AGE_MAX)
  check.wholeNumber(fields, 'potential', path, ATTRIBUTE_MIN, ATTRIBUTE_MAX)
  check.oneOf(fields, 'handedness', path, HANDEDNESS)

  const { id } = fields
  if (typeof id !== 'string') return
  if (ids.has(id)) check.add(`${path}.id`, `"${id}" is used by another Player`)
  ids.add(id)
}

/** The natural position, when the positions are valid. */
function checkPositions(check: Checker, fields: Fields, path: string): SkaterPosition | undefined {
  const positions = check.array(fields, 'positions', path)
  if (!positions) return undefined
  const at = `${path}.positions`
  if (positions.length === 0) check.add(at, 'must name at least the natural position')
  if (positions.some((position) => !POSITIONS.includes(position as SkaterPosition))) {
    check.add(at, `may hold only ${POSITIONS.join(', ')}`)
    return undefined
  }
  if (new Set(positions).size !== positions.length) check.add(at, 'must not repeat a position')
  return positions[0] as SkaterPosition | undefined
}

function checkClub(check: Checker, value: unknown, path: string, file: FileContext): void {
  const club = check.object(value, path, CLUB_FIELDS)
  if (!club) return
  check.text(club, 'id', path)
  check.text(club, 'code', path)
  check.text(club, 'name', path)

  let forwards = 0
  let defence = 0
  const checkSkaters = (key: 'skaters' | 'farmSkaters') => {
    const skaters = key === 'skaters' ? (check.array(club, key, path) ?? []) : optional(key)
    skaters.forEach((entry, i) => {
      const at = `${path}.${key}[${i}]`
      const skater = check.object(entry, at, SKATER_FIELDS)
      if (!skater) return
      checkPlayer(check, skater, at, file)
      checkContract(check, skater, at, file)
      checkService(check, skater, at, file)
      const natural = checkPositions(check, skater, at)
      if (natural) {
        if (FORWARD_POSITIONS.includes(natural)) forwards++
        else defence++
      }
      checkAttributes(check, skater, at, SKATER_ATTRIBUTE_KEYS)
      checkProvenance(check, skater, at, SKATER_ATTRIBUTE_KEYS)
    })
  }
  const checkGoalies = (key: 'goalies' | 'farmGoalies') => {
    const goalies = key === 'goalies' ? (check.array(club, key, path) ?? []) : optional(key)
    goalies.forEach((entry, i) => {
      const at = `${path}.${key}[${i}]`
      const goalie = check.object(entry, at, PLAYER_FIELDS)
      if (!goalie) return
      checkPlayer(check, goalie, at, file)
      checkContract(check, goalie, at, file)
      checkService(check, goalie, at, file)
      checkAttributes(check, goalie, at, GOALIE_ATTRIBUTE_KEYS)
      checkProvenance(check, goalie, at, GOALIE_ATTRIBUTE_KEYS)
    })
    return goalies.length
  }
  // The farm is a field of version 3 (ADR-036).
  const optional = (key: 'farmSkaters' | 'farmGoalies'): readonly unknown[] => {
    if (club[key] === undefined) return []
    if (file.version < 3) {
      check.add(`${path}.${key}`, `is not a field of format version ${file.version}`)
      return []
    }
    return check.array(club, key, path) ?? []
  }

  if (club.budget !== undefined) {
    if (file.version < 4) check.add(`${path}.budget`, `is not a field of format version ${file.version}`)
    else {
      if (!file.capUpperLimit) check.add(`${path}.budget`, 'needs the file to name its capUpperLimit')
      // Kept between the floor and the cap when a league opens (ADR-034).
      check.wholeNumber(club, 'budget', path, 1, Number.MAX_SAFE_INTEGER)
    }
  }

  checkSkaters('skaters')
  checkSkaters('farmSkaters')
  const goalies = checkGoalies('goalies') + checkGoalies('farmGoalies')
  const hasFarm = club.farmSkaters !== undefined || club.farmGoalies !== undefined

  // The NHL Roster alone, which a Season completes with a farm, or every
  // contracted Player, active Roster and farm together (ADR-020, ADR-036).
  const shapes = hasFarm || file.version < 3 ? [hasFarm ? ROSTER_SHAPE : NHL_ROSTER_SHAPE] : [NHL_ROSTER_SHAPE, ROSTER_SHAPE]
  const fits = shapes.some(
    (shape) => forwards === shape.forwards && defence === shape.defence && goalies === shape.goalies,
  )
  if (!fits) {
    const named = shapes
      .map((s) => `${s.forwards} forwards, ${s.defence} defencemen and ${s.goalies} Goalies`)
      .join(', or ')
    check.add(
      path,
      `must hold ${named} by natural position${hasFarm ? ', active Roster and farm together' : ''}, has ${forwards}, ${defence} and ${goalies}`,
    )
  }
}

/** Every problem with a would-be roster file for this structure. Empty when it can be imported. */
export function rosterFileProblems(value: unknown, structure: CompetitionStructure): string[] {
  const check = new Checker()
  const file = check.object(value, 'file', FILE_FIELDS)
  if (!file) return check.problems

  if (file.format !== ROSTER_FILE_FORMAT) {
    check.add('format', `must be "${ROSTER_FILE_FORMAT}"`)
    return check.problems
  }
  const version = file.formatVersion
  if (!VERSIONS_READ.includes(version as (typeof VERSIONS_READ)[number])) {
    check.add(
      'formatVersion',
      typeof version === 'number' && version > ROSTER_FILE_VERSION
        ? `${version} is newer than this version of the game reads (${ROSTER_FILE_VERSION})`
        : `must be one of ${VERSIONS_READ.join(', ')}`,
    )
    return check.problems
  }
  if (file.capUpperLimit !== undefined) {
    if (version === 1) check.add('capUpperLimit', 'is not a field of format version 1')
    else check.wholeNumber(file, 'capUpperLimit', 'file', 1, Number.MAX_SAFE_INTEGER)
  }
  if (file.competitionId !== structure.id) {
    check.add('competitionId', `must be "${structure.id}", got ${JSON.stringify(file.competitionId)}`)
  }

  const clubs = check.array(file, 'clubs', 'file') ?? []
  const context: FileContext = {
    version: version as number,
    ids: new Set<string>(),
    capUpperLimit: version !== 1 && file.capUpperLimit !== undefined,
  }
  clubs.forEach((club, i) => checkClub(check, club, `clubs[${i}]`, context))

  const expected = structure.divisions.flatMap((division) => division.clubIds)
  const given = clubs.map((club) => (isFields(club) ? club.id : undefined))
  for (const clubId of expected) {
    const count = given.filter((id) => id === clubId).length
    if (count === 0) check.add('clubs', `has no Club "${clubId}"`)
    if (count > 1) check.add('clubs', `has Club "${clubId}" ${count} times`)
  }
  for (const id of given) {
    if (typeof id === 'string' && !expected.includes(id)) {
      check.add('clubs', `Club "${id}" is not in Competition "${structure.id}"`)
    }
  }
  return check.problems
}

// --- Import ---

/** What the file gives, and `rated` for every attribute it leaves out (ADR-020). */
function importedProvenance<K extends string>(
  keys: readonly K[],
  given: Partial<Record<K, AttributeProvenance>> | undefined,
): Record<K, AttributeProvenance> {
  const rated = { source: 'rated', confidence: DEFAULT_CONFIDENCE.rated } as const
  return Object.fromEntries(
    keys.map((key) => {
      const entry = given?.[key]
      return [key, entry ? provenanceEntry(entry) : { ...rated }]
    }),
  ) as Record<K, AttributeProvenance>
}

function importedClub(club: RosterFileClub, capUpperLimit: number | undefined): Club {
  const contractOf = ({ contract }: RosterFilePlayer) =>
    contract && capUpperLimit
      ? {
          contract: {
            capHit: contract.capHit / capUpperLimit,
            years: contract.years,
            kind: contract.kind,
            onExpiry: contract.onExpiry,
          },
        }
      : {}
  const player = (entry: RosterFilePlayer) => ({
    id: entry.id,
    clubId: club.id,
    firstName: entry.firstName,
    lastName: entry.lastName,
    age: entry.age,
    potential: entry.potential,
    handedness: entry.handedness,
    fatigue: 0,
    ...contractOf(entry),
    ...(entry.service ? { service: { ...entry.service } } : {}),
  })

  const skater = (entry: RosterFileSkater): Skater => ({
    kind: 'skater',
    ...player(entry),
    preferredPositions: [...entry.positions],
    attributes: { ...entry.attributes },
    provenance: importedProvenance(SKATER_ATTRIBUTE_KEYS, entry.provenance),
  })
  const goalie = (entry: RosterFileGoalie): Goalie => ({
    kind: 'goalie',
    ...player(entry),
    attributes: { ...entry.attributes },
    provenance: importedProvenance(GOALIE_ATTRIBUTE_KEYS, entry.provenance),
  })
  const farm = [...(club.farmSkaters ?? []).map(skater), ...(club.farmGoalies ?? []).map(goalie)]

  return {
    id: club.id,
    code: club.code,
    name: club.name,
    skaters: club.skaters.map(skater),
    goalies: club.goalies.map(goalie),
    ...(club.farmSkaters !== undefined || club.farmGoalies !== undefined ? { farm } : {}),
    ...(club.budget !== undefined && capUpperLimit ? { budget: club.budget / capUpperLimit } : {}),
  }
}

/**
 * The Rosters in a parsed file, Clubs in the order of the structure. Throws
 * `RosterFileError` naming every problem.
 */
export function rostersFromFile(value: unknown, structure: CompetitionStructure): CompetitionRosters {
  const problems = rosterFileProblems(value, structure)
  if (problems.length > 0) throw new RosterFileError(problems)

  const file = value as RosterFile
  const byId = new Map(file.clubs.map((club) => [club.id, club]))
  const clubs = structure.divisions
    .flatMap((division) => division.clubIds)
    .map((clubId) => importedClub(byId.get(clubId)!, file.capUpperLimit))
  return { structure, clubs }
}

/** The Rosters in a roster file's text. */
export function readRosterFile(text: string, structure: CompetitionStructure): CompetitionRosters {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new RosterFileError([`file: is not JSON (${error instanceof Error ? error.message : 'unreadable'})`])
  }
  return rostersFromFile(value, structure)
}

/** Rosters from a file, behind the interface every Roster source shares (D-05). */
export function createFileRosterProvider(
  text: string,
  structure: CompetitionStructure,
): RosterProvider {
  // Read now, so a bad file fails where it is given rather than when a Season starts.
  const rosters = readRosterFile(text, structure)
  return {
    id: 'file',
    loadCompetition(competitionId: CompetitionId): Promise<CompetitionRosters> {
      if (competitionId !== structure.id) {
        return Promise.reject(
          new Error(`Roster file holds "${structure.id}", asked for "${competitionId}"`),
        )
      }
      return Promise.resolve(rosters)
    },
  }
}
