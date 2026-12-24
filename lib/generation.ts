// Geração FV (item 11c do plano, achados M4 e M6): uma conta só para a energia de cada mês e a curva de cada dia,
// usada pelo motor, pela aba Fotovoltaico e pelos avisos. Antes cada tela guardava o próprio resultado
// (monthlyGeneration, hourlyGeneration) e o motor lia esse resultado guardado; ao trocar o modo da geração nada
// era recalculado, e a curva padrão durava 15 horas, com geração às 18 h e às 19 h, já dentro da ponta.
import type { GenerationData } from './grid-zero-types'
import { DEFAULT_SOLAR_PROFILE } from './grid-zero-types'

// Latitude usada quando o projeto não informa uma: centro do Brasil.
export const DEFAULT_LATITUDE = -15
const RAD = Math.PI / 180
const HOUR_ANGLE = Math.PI / 12 // 15° por hora
const MID_MONTH_DAY = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349] // dia 15 de cada mês, ano de 365 dias

export type GenerationSource = 'calculated' | 'manual' | 'imported'
export const generationSource = (generation: GenerationData): GenerationSource =>
  generation.inputMode ?? (generation.mode === 'manual' ? 'imported' : 'calculated')

export const latitudeOf = (generation: GenerationData) => {
  const lat = generation.latitude
  return typeof lat === 'number' && Number.isFinite(lat) ? Math.max(-66, Math.min(66, lat)) : DEFAULT_LATITUDE
}

// Forma geométrica do dia numa superfície horizontal: em cada hora, a integral de max(0, cos z), sem atmosfera, com o
// ângulo zenital pela declinação de Cooper e o meio-dia solar às 12 h (no Brasil o meio-dia solar fica entre cerca de
// 11h05 e 13h10, conforme a longitude e a época do ano). A conta é exata (integral fechada entre o nascer e o pôr do sol).
export function solarDayShape(latitude: number, dayOfYear: number): number[] {
  const phi = Math.max(-66, Math.min(66, latitude)) * RAD
  const delta = 23.45 * Math.sin(RAD * 360 * (284 + dayOfYear) / 365) * RAD
  const a = Math.sin(phi) * Math.sin(delta), b = Math.cos(phi) * Math.cos(delta)
  const ratio = -a / b
  const sunsetAngle = ratio <= -1 ? Math.PI : ratio >= 1 ? 0 : Math.acos(ratio)
  const sunrise = 12 - sunsetAngle / HOUR_ANGLE, sunset = 12 + sunsetAngle / HOUR_ANGLE
  return Array.from({ length: 24 }, (_, hour) => {
    const from = Math.max(hour, sunrise), to = Math.min(hour + 1, sunset)
    if (to <= from) return 0
    return Math.max(0, a * (to - from) + (b / HOUR_ANGLE) * (Math.sin(HOUR_ANGLE * (to - 12)) - Math.sin(HOUR_ANGLE * (from - 12))))
  })
}
export const monthSolarShape = (latitude: number, month: number) => solarDayShape(latitude, MID_MONTH_DAY[month])

const isLeap = (year: number) => new Date(year, 1, 29).getMonth() === 1
export const daysInMonths = (year?: number) => [31, year !== undefined && isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const finite = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)
const positive = (n: unknown) => Math.max(0, finite(n))

// Série de um ano inteiro importada (8.760 ou 8.784 valores, kWh de cada hora a partir de 1º/1 0 h).
export const hasYearSeries = (generation: GenerationData) =>
  Array.isArray(generation.importedHourlyKwh) && (generation.importedHourlyKwh.length === 8760 || generation.importedHourlyKwh.length === 8784)
// Valores da série para um dia do ano simulado (mês 0 a 11, dia 1 a 31). A série segue o próprio calendário: com
// 8.760 valores não há 29/02, e um 29/02 simulado repete o 28/02; com 8.784 há 29/02, e num ano simulado sem ele
// esse dia da série fica de fora.
export function seriesDay(series: number[], month: number, day: number): number[] {
  const leap = series.length === 8784
  const months = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const dayInSeries = Math.min(day, months[month])
  const dayIndex = months.slice(0, month).reduce((a, b) => a + b, 0) + dayInSeries - 1
  return Array.from({ length: 24 }, (_, hour) => positive(series[dayIndex * 24 + hour]))
}

