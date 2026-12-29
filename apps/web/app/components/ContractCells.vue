<script setup lang="ts">
/** A contract in three cells of a table row: cap hit, Seasons left, and its kind and status (#165). */
defineProps<{
  contract: {
    capHit: number
    years: number
    kind: string
    onExpiry: string
    retained: boolean
  } | null
  currency: number
}>()
const { t } = useI18n()
const { money } = useMoney()
</script>

<template>
  <template v-if="contract">
    <td>{{ money(contract.capHit, currency) }}</td>
    <td>{{ contract.years > 0 ? contract.years : t('contract.expired') }}</td>
    <td>
      <span v-if="contract.kind === 'entry-level'">{{ t('contract.kind.entry-level') }} · </span>
      {{ t(`contract.onExpiry.${contract.onExpiry}`) }}
      <span v-if="contract.retained" class="muted"> · {{ t('contract.retained') }}</span>
    </td>
  </template>
  <template v-else>
    <td>{{ t('contract.none') }}</td>
    <td />
    <td />
  </template>
</template>
