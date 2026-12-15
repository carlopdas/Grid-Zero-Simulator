const numberOrDash = (value: number | null | undefined): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null
const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const detailFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function fmtNum(value: number | null | undefined, digits = 1): string { const n = numberOrDash(value); return n === null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits }).format(n) }
export function fmtKwh(value: number | null | undefined): string { const n = numberOrDash(value); return n === null ? '—' : `${numberFormat.format(n)} kWh` }
export function fmtKw(value: number | null | undefined): string { const n = numberOrDash(value); return n === null ? '—' : `${numberFormat.format(n)} kW` }
export function fmtPct(value: number | null | undefined): string { const n = numberOrDash(value); return n === null ? '—' : `${numberFormat.format(n)}%` }
export function fmtBRL(value: number | null | undefined, detail = false): string {
  const n = numberOrDash(value)
  if (n === null) return '—'
  if (!detail && Math.abs(n) >= 1000) return `R$ ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n / 1000)} mil`
  return `R$ ${detail ? detailFormat.format(n) : numberFormat.format(n)}`
}
