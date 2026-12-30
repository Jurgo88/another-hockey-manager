<script setup lang="ts">
/**
 * Trades (ADR-033, FR-41, #167): choose a Club, tick what each side gives,
 * see the payroll it leaves and the rules it breaks, and propose. The other
 * Club's assistant answers at once, by the rules of its own trades: each Club
 * shows whether it sells or buys, and which of its Players it offers. Another
 * Club's Players show public facts only.
 */
const { t } = useI18n()
const { money, percent } = useMoney()
const headers = useRequestHeaders(['cookie'])

const { data: page, refresh } = await useFetch('/api/trades', { headers })
if (!page.value) await navigateTo('/')

interface Pick {
  year: number
  round: number
  clubId: string
  clubName: string
}
interface StatLine {
  gamesPlayed: number
  points: number | null
  iceSeconds: number | null
  savePercentage: number | null
}
interface TradePlayer {
  id: string
  name: string
  age: number
  position: string
  goalie: boolean
  where: 'active' | 'farm'
  role: string | null
  now: StatLine | null
  before: StatLine | null
  contract: {
    capHit: number
    years: number
    kind: string
    onExpiry: string
    retained: boolean
  } | null
  retainable: number
  offered: boolean
}
interface TradeProspect {
  id: string
  name: string
  age: number
  position: string
  drafted: { year: number; round: number; pick: number }
}
interface Assets {
  stance: 'sells' | 'buys' | 'waits' | 'any'
  players: TradePlayer[]
  prospects: TradeProspect[]
  picks: Pick[]
}
interface Violation {
  kind: string
  clubId?: string
  id?: string
  playerId?: string
  pick?: { year: number; round: number; clubId: string }
  share?: number
  max?: number
  budget?: number
  contracts?: number
}

const partner = ref<string>('')
const theirs = ref<(Assets & { id: string; name: string }) | null>(null)

/** What each side gives, and the share kept of each Player's cap hit by the Club giving him. */
const give = ref(new Set<string>())
const take = ref(new Set<string>())
const retained = ref(new Map<string, number>())
const checked = ref<{
  violations: Violation[]
  payroll: { before: number; after: number } | null
} | null>(null)
const result = ref<'made' | 'declined' | 'dropped' | null>(null)
const failure = ref<string | null>(null)
const busy = ref(false)

const pickKey = (p: { year: number; round: number; clubId: string }) =>
  `${p.year}:${p.round}:${p.clubId}`

async function choose(id: string) {
  partner.value = id
  take.value = new Set()
  for (const key of [...retained.value.keys()]) if (!give.value.has(key)) retained.value.delete(key)
  theirs.value = id
    ? await $fetch<Assets & { id: string; name: string }>(`/api/trades/clubs/${id}`)
    : null
  void check()
}

function sideBody(assets: Assets | null | undefined, chosen: ReadonlySet<string>) {
  if (!assets) return { players: [], prospects: [], picks: [], retained: {} }
  const players = assets.players.filter((p) => chosen.has(p.id)).map((p) => p.id)
  return {
    players,
    prospects: assets.prospects.filter((p) => chosen.has(p.id)).map((p) => p.id),
    picks: assets.picks
      .filter((p) => chosen.has(pickKey(p)))
      .map(({ year, round, clubId }) => ({ year, round, clubId })),
    retained: Object.fromEntries(
      players
        .filter((id) => (retained.value.get(id) ?? 0) > 0)
        .map((id) => [id, retained.value.get(id)!]),
    ),
  }
}
const body = () => ({
  partner: partner.value,
  give: sideBody(page.value?.mine as Assets | undefined, give.value),
  take: sideBody(theirs.value, take.value),
})
const empty = computed(() => give.value.size + take.value.size === 0)

// A plain string: the typed route of Nuxt's $fetch is too deep for the checker here.
const CHECK: string = '/api/trades/check'

async function check() {
  if (!partner.value || empty.value) {
    checked.value = null
    return
  }
  try {
    checked.value = await $fetch<typeof checked.value>(CHECK, { method: 'POST', body: body() })
  } catch {
    checked.value = null
  }
}

