<script setup lang="ts">
/** The re-signing window (ADR-032, FR-40, #165): keep each expiring Player at his ask, or let him go. */
const { t } = useI18n()
const { money, percent } = useMoney()

const { data: page, refresh } = await useFetch('/api/resign', {
  headers: useRequestHeaders(['cookie']),
})
if (!page.value) await navigateTo('/')

interface ReSigning {
  playerId: string
  years: number
}
interface Violation {
  kind: string
  playerId?: string
  years?: number
  max?: number
  payroll?: number
  budget?: number
}

/** Whom the Manager keeps, and the term each Player would sign for, kept or not. */
const kept = ref(new Set<string>())
const terms = ref(new Map<string, number>())
const saved = ref(false)
const busy = ref(false)
const failure = ref<string | null>(null)
const checked = ref<{ payroll: number | null; violations: Violation[] } | null>(null)

function load(reSignings: readonly ReSigning[]) {
  kept.value = new Set(reSignings.map((r) => r.playerId))
  terms.value = new Map(page.value?.players.map((p) => [p.id, p.drawn]) ?? [])
  for (const r of reSignings) terms.value.set(r.playerId, r.years)
}
if (page.value) load(page.value.declared ?? page.value.proposal)

const own = computed(() => page.value?.declared !== null)
const names = computed(() => new Map(page.value?.players.map((p) => [p.id, p.name]) ?? []))
const chosen = (): ReSigning[] =>
  [...kept.value].map((playerId) => ({ playerId, years: terms.value.get(playerId) ?? 1 }))
const askAt = (player: { asks: { years: number; capHit: number; onExpiry: string }[] }, years: number) =>
  player.asks.find((ask) => ask.years === years) ?? player.asks[0]!

const problems = computed(() =>
  (checked.value?.violations ?? []).map((v) =>
    t(`resign.violation.${v.kind}`, {
      name: v.playerId ? (names.value.get(v.playerId) ?? v.playerId) : '',
      years: v.years ?? 0,
      max: v.max ?? 0,
      payroll: percent(v.payroll ?? 0),
      budget: percent(v.budget ?? 0),
    }),
  ),
)

// A plain string: the typed route of Nuxt's $fetch is too deep for the checker here.
const CHECK: string = '/api/resign/check'

/** The payroll the choice leaves, and the rules it breaks, as the server reads them. */
async function check() {
  try {
    checked.value = await $fetch<{ payroll: number | null; violations: Violation[] }>(CHECK, {
      method: 'POST',
      body: { reSignings: chosen() },
    })
  } catch {
    checked.value = null
  }
}
// In the browser, where the request carries the session.
onMounted(() => void check())

function changed() {
  saved.value = false
  void check()
}
function toggle(id: string) {
  if (kept.value.has(id)) kept.value.delete(id)
  else kept.value.add(id)
  changed()
}
function setTerm(id: string, value: string) {
  terms.value.set(id, Number(value))
  changed()
}

async function save(reSignings: ReSigning[]): Promise<boolean> {
  failure.value = null
  try {
    await $fetch('/api/resign', { method: 'PUT', body: { reSignings } })
    await refresh()
    if (page.value) load(page.value.declared ?? page.value.proposal)
    await check()
    saved.value = true
    return true
  } catch (error) {
    const data = (error as { data?: { data?: unknown } }).data?.data
    if (Array.isArray(data)) checked.value = { payroll: null, violations: data as Violation[] }
    else failure.value = 'errors.saveFailed'
    return false
  }
}

const saveOwn = () => save(chosen())
const useAssistant = () => page.value && save([...page.value.proposal])

async function goOn() {
  busy.value = true
  try {
    if (!(await save(chosen()))) return
    await $fetch('/api/resign/close', { method: 'POST' })
    await navigateTo('/moves')
  } catch {
    failure.value = 'errors.moveOnFailed'
  } finally {
    busy.value = false
  }
}

const iceTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
</script>

