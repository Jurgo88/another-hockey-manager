<script setup lang="ts">
/** The Club's payroll against the cap, its floor and budget (ADR-031, ADR-034, #165). */
const { t } = useI18n()
const { money, percent } = useMoney()

const { data: page } = await useFetch('/api/payroll', { headers: useRequestHeaders(['cookie']) })
if (!page.value) await navigateTo('/')

/** Each figure of the summary, a share of the cap; `over` marks one above a limit it is held to. */
const summary = computed(() => {
  const p = page.value
  if (!p) return []
  const rows: { key: string; share: number; over?: boolean }[] = [
    { key: 'cap', share: 1 },
    { key: 'budget', share: p.budget },
    { key: 'floor', share: p.floor },
  ]
  if (p.season) {
    rows.push(
      { key: 'today', share: p.season.today },
      { key: 'charged', share: p.season.charged },
      { key: 'projected', share: p.season.projected, over: p.season.projected > p.budget + 1e-9 },
      { key: 'averaged', share: p.season.averaged, over: p.season.averaged < p.floor - 1e-9 },
    )
    if (p.season.playoffCap !== null) {
      rows.push({ key: 'playoffCap', share: p.season.playoffCap, over: p.season.playoffCap > 1 + 1e-9 })
    }
  }
  if (p.ahead !== null) {
    rows.push(
      { key: 'ahead', share: p.ahead, over: p.ahead > p.budget + 1e-9 },
      { key: 'room', share: p.budget - p.ahead },
      { key: 'minimum', share: p.minimum },
    )
  }
  return rows
})
const expiring = computed(() => page.value?.players.filter((p) => p.contract?.years === 0).length ?? 0)
</script>

<template>
  <template v-if="page">
    <header class="page-head">
      <h1>{{ t('payroll.title') }}</h1>
      <div>
        {{ page.clubName }} ·
        {{ t(page.season ? 'payroll.seasonTitle' : 'payroll.aheadTitle', { year: page.year }) }}
      </div>
    </header>

    <section class="sheet">
      <table>
        <thead>
          <tr>
            <th class="name" />
            <th>{{ t('contract.capHit') }}</th>
            <th>{{ t('payroll.share') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in summary" :key="row.key" :class="{ error: row.over }">
            <td class="name">{{ t(`payroll.${row.key}`) }}</td>
            <td>{{ money(row.share, page.currency) }}</td>
            <td>{{ percent(row.share) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <template v-if="page.season">
      <p class="muted">{{ t('payroll.todayHelp') }} {{ t('payroll.averagedHelp') }}</p>
      <p v-if="page.season.playoffCap !== null" class="muted">{{ t('payroll.playoffHelp') }}</p>
    </template>
    <template v-else>
      <p class="muted">{{ t('payroll.aheadHelp') }}</p>
      <p v-if="expiring" class="muted">{{ t('payroll.expiring', { count: expiring }) }}</p>
    </template>

    <section class="sheet">
      <h2>{{ t('payroll.contracts') }}</h2>
      <table>
        <thead>
          <tr>
            <th class="name">{{ t('box.player') }}</th>
            <th>{{ t('roster.position') }}</th>
            <th>{{ t('roster.age') }}</th>
            <th>{{ t('payroll.where') }}</th>
            <th>{{ t('contract.capHit') }}</th>
            <th>{{ t('contract.years') }}</th>
            <th>{{ t('contract.status') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="player in page.players" :key="player.id">
            <td class="name">
              <NuxtLink :to="`/players/${player.id}`">{{ player.name }}</NuxtLink>
            </td>
            <td>{{ player.position }}</td>
            <td>{{ player.age }}</td>
            <td>
              {{ t(`payroll.whereKind.${player.where}`) }}
              <span v-if="player.longTermInjured" class="tag-out"> {{ t('payroll.longTerm') }}</span>
            </td>
            <ContractCells :contract="player.contract" :currency="page.currency" />
          </tr>
        </tbody>
      </table>
    </section>
    <p class="muted">{{ t('contract.help') }}</p>

    <section class="sheet">
      <h2>{{ t('payroll.dead') }}</h2>
      <p v-if="page.dead.length === 0" class="muted" style="padding: 0 10px">
        {{ t('payroll.deadNone') }}
      </p>
      <table v-else>
        <thead>
          <tr>
            <th class="name">{{ t('box.player') }}</th>
            <th>{{ t('contract.capHit') }}</th>
            <th>{{ t('payroll.deadYears') }}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in page.dead" :key="entry.playerId">
            <td class="name">
              <NuxtLink :to="`/players/${entry.playerId}`">{{ entry.name }}</NuxtLink>
            </td>
            <td>{{ money(entry.capHit, page.currency) }}</td>
            <td>{{ entry.years }}</td>
            <td class="muted">{{ entry.retained ? t('contract.retained') : '' }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="page.commitments.length" class="sheet">
      <h2>{{ t('payroll.commitments') }}</h2>
      <table>
        <thead>
          <tr>
            <th class="name">{{ t('payroll.season') }}</th>
            <th>{{ t('payroll.contracts') }}</th>
            <th>{{ t('payroll.dead') }}</th>
            <th>{{ t('payroll.total') }}</th>
            <th>{{ t('payroll.share') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in page.commitments" :key="row.year">
            <td class="name">{{ row.year }}</td>
            <td>{{ money(row.contracts, page.currency) }}</td>
            <td>{{ money(row.dead, page.currency) }}</td>
            <td class="strong">{{ money(row.contracts + row.dead, page.currency) }}</td>
            <td>{{ percent(row.contracts + row.dead) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </template>
</template>
