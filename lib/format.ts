const numberOrDash = (value: number | null | undefined): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null
const numberFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const detailFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export function fmtNum(value: number | null | undefined, digits = 1): string { const n = numberOrDash(value); return n === null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits }).format(n) }
// Casas decimais fixas com vírgula e ponto de milhar (item 13e): no lugar de toFixed, que mostra ponto ("6.0 anos").
const fixedFormats = new Map<number, Intl.NumberFormat>()
export function fmtFixed(value: number | null | undefined, digits = 1): string {
  const n = numberOrDash(value)
  if (n === null) return '—'
  let format = fixedFormats.get(digits)
  if (!format) {
    format = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    fixedFormats.set(digits, format)
  }
  // -0 sai "0,0", como no toFixed (o Intl escreveria "-0,0").
  return format.format(n === 0 ? 0 : n)
}
export function fmtKwh(value: number | null | undefined): string { const n = numberOrDash(value); return n === null ? '—' : `${numberFormat.format(n)} kWh` }
export function fmtKw(value: number | null | undefined): string { const n = numberOrDash(value); return n === null ? '—' : `${numberFormat.format(n)} kW` }
export function fmtPct(value: number | null | undefined): string { const n = numberOrDash(value); return n === null ? '—' : `${numberFormat.format(n)}%` }
export function fmtBRL(value: number | null | undefined, detail = false): string {
  const n = numberOrDash(value)
  if (n === null) return '—'
  if (!detail && Math.abs(n) >= 1000) return `R$ ${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n / 1000)} mil`
  return `R$ ${detail ? detailFormat.format(n) : numberFormat.format(n)}`
}
