<script setup lang="ts">
/** What the Manager leaves to the assistant (#167): his Club's trades; the farm joins in item 11c. */
const { t } = useI18n()
const { data: settings, refresh } = await useFetch('/api/settings', {
  headers: useRequestHeaders(['cookie']),
})
if (!settings.value) await navigateTo('/')

const saved = ref(false)
const failure = ref<string | null>(null)

async function setTrades(managesTrades: boolean) {
  saved.value = false
  failure.value = null
  try {
    await $fetch('/api/settings', { method: 'PUT', body: { managesTrades } })
    await refresh()
    saved.value = true
  } catch {
    failure.value = 'errors.saveFailed'
  }
}
</script>

<template>
  <template v-if="settings">
    <header class="page-head">
      <h1>{{ t('settings.title') }}</h1>
    </header>
    <section class="sheet" style="padding: 10px">
      <label>
        <input
          type="checkbox"
          :checked="settings.managesTrades"
          @change="setTrades(($event.target as HTMLInputElement).checked)"
        />
        {{ t('settings.trades') }}
      </label>
      <p class="muted">{{ t('settings.tradesHelp') }}</p>
    </section>
    <p v-if="saved" class="strong" role="status">{{ t('settings.saved') }}</p>
    <p v-if="failure" class="error" role="alert">{{ t(failure) }}</p>
  </template>
</template>
