/**
 * Money in the league's currency (ADR-030): a share of the cap times the cap the
 * Competition declares, compact as contracts are quoted. The NHL pays dollars.
 */
export function useMoney() {
  const { locale } = useI18n()
  const money = (share: number, currency: number) =>
    new Intl.NumberFormat(locale.value, {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(Math.round(share * currency))
  /** A share of the cap as a percentage, to a tenth. */
  const percent = (share: number) => (share * 100).toFixed(1)
  return { money, percent }
}