// Curvas de um dia que a tela gerava sozinha (a antiga, das 5 h às 20 h, e a de partida atual). No modo de curva
// importada, uma delas sem marca de que veio do usuário quer dizer que nenhuma curva foi importada nem digitada.
const LEGACY_SOLAR_PROFILE = [0, 0, 0, 0, 0, 0.05, 0.15, 0.35, 0.55, 0.75, 0.9, 0.95, 1.0, 0.95, 0.85, 0.7, 0.5, 0.3, 0.1, 0.02, 0, 0, 0, 0]
const proportional = (curve: number[], profile: number[]) => {
  const peak = Math.max(...curve)
  if (!(peak > 0) || curve.length !== 24) return false
  return profile.every((value, hour) => Math.abs(curve[hour] / peak - value) < 1e-6)
}
export const isGeneratedDayCurve = (curve: number[] | undefined) =>
  Array.isArray(curve) && (proportional(curve, LEGACY_SOLAR_PROFILE) || proportional(curve, DEFAULT_SOLAR_PROFILE))
// Há curva de um dia dada pelo usuário: marcada como dele, ou uma curva com energia que a tela não gerava.
export const hasUserDayCurve = (generation: GenerationData) => {
  const curve = generation.hourlyGeneration
  if (!Array.isArray(curve) || !curve.some((value) => Number.isFinite(value) && value > 0)) return false
  return generation.dayCurveFromUser === true || !isGeneratedDayCurve(curve)
}

export interface ResolvedGeneration {
  source: GenerationSource
  // Modo de curva importada sem nenhuma curva importada ou digitada: a geração usada é a calculada.
  importedMissing: boolean
  monthlyKwh: number[] // energia de cada mês no ano pedido (kWh)
  annualKwh: number
  yearSeries: boolean // true quando a curva importada é uma série do ano inteiro, usada hora a hora
  shape: (month: number) => number[] // forma de 24 h usada em todos os dias do mês quando não há série do ano
}

// year: o ano simulado (fevereiro com 28 ou 29 dias). Sem ano, a conta usa 365 dias.
export function resolveGeneration(generation: GenerationData, year?: number): ResolvedGeneration {
  const source = generationSource(generation)
  const days = daysInMonths(year)
  const latitude = latitudeOf(generation)
  const solarShape = (month: number) => monthSolarShape(latitude, month)
  if (source === 'calculated') {
    const irradiance = generation.irradiance
    const pr = positive(generation.performanceRatio) / 100
    const daily = (month: number) => irradiance?.mode === 'annual' ? positive(irradiance.annualAverage) : positive(irradiance?.monthlyValues?.[month])
    const monthlyKwh = days.map((n, month) => positive(generation.installedPower) * daily(month) * pr * n)
    return { source, importedMissing: false, monthlyKwh, annualKwh: monthlyKwh.reduce((a, b) => a + b, 0), yearSeries: false, shape: solarShape }
  }
  if (source === 'manual') {
    const monthlyKwh = days.map((n, month) => generation.manualMode === 'daily' ? positive(generation.manualDailyKwh?.[month]) * n : positive(generation.manualMonthlyKwh?.[month]))
    return { source, importedMissing: false, monthlyKwh, annualKwh: monthlyKwh.reduce((a, b) => a + b, 0), yearSeries: false, shape: solarShape }
  }
  if (hasYearSeries(generation)) {
    const series = generation.importedHourlyKwh!
    const monthlyKwh = days.map((n, month) => Array.from({ length: n }, (_, d) => seriesDay(series, month, d + 1).reduce((a, b) => a + b, 0)).reduce((a, b) => a + b, 0))
    return { source, importedMissing: false, monthlyKwh, annualKwh: monthlyKwh.reduce((a, b) => a + b, 0), yearSeries: true, shape: solarShape }
  }
  // Nenhuma curva importada nem digitada (a curva guardada é uma das que a tela gerava): usa a geração calculada, em vez
  // de uma curva que o usuário nunca deu (antes, a de partida de 15 kWp ou a antiga, das 5 h às 20 h).
  if (!generation.monthlyHourlyProfiles && !hasUserDayCurve(generation)) {
    return { ...resolveGeneration({ ...generation, inputMode: 'calculated' }, year), source, importedMissing: true }
  }
  // Curva de um dia (24 h, kWh de cada hora), igual em todos os dias, ou uma por mês.
  const dayCurve = (month: number) => Array.from({ length: 24 }, (_, hour) => positive((generation.monthlyHourlyProfiles?.[month] ?? generation.hourlyGeneration)?.[hour]))
  const monthlyKwh = days.map((n, month) => dayCurve(month).reduce((a, b) => a + b, 0) * n)
  return { source, importedMissing: false, monthlyKwh, annualKwh: monthlyKwh.reduce((a, b) => a + b, 0), yearSeries: false, shape: dayCurve }
}