function toggle(set: Set<string>, id: string) {
  if (set.has(id)) {
    set.delete(id)
    retained.value.delete(id)
  } else set.add(id)
  result.value = null
  void check()
}
function keep(id: string, value: string) {
  retained.value.set(id, Number(value))
  void check()
}
/** Shares a Club may keep, in steps of 5 points, up to what the rules allow. */
const shares = (most: number) =>
  Array.from({ length: Math.floor(most * 20 + 1e-9) + 1 }, (_, i) => i / 20)

async function propose() {
  busy.value = true
  failure.value = null
  result.value = null
  try {
    const answer = await $fetch<{ made: boolean; dropped?: boolean }>('/api/trades', {
      method: 'POST',
      body: body(),
    })
    if (!answer.made) {
      result.value = 'declined'
      return
    }
    result.value = answer.dropped ? 'dropped' : 'made'
    give.value = new Set()
    take.value = new Set()
    retained.value = new Map()
    await refresh()
    await choose(partner.value)
  } catch (error) {
    const data = (error as { data?: { data?: unknown } }).data?.data
    if (Array.isArray(data)) checked.value = { violations: data as Violation[], payroll: null }
    else
      failure.value =
        (error as { data?: { message?: string } }).data?.message ?? 'errors.tradeFailed'
  } finally {
    busy.value = false
  }
}

const names = computed(
  () =>
    new Map<string, string>([
      ...(page.value?.mine.players ?? []).map((p) => [p.id, p.name] as const),
      ...(page.value?.mine.prospects ?? []).map((p) => [p.id, p.name] as const),
      ...(theirs.value?.players ?? []).map((p) => [p.id, p.name] as const),
      ...(theirs.value?.prospects ?? []).map((p) => [p.id, p.name] as const),
    ]),
)
const clubNames = computed(
  () =>
    new Map<string, string>([
      ...(page.value?.clubs ?? []).map((c) => [c.id, c.name] as const),
      [page.value?.clubId ?? '', page.value?.clubName ?? ''],
    ]),
)
const clubName = (id?: string) => (id ? (clubNames.value.get(id) ?? id) : '')

const problems = computed(() =>
  (checked.value?.violations ?? []).map((v) =>
    t(`trades.violation.${v.kind}`, {
      club: clubName(v.clubId),
      name: names.value.get(v.playerId ?? v.id ?? '') ?? v.playerId ?? v.id ?? '',
      max: v.max !== undefined && v.kind === 'retainedTooMuch' ? percent(v.max) : (v.max ?? 0),
      share: percent(v.share ?? 0),
      budget: percent(v.budget ?? 0),
      contracts: v.contracts ?? 0,
      pick: v.pick ? `${v.pick.year} R${v.pick.round} (${clubName(v.pick.clubId)})` : '',
    }),
  ),
)

const status = computed(() => {
  const w = page.value?.window
  if (!w) return ''
  if (!w.open) return t(`trades.closed.${w.reason}`)
  if (w.kind === 'season') return t('trades.openSeason', { days: w.daysLeft })
  return t('trades.openOffseason')
})
/** What the public rules of a Season's trades say of this one before it is proposed. */
const hints = computed(() => {
  if (page.value?.window.kind !== 'season' || !theirs.value || empty.value) return []
  const gives = page.value.mine.players.some((p) => give.value.has(p.id))
  const takes = theirs.value.players.some((p) => take.value.has(p.id))
  const out: string[] = []
  if (gives && takes) out.push(t('trades.hint.oneWay'))
  if (!gives && !takes) out.push(t('trades.hint.noPlayer'))
  if (gives && theirs.value.stance !== 'buys') {
    out.push(t('trades.hint.notBuying', { club: theirs.value.name }))
  }
  return out
})
const stanceLabel = (stance: string) => (stance === 'any' ? '' : t(`trades.stance.${stance}`))

const canPropose = computed(
  () =>
    !!page.value?.window.open &&
    !page.value.followed &&
    !!partner.value &&
    !empty.value &&
    !busy.value,
)

