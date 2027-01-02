<script setup lang="ts">
/**
 * The free-agent market (ADR-032, #169): round by round, the Manager's offers,
 * prefilled with the assistant's, the payroll they leave and what became of
 * them. Free agents show public facts only.
 */
const { t } = useI18n()
const { money, percent } = useMoney()
const headers = useRequestHeaders(['cookie'])

const { data: page, refresh } = await useFetch('/api/market', { headers })
if (!page.value) await navigateTo('/')

interface StatLine {
  gamesPlayed: number
  points: number | null
  iceSeconds: number | null
  savePercentage: number | null
}
interface Violation {
  kind: string
  playerId?: string
  group?: string
  offers?: number
  room?: number
  payroll?: number
  budget?: number
  years?: number
  max?: number
}
interface Result {
  playerId: string
  outcome: 'signed' | 'elsewhere' | 'free'
  clubName: string | null
}

/** The offers shown: the player, the term and the share of his ask. */
const offers = ref(new Map<string, { years: number; share: number }>())
function load() {
  offers.value = new Map(
    (page.value?.offers ?? []).map((o) => [o.playerId, { years: o.years, share: o.share }]),
  )
}
load()

const checked = ref<{ violations: Violation[]; payroll: { before: number; after: number } } | null>(
  null,
)
const results = ref<{ round: number; results: Result[] } | null>(null)
const failure = ref<string | null>(null)
const saved = ref(false)
const busy = ref(false)

const body = () => ({
  offers: [...offers.value].map(([playerId, o]) => ({ playerId, years: o.years, share: o.share })),
})
const agents = computed(() => page.value?.agents ?? [])
const names = computed(() => new Map(agents.value.map((a) => [a.id, a.name])))

// A plain string: the typed route of Nuxt's $fetch is too deep for the checker here.
const CHECK: string = '/api/market/check'
async function check() {
  try {
    checked.value = await $fetch<typeof checked.value>(CHECK, { method: 'POST', body: body() })
  } catch {
    checked.value = null
  }
}
void check()

function toggle(id: string) {
  const agent = agents.value.find((a) => a.id === id)
  if (!agent) return
  if (offers.value.has(id)) offers.value.delete(id)
  else offers.value.set(id, { years: agent.standing ?? agent.drawn, share: 1 })
  saved.value = false
  void check()
}
function setTerm(id: string, value: string) {
  const offer = offers.value.get(id)
  if (offer) offer.years = Number(value)
  saved.value = false
  void check()
}
function setShare(id: string, value: string) {
  const offer = offers.value.get(id)
  if (offer) offer.share = Number(value)
  saved.value = false
  void check()
}
const askOf = (id: string, years: number) =>
  agents.value.find((a) => a.id === id)?.asks.find((a) => a.years === years)?.capHit ?? 0

async function save(): Promise<boolean> {
  failure.value = null
  try {
    await $fetch('/api/market', { method: 'PUT', body: body() })
    saved.value = true
    return true
  } catch (error) {
    const data = (error as { data?: { data?: unknown } }).data?.data
    if (Array.isArray(data))
      checked.value = {
        violations: data as Violation[],
        payroll: checked.value?.payroll ?? { before: 0, after: 0 },
      }
    else failure.value = 'errors.marketFailed'
    return false
  }
}

async function useAssistant() {
  busy.value = true
  try {
    await $fetch('/api/market', { method: 'DELETE' })
    await refresh()
    load()
    await check()
  } finally {
    busy.value = false
  }
}

async function resolve() {
  busy.value = true
  results.value = null
  try {
    if (!(await save())) return
    results.value = await $fetch<{ round: number; results: Result[] }>('/api/market/round', {
      method: 'POST',
    })
    await refresh()
    load()
    saved.value = false
    await check()
  } catch {
    failure.value = 'errors.marketFailed'
  } finally {
    busy.value = false
  }
}

async function finish() {
  busy.value = true
  try {
    await $fetch('/api/market/finish', { method: 'POST' })
    await refresh()
    load()
  } catch {
    failure.value = 'errors.marketFailed'
  } finally {
    busy.value = false
  }
}

const problems = computed(() =>
  (checked.value?.violations ?? []).map((v) =>
    t(`market.violation.${v.kind}`, {
      name: names.value.get(v.playerId ?? '') ?? v.playerId ?? '',
      group: v.group ? t(`moves.group.${v.group}`) : '',
      offers: v.offers ?? 0,
      room: v.room ?? 0,
      payroll: percent(v.payroll ?? 0),
      budget: percent(v.budget ?? 0),
      years: v.years ?? 0,
      max: v.max ?? 0,
    }),
  ),
)

