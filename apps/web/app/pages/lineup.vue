<script setup lang="ts">
import type { Lineup } from '@ahm/sim'
import type { LineupPage } from '~~/shared/types/lineup'

const { t } = useI18n()
const { money, percent } = useMoney()

const { data, refresh } = await useFetch<LineupPage>('/api/lineup', {
  headers: useRequestHeaders(['cookie']),
})
if (!data.value) await navigateTo('/')

const draft = ref<Lineup | null>(data.value ? structuredClone(toRaw(data.value.lineup)) : null)
const dirty = ref(false)
const saved = ref(false)
const problems = ref<string[]>([])
const failure = ref<string | null>(null)

function changed(lineup: Lineup) {
  draft.value = lineup
  dirty.value = true
  saved.value = false
  problems.value = []
}

function reset() {
  if (data.value) draft.value = structuredClone(toRaw(data.value.lineup))
  dirty.value = false
  problems.value = []
}

/**
 * In the playoffs, what the Lineup being set costs against the full cap: the
 * dressed Players' cap hits and the Club's dead money (ADR-031, #165).
 */
const playoffCharge = computed(() => {
  const cap = data.value?.playoffCap
  const lineup = draft.value
  if (!cap || !lineup) return null
  const hits = new Map(data.value!.players.map((p) => [p.id, p.capHit ?? 0]))
  const dressed = [
    lineup.starter,
    lineup.backup,
    ...lineup.lines.flatMap((line) => [line.leftWing, line.centre, line.rightWing]),
    ...lineup.pairings.flatMap((pairing) => [pairing.leftDefence, pairing.rightDefence]),
  ]
  return dressed.reduce((sum, id) => sum + (hits.get(id) ?? 0), cap.dead)
})

async function save() {
  failure.value = null
  problems.value = []
  try {
    await $fetch('/api/lineup', { method: 'PUT', body: draft.value })
    await refresh()
    dirty.value = false
    saved.value = true
  } catch (error) {
    const violations = violationMessages(error)
    if (violations) problems.value = violations
    else failure.value = 'errors.saveFailed'
  }
}
</script>

<template>
  <header class="page-head">
    <h1>{{ t('nav.lineup') }}</h1>
    <div class="actions">
      <button type="button" class="button" :disabled="!dirty" @click="reset">{{ t('lineup.reset') }}</button>
      <button type="button" class="button button-go" :disabled="!dirty || data?.locked" @click="save">
        {{ t('lineup.save') }}
      </button>
    </div>
  </header>
  <p class="muted">{{ t('lineup.help') }}</p>
  <p
    v-if="playoffCharge !== null && data?.playoffCap"
    :class="playoffCharge > 1 + 1e-9 ? 'error' : 'strong'"
  >
    {{
      t('lineup.playoffCap', {
        charge: money(playoffCharge, data.playoffCap.currency),
        cap: money(1, data.playoffCap.currency),
        share: percent(playoffCharge),
      })
    }}
  </p>
  <p v-if="data?.locked" class="error">{{ t('errors.fixtureFollowed') }}</p>
  <p v-if="saved" class="strong">{{ t('lineup.saved') }}</p>
  <p v-if="failure" class="error" role="alert">{{ t(failure) }}</p>
  <ul v-if="problems.length" class="error" role="alert">
    <li v-for="problem in problems" :key="problem">{{ problem }}</li>
  </ul>
  <InjuryNotice
    v-if="draft && data"
    :lineup="draft"
    :players="data.players"
    @update:lineup="changed"
  />
  <LineupBoard
    v-if="draft && data"
    :lineup="draft"
    :players="data.players"
    :spares="true"
    @update:lineup="changed"
  />
</template>