const iceTime = (seconds: number | null) =>
  seconds == null
    ? '-'
    : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
const line = (s: StatLine | null, goalie: boolean) =>
  !s
    ? '-'
    : goalie
      ? `${s.gamesPlayed} GP, ${s.savePercentage?.toFixed(3) ?? '-'}`
      : `${s.gamesPlayed} GP, ${s.points} P, ${iceTime(s.iceSeconds)}`
</script>

<template>
  <template v-if="page">
    <header class="page-head">
      <h1>{{ t('trades.title') }}</h1>
    </header>
    <p class="strong">{{ status }}</p>
    <p v-if="page.followed" class="muted">{{ t('trades.followed') }}</p>
    <p class="muted">{{ t('trades.help') }}</p>
    <p v-if="page.window.kind === 'season'" class="muted">{{ t('trades.rules') }}</p>
    <p class="muted">
      {{ t(page.managesTrades ? 'trades.yours' : 'trades.assistants') }}
      <NuxtLink to="/settings">{{ t('nav.settings') }}</NuxtLink>
    </p>
    <p class="strong">
      {{ t(page.window.kind === 'season' ? 'trades.payrollSeason' : 'trades.payrollAhead') }}:
      {{ money(page.payroll, page.currency) }} ({{ percent(page.payroll) }} %)
      <template v-if="checked?.payroll">
        · {{ t('trades.after') }} {{ money(checked.payroll.after, page.currency) }} ({{
          percent(checked.payroll.after)
        }}
        %)
      </template>
      · {{ t('payroll.floor') }} {{ percent(page.floor) }} % · {{ t('payroll.budget') }}
      {{ percent(page.budget) }} %
    </p>

    <p>
      <label>
        {{ t('trades.partner') }}
        <select :value="partner" @change="choose(($event.target as HTMLSelectElement).value)">
          <option value="">—</option>
          <option v-for="club in page.clubs" :key="club.id" :value="club.id">
            {{ club.name }}{{ stanceLabel(club.stance) ? ` · ${stanceLabel(club.stance)}` : '' }}
          </option>
        </select>
      </label>
    </p>

    <p v-if="result === 'made'" class="strong" role="status">
      {{ t(page.window.kind === 'season' ? 'trades.madeSeason' : 'trades.made') }}
    </p>
    <p v-if="result === 'dropped'" class="strong" role="status">{{ t('trades.dropped') }}</p>
    <p v-if="result === 'declined'" class="strong" role="status">{{ t('trades.declined') }}</p>
    <p v-if="failure" class="error" role="alert">{{ t(failure) }}</p>
    <ul v-if="problems.length" class="error" role="alert">
      <li v-for="problem in problems" :key="problem">{{ problem }}</li>
    </ul>
    <ul v-if="hints.length" class="strong">
      <li v-for="hint in hints" :key="hint">{{ hint }}</li>
    </ul>
    <p>
      <button type="button" class="button button-go" :disabled="!canPropose" @click="propose">
        {{ t('trades.propose') }}
      </button>
    </p>

    <div class="trade-sides">
      <section
        v-for="[label, assets, chosen, mine] in [
          [t('trades.give', { club: page.clubName }), page.mine, give, true],
          [theirs ? t('trades.take', { club: theirs.name }) : '', theirs, take, false],
        ] as const"
        :key="label"
        class="sheet"
      >
        <template v-if="assets">
          <h2>
            {{ label }}
            <span v-if="!mine && stanceLabel(assets.stance)" class="muted">
              · {{ stanceLabel(assets.stance) }}</span
            >
          </h2>
          <table>
            <thead>
              <tr>
                <th />
                <th class="name">{{ t('box.player') }}</th>
                <th>{{ t('roster.position') }}</th>
                <th>{{ t('roster.age') }}</th>
                <th v-if="mine">{{ t('draft.level') }}</th>
                <th>{{ t('trades.role') }}</th>
                <th>{{ t('trades.now') }}</th>
                <th v-if="!mine && page.window.kind === 'season'">{{ t('resign.last') }}</th>
                <th>{{ t('contract.capHit') }}</th>
                <th>{{ t('contract.years') }}</th>
                <th>{{ t('contract.status') }}</th>
                <th>{{ t('trades.kept') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="player in assets.players"
                :key="player.id"
                :class="{ muted: !chosen.has(player.id) }"
              >
                <td>
                  <input
                    type="checkbox"
                    :checked="chosen.has(player.id)"
                    :disabled="!mine && !player.offered && !chosen.has(player.id)"
                    :aria-label="player.name"
                    @change="toggle(chosen, player.id)"
                  />
                </td>
                <td class="name">
                  <NuxtLink :to="`/players/${player.id}`">{{ player.name }}</NuxtLink>
                  <span v-if="player.where === 'farm'" class="muted">
                    · {{ t('trades.farm') }}</span
                  >
                  <span v-if="!mine && !player.offered" class="muted">
                    · {{ t('trades.notOffered') }}</span
                  >
                </td>
                <td>{{ player.position }}</td>
                <td>{{ player.age }}</td>
                <td v-if="mine">
                  {{ 'level' in player && player.level ? shown(player.level) : '' }}
                </td>
                <td>{{ player.role ?? '-' }}</td>
                <td>{{ line(player.now, player.goalie) }}</td>
                <td v-if="!mine && page.window.kind === 'season'">
                  {{ line(player.before, player.goalie) }}
                </td>
                <ContractCells :contract="player.contract" :currency="page.currency" />
                <td>
                  <select
                    v-if="chosen.has(player.id) && player.retainable > 0"
                    :value="retained.get(player.id) ?? 0"
                    :aria-label="t('trades.kept')"
                    @change="keep(player.id, ($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="share in shares(player.retainable)" :key="share" :value="share">
                      {{ Math.round(share * 100) }} %
                    </option>
                  </select>
                </td>
              </tr>
            </tbody>
          </table>
          <h3>{{ t('trades.prospects') }}</h3>
          <p v-if="assets.prospects.length === 0" class="muted">{{ t('trades.noProspects') }}</p>
          <ul v-else class="plain">
            <li v-for="prospect in assets.prospects" :key="prospect.id">
              <label>
                <input
                  type="checkbox"
                  :checked="chosen.has(prospect.id)"
                  @change="toggle(chosen, prospect.id)"
                />
                {{ prospect.name }}, {{ prospect.position }}, {{ prospect.age }}
                <span class="muted">
                  · {{ t('trades.drafted', prospect.drafted) }}
                  <template v-if="'level' in prospect && prospect.level">
                    · {{ t('draft.level') }}
                    {{ shown(prospect.level as { low: number; high: number }) }}
                  </template>
                </span>
              </label>
            </li>
          </ul>
          <h3>{{ t('trades.picks') }}</h3>
          <ul class="plain">
            <li v-for="pick in assets.picks" :key="pickKey(pick)">
              <label>
                <input
                  type="checkbox"
                  :checked="chosen.has(pickKey(pick))"
                  @change="toggle(chosen, pickKey(pick))"
                />
                {{ t('trades.pick', { year: pick.year, round: pick.round, club: pick.clubName }) }}
              </label>
            </li>
          </ul>
        </template>
      </section>
    </div>

    <section class="sheet">
      <h2>{{ t('trades.league') }}</h2>
      <p v-if="page.moves.length === 0 && page.deals.length === 0" class="muted">
        {{ t('trades.noneYet') }}
      </p>
      <ul class="plain">
        <li v-for="(move, i) in page.moves" :key="`m${i}`">
          {{ t('trades.move', { day: move.day, name: move.name, from: move.from, to: move.to }) }}
        </li>
        <li v-for="(deal, i) in page.deals" :key="`d${i}`">
          <template v-for="(side, j) in deal" :key="j">
            <span v-if="j > 0"> ⇄ </span>
            <strong>{{ side.clubName }}</strong
            >: {{ side.gives.join(', ') || '—' }}
          </template>
        </li>
      </ul>
    </section>
  </template>
</template>

<style scoped>
.trade-sides {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.plain {
  list-style: none;
  padding: 0 10px;
}
</style>