const groups = computed(() =>
  (['forward', 'defence', 'goalie'] as const).map((group) => ({
    group,
    agents: agents.value.filter((a) => a.group === group),
  })),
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
const fromOf = (agent: { origin: string; from: { name: string } | null }) =>
  agent.origin === 'outside'
    ? t('market.outside')
    : agent.origin === 'prospect'
      ? t('market.prospect', { club: agent.from?.name ?? '' })
      : (agent.from?.name ?? '-')
</script>

<template>
  <template v-if="page">
    <header class="page-head">
      <h1>{{ t('market.title', { year: page.year }) }}</h1>
      <div v-if="page.open" class="actions">
        <button type="button" class="button" :disabled="busy" @click="useAssistant">
          {{ t('market.useAssistant') }}
        </button>
        <button type="button" class="button" :disabled="busy" @click="save">
          {{ t('market.save') }}
        </button>
        <button type="button" class="button button-go" :disabled="busy" @click="resolve">
          {{ t('market.resolve') }}
        </button>
        <button type="button" class="button" :disabled="busy" @click="finish">
          {{ t('market.finish') }}
        </button>
      </div>
    </header>

    <template v-if="page.open">
      <p class="strong">{{ t('market.round', { round: page.round }) }}</p>
      <p class="muted">{{ t('market.help') }}</p>
      <p class="muted">
        {{ t(page.declared ? 'market.ownHelp' : 'market.assistantHelp') }}
      </p>
      <p class="muted">
        {{
          t('market.room', {
            forward: page.room.forward,
            defence: page.room.defence,
            goalie: page.room.goalie,
          })
        }}
        <template v-if="page.gaps.length">
          · {{ t('moves.gaps', { positions: page.gaps.join(', ') }) }}
        </template>
      </p>
      <p class="strong">
        {{ t('market.payroll') }}: {{ money(page.payroll.before, page.currency) }} ({{
          percent(page.payroll.before)
        }}
        %)
        <template v-if="checked">
          · {{ t('market.after') }} {{ money(checked.payroll.after, page.currency) }} ({{
            percent(checked.payroll.after)
          }}
          %)
        </template>
        · {{ t('payroll.budget') }} {{ percent(page.budget) }} %
      </p>
    </template>
    <p v-else class="strong">{{ t('market.closed') }}</p>

    <p v-if="saved" class="strong" role="status">{{ t('market.saved') }}</p>
    <p v-if="failure" class="error" role="alert">{{ t(failure) }}</p>
    <ul v-if="problems.length" class="error" role="alert">
      <li v-for="problem in problems" :key="problem">{{ problem }}</li>
    </ul>

    <section v-if="results" class="sheet">
      <h2>{{ t('market.results', { round: results.round }) }}</h2>
      <p v-if="results.results.length === 0" class="muted" style="padding: 0 10px">
        {{ t('market.noOffers') }}
      </p>
      <ul class="plain">
        <li v-for="r in results.results" :key="r.playerId">
          {{
            t(`market.outcome.${r.outcome}`, {
              name: names.get(r.playerId) ?? r.playerId,
              club: r.clubName ?? '',
            })
          }}
        </li>
      </ul>
    </section>

    <template v-if="page.open">
      <section v-for="{ group, agents: list } in groups" :key="group" class="sheet">
        <h2>{{ t(`moves.group.${group}`) }}</h2>
        <p v-if="list.length === 0" class="muted" style="padding: 0 10px">
          {{ t('market.none') }}
        </p>
        <table v-else>
          <thead>
            <tr>
              <th />
              <th class="name">{{ t('box.player') }}</th>
              <th>{{ t('roster.position') }}</th>
              <th>{{ t('roster.age') }}</th>
              <th>{{ t('market.from') }}</th>
              <th>{{ t('trades.role') }}</th>
              <th>{{ t('resign.last') }}</th>
              <th>{{ t('market.ask') }}</th>
              <th>{{ t('contract.years') }}</th>
              <th>{{ t('market.offer') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="agent in list" :key="agent.id" :class="{ muted: !offers.has(agent.id) }">
              <td>
                <input
                  type="checkbox"
                  :checked="offers.has(agent.id)"
                  :disabled="agent.standing !== null"
                  :aria-label="agent.name"
                  @change="toggle(agent.id)"
                />
              </td>
              <td class="name">
                {{ agent.name }}
                <span v-if="agent.standing" class="muted"> · {{ t('market.standing') }}</span>
              </td>
              <td>{{ agent.position }}</td>
              <td>{{ agent.age }}</td>
              <td>{{ fromOf(agent) }}</td>
              <td>{{ agent.role ?? '-' }}</td>
              <td>{{ line(agent.lastSeason, agent.goalie) }}</td>
              <td>
                {{
                  money(askOf(agent.id, offers.get(agent.id)?.years ?? agent.drawn), page.currency)
                }}
              </td>
              <td>
                <select
                  v-if="offers.has(agent.id)"
                  :value="offers.get(agent.id)!.years"
                  :aria-label="t('contract.years')"
                  @change="setTerm(agent.id, ($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="ask in agent.asks" :key="ask.years" :value="ask.years">
                    {{ ask.years }}
                  </option>
                </select>
                <template v-else>{{ agent.drawn }}</template>
              </td>
              <td>
                <select
                  v-if="offers.has(agent.id)"
                  :value="offers.get(agent.id)!.share"
                  :aria-label="t('market.offer')"
                  @change="setShare(agent.id, ($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="share in page.shares" :key="share" :value="share">
                    {{ Math.round(share * 100) }} % ·
                    {{ money(askOf(agent.id, offers.get(agent.id)!.years) * share, page.currency) }}
                  </option>
                </select>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>

    <section class="sheet">
      <h2>{{ t('market.signings') }}</h2>
      <p v-if="page.signings.length === 0" class="muted" style="padding: 0 10px">
        {{ t('market.noSignings') }}
      </p>
      <ul class="plain">
        <li v-for="s in page.signings" :key="`${s.round}:${s.playerId}`">
          {{ t('market.signing', { round: s.round, name: s.name, club: s.clubName }) }}
          <strong v-if="s.clubId === page.clubId"> ★</strong>
        </li>
      </ul>
    </section>
  </template>
</template>