<template>
  <template v-if="page">
    <header class="page-head">
      <h1>{{ t('resign.title', { year: page.year }) }}</h1>
      <div class="actions">
        <button type="button" class="button" :disabled="busy" @click="useAssistant">
          {{ t('resign.useAssistant') }}
        </button>
        <button type="button" class="button" :disabled="busy" @click="saveOwn">
          {{ t('resign.save') }}
        </button>
        <button type="button" class="button button-go" :disabled="busy" @click="goOn">
          {{ t('resign.close') }}
        </button>
      </div>
    </header>
    <p class="muted">{{ t('resign.help') }}</p>
    <p class="muted">
      {{ t('resign.restrictedHelp') }}
      {{ t('resign.unrestrictedHelp', { rate: Math.round(page.testRate * 100) }) }}
    </p>
    <p class="muted">{{ t(own ? 'resign.ownHelp' : 'resign.assistantHelp') }}</p>
    <p class="strong">
      {{ t('resign.payroll') }}: {{ money(page.payroll, page.currency) }}
      <template v-if="checked?.payroll != null">
        · {{ t('resign.after') }} {{ money(checked.payroll, page.currency) }}
        ({{ percent(checked.payroll) }} %)
      </template>
      · {{ t('payroll.budget') }} {{ money(page.budget, page.currency) }} ({{ percent(page.budget) }} %)
    </p>
    <p v-if="saved" class="strong" role="status">{{ t('resign.saved') }}</p>
    <p v-if="failure" class="error" role="alert">{{ t(failure) }}</p>
    <ul v-if="problems.length" class="error" role="alert">
      <li v-for="problem in problems" :key="problem">{{ problem }}</li>
    </ul>

    <section class="sheet">
      <p v-if="page.players.length === 0" class="muted" style="padding: 0 10px">
        {{ t('resign.none') }}
      </p>
      <table v-else>
        <thead>
          <tr>
            <th>{{ t('resign.keep') }}</th>
            <th class="name">{{ t('box.player') }}</th>
            <th>{{ t('roster.position') }}</th>
            <th>{{ t('roster.age') }}</th>
            <th>{{ t('draft.level') }}</th>
            <th>{{ t('resign.role') }}</th>
            <th>{{ t('standings.played') }}</th>
            <th>{{ t('resign.last') }}</th>
            <th>{{ t('resign.expired') }}</th>
            <th>{{ t('contract.status') }}</th>
            <th>{{ t('resign.term') }}</th>
            <th>{{ t('resign.ask') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="player in page.players" :key="player.id" :class="{ muted: !kept.has(player.id) }">
            <td>
              <input
                type="checkbox"
                :checked="kept.has(player.id)"
                :aria-label="t('resign.keep')"
                @change="toggle(player.id)"
              />
            </td>
            <td class="name">
              <NuxtLink :to="`/players/${player.id}`">{{ player.name }}</NuxtLink>
            </td>
            <td>{{ player.position }}</td>
            <td>{{ player.age }}</td>
            <td>{{ shown(player.level) }}</td>
            <td>{{ t('resign.roleOf', { rank: player.rank, regulars: player.regulars }) }}</td>
            <td>{{ player.lastSeason.gamesPlayed }}</td>
            <td>
              <template v-if="player.goalie">
                {{ player.lastSeason.savePercentage?.toFixed(3) ?? '-' }}
              </template>
              <template v-else>
                {{ player.lastSeason.points }} P,
                {{ player.lastSeason.iceSeconds ? iceTime(player.lastSeason.iceSeconds) : '-' }}
              </template>
            </td>
            <td>{{ player.expired ? money(player.expired.capHit, page.currency) : '-' }}</td>
            <td>{{ player.expired ? t(`contract.onExpiry.${player.expired.onExpiry}`) : '' }}</td>
            <td>
              <select
                :value="terms.get(player.id)"
                :aria-label="t('resign.term')"
                @change="setTerm(player.id, ($event.target as HTMLSelectElement).value)"
              >
                <option v-for="ask in player.asks" :key="ask.years" :value="ask.years">
                  {{ t('resign.perSeason', { years: ask.years }) }}
                  {{ ask.years === player.drawn ? `(${t('resign.drawn')})` : '' }}
                </option>
              </select>
            </td>
            <td class="strong">
              {{ money(askAt(player, terms.get(player.id) ?? player.drawn).capHit, page.currency) }}
              <span class="muted">
                → {{ t(`contract.onExpiry.${askAt(player, terms.get(player.id) ?? player.drawn).onExpiry}`) }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </template>
</template>