// kWh de cada hora de um dia: a energia do mês dividida pelos dias do mês, distribuída pela forma do mês; com série do
// ano, o valor da própria série.
export function dayGeneration(resolved: ResolvedGeneration, generation: GenerationData, month: number, day: number, daysInMonth: number): number[] {
  if (resolved.yearSeries) return seriesDay(generation.importedHourlyKwh!, month, day)
  const shape = resolved.shape(month)
  const shapeSum = shape.reduce((sum, n) => sum + Math.max(0, n), 0)
  const total = resolved.monthlyKwh[month] / Math.max(1, daysInMonth)
  return shape.map((value) => (shapeSum > 0 ? total * Math.max(0, value) / shapeSum : 0))
}

// Curva média de um dia (kWh de cada hora) da geração resolvida: ponto de partida para digitar uma curva quando nenhuma
// foi dada.
export function averageDayCurve(resolved: ResolvedGeneration, year?: number): number[] {
  const days = daysInMonths(year), total = days.reduce((a, b) => a + b, 0)
  return Array.from({ length: 24 }, (_, hour) => days.reduce((acc, n, month) => {
    const shape = resolved.shape(month), shapeSum = shape.reduce((a, b) => a + Math.max(0, b), 0)
    return acc + (shapeSum > 0 ? resolved.monthlyKwh[month] * Math.max(0, shape[hour]) / shapeSum : 0)
  }, 0) / total)
}

// Os campos guardados de resumo (geração de cada mês, do ano e média do mês) recalculados pela conta acima, no ano
// simulado, para que o arquivo do projeto e a tela mostrem o que o motor usa em qualquer modo.
export function withGenerationTotals(generation: GenerationData, year?: number): GenerationData {
  const resolved = resolveGeneration(generation, year)
  return { ...generation, monthlyGeneration: resolved.monthlyKwh, annualGeneration: resolved.annualKwh, monthlyAverage: resolved.annualKwh / 12 }
}

// Texto do campo de latitude: vazio é "sem latitude" (usa a padrão); sinal de menos sozinho ou texto inválido dá NaN,
// e a tela espera o resto da digitação. Vírgula ou ponto como decimal; limite de ±66°.
export function parseLatitude(text: string): number | undefined {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return undefined
  if (!/^[-+]?\d+(\.\d*)?$/.test(trimmed)) return Number.NaN
  return Math.max(-66, Math.min(66, Number.parseFloat(trimmed)))
}

// Linhas de um CSV de geração (colunas hora ou hour; geracao, generation, kW ou kWh; data ou date opcional, ou a data
// junto da hora, como "2026-01-01 13:00" ou "01/01/2026 13:00"). Com o ano inteiro, devolve a série; sempre devolve a
// média de cada hora, que é a curva de um dia usada quando o arquivo não tem o ano todo.
export interface ParsedGenerationRows { rows: number; averageDay: number[]; series?: number[]; repeatedHours: boolean }
const DATE_TIME = /^\s*(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\/(\d{1,2})\/(\d{4}))(?:[ T](\d{1,2})(?::\d{2})?(?::\d{2})?)?\s*$/
function readDate(text: string): { month: number; day: number; hour?: number } | null {
  const m = DATE_TIME.exec(text)
  if (!m) return null
  const month = Number(m[2] ?? m[5]) - 1, day = Number(m[3] ?? m[4])
  if (!(month >= 0 && month < 12 && day >= 1 && day <= 31)) return null
  return { month, day, ...(m[7] !== undefined ? { hour: Number(m[7]) } : {}) }
}
// Nome de coluna sem maiúsculas, acentos e espaços nas pontas: "Geração", "GERACAO" e "geracao" valem igual.
const columnKey = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
export function parseGenerationRows(data: Record<string, string>[]): ParsedGenerationRows {
  const sums = Array(24).fill(0) as number[], counts = Array(24).fill(0) as number[]
  const rows: { hour: number; value: number; month?: number; day?: number }[] = []
  // Horas com minutos diferentes no mesmo arquivo (12:00, 12:15, 12:30…): dados de menos de uma hora, recusados como as
  // horas repetidas. Um arquivo horário com a hora marcada no meio do intervalo (todas em :30) é aceito.
  const minuteMarks = new Set<string>()
  for (const original of data) {
    const row: Record<string, string> = {}
    for (const [key, value] of Object.entries(original ?? {})) row[columnKey(key)] = value
    const rawHour = String(row.hora ?? row.hour ?? '').trim()
    const rawDate = String(row.data ?? row.date ?? '').trim()
    const value = Number.parseFloat(String(row.geracao ?? row.generation ?? row.kw ?? row.kwh ?? '').trim().replace(',', '.'))
    if (!rawHour || !Number.isFinite(value)) continue
    const fromHour = readDate(rawHour), fromDate = rawDate ? readDate(rawDate) : null
    const hour = fromHour?.hour ?? Number.parseInt(rawHour.split(':')[0], 10)
    if (!(hour >= 0 && hour < 24)) continue
    minuteMarks.add(/(?:^|[ T])\d{1,2}:(\d{2})/.exec(rawHour)?.[1] ?? '00')
    const date = fromHour ?? fromDate
    rows.push({ hour, value: Math.max(0, value), ...(date ? { month: date.month, day: date.day } : {}) })
    sums[hour] += Math.max(0, value)
    counts[hour] += 1
  }
  const averageDay = sums.map((sum, hour) => (counts[hour] ? sum / counts[hour] : 0))
  if (minuteMarks.size > 1) return { rows: rows.length, averageDay, repeatedHours: true }
  const dated = rows.length > 0 && rows.every((r) => r.month !== undefined)
  if (dated) {
    const leap = rows.some((r) => r.month === 1 && r.day === 29)
    const months = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    const slots = new Set<number>()
    let repeatedHours = false
    const series = Array(leap ? 8784 : 8760).fill(0) as number[]
    for (const r of rows) {
      if (r.day! > months[r.month!]) continue
      const index = (months.slice(0, r.month!).reduce((a, b) => a + b, 0) + r.day! - 1) * 24 + r.hour
      // Mais de uma linha na mesma hora (dados de 15 min, por exemplo): não dá para saber se é kW ou kWh do
      // intervalo, então o arquivo não é usado; a tela pede valores horários.
      if (slots.has(index)) repeatedHours = true
      series[index] = r.value
      slots.add(index)
    }
    if (repeatedHours) return { rows: rows.length, averageDay, repeatedHours }
    if (slots.size === series.length) return { rows: rows.length, averageDay, series, repeatedHours: false }
    return { rows: rows.length, averageDay, repeatedHours: false }
  }
  if (rows.length === 8760 || rows.length === 8784) {
    // Sem data: em ordem, a partir de 1º/1 0 h, se as horas seguem 0 a 23 em cada dia.
    if (rows.every((r, i) => r.hour === i % 24)) return { rows: rows.length, averageDay, series: rows.map((r) => r.value), repeatedHours: false }
  }
  return { rows: rows.length, averageDay, repeatedHours: false }
}
