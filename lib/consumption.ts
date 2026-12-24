import type { ConsumptionProfile, LoadProfileDef, WeeklyConsumption, Weekday } from './grid-zero-types'

// Consumo (item 6 do plano, achado C1). A energia de cada mês sai dos perfis horários de cada dia da semana,
// vezes o fator do mês ("Fator", o padrão). No modo "kWh", o total de cada mês é o informado na aba 12 meses e os
// perfis só dão a forma da curva.

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

// kWh de cada mês pelos perfis da semana, sem fator: soma o perfil de cada dia pelo dia da semana. É a mesma
// base que o motor usa para escalar o modo kWh (os feriados não mudam a carga, só a ponta).
export function weeklyMonthBase(weekly: WeeklyConsumption, year: number): number[] {
  return Array.from({ length: 12 }, (_, month) => {
    let total = 0
    for (let date = 1; date <= daysIn(year, month); date++) {
      const weekday = new Date(Date.UTC(year, month, date)).getUTCDay() as Weekday
      const id = weekly.dayAssignment[weekday]
      const profile = id ? weekly.profiles.find((entry) => entry.id === id) : undefined
      total += profile?.hourly.reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0) ?? 0
    }
    return total
  })
}

// Fator que o modo kWh aplica em cada mês (kWh informado ÷ kWh dos perfis); null onde o perfil do mês é zero.
export function impliedMonthlyFactors(weekly: WeeklyConsumption, year: number): (number | null)[] {
  const base = weeklyMonthBase(weekly, year)
  return base.map((value, month) => value > 0 ? Math.max(0, Number(weekly.monthlyKwh[month] ?? 0)) / value : null)
}

// Projeto ou estado sem perfis por dia da semana: um perfil só, todos os dias. O modo kWh só é usado quando os
// 12 meses guardados trazem um consumo diferente do que o perfil dá (mais de 0,1% em algum mês); se os meses
// apenas repetem o perfil, como no estado padrão (100 kWh/dia × dias do mês), ou estão vazios, o modo é Fator,
// a energia segue os kW horários e os kWh guardados, que não traziam informação, não são mantidos.
export function fallbackWeekly(consumption: ConsumptionProfile): WeeklyConsumption {
  if (consumption.weekly) return consumption.weekly
  const profile: LoadProfileDef = { id: 'default', name: 'Perfil padrão', hourly: Array.from({ length: 24 }, (_, hour) => Number(consumption.hourlyProfile?.[hour] ?? 0)) }
  const base: WeeklyConsumption = {
    profiles: [profile],
    dayAssignment: { 0: 'default', 1: 'default', 2: 'default', 3: 'default', 4: 'default', 5: 'default', 6: 'default' },
    monthlyMode: 'factor',
    monthlyFactor: Array(12).fill(1),
    monthlyKwh: Array.from({ length: 12 }, (_, month) => Number(consumption.monthlyProfile?.[month] ?? 0)),
  }
  if (monthlyDataDiffers(profile.hourly, base.monthlyKwh)) return { ...base, monthlyMode: 'kwh', monthlyKwhInformed: true }
  return { ...base, monthlyMode: 'factor', monthlyKwh: Array(12).fill(0), monthlyKwhInformed: false }
}

// Com um perfil só em todos os dias, o mês dá kWh do dia × dias do mês; fevereiro vale com 28 ou 29 dias, para
// não depender do ano.
const MONTH_DAYS = [[31], [28, 29], [31], [30], [31], [30], [31], [31], [30], [31], [30], [31]]
function monthlyDataDiffers(hourly: number[], kwh: number[]): boolean {
  if (!kwh.some((value) => value > 0)) return false
  const daily = hourly.reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0)
  return kwh.some((value, month) => {
    const informed = Math.max(0, Number(value) || 0)
    return !MONTH_DAYS[month].some((days) => {
      const expected = daily * days
      return expected > 0 ? Math.abs(informed - expected) <= 0.001 * expected : informed === 0
    })
  })
}

// Troca de modo na aba 12 meses. Para Fator: os fatores ficam como estavam (o padrão é 1) e os kWh ficam
// guardados. Para kWh: se há kWh informados, eles voltam como estavam (o usuário não perde a fatura que
// digitou); se não há, cada mês recebe o total que o Fator dava, sem salto de energia.
export function hasInformedKwh(weekly: WeeklyConsumption): boolean {
  return weekly.monthlyKwhInformed !== false && weekly.monthlyKwh.some((value) => Number(value) > 0)
}
export function switchMonthlyMode(weekly: WeeklyConsumption, mode: 'factor' | 'kwh', year: number): WeeklyConsumption {
  if (mode === weekly.monthlyMode) return weekly
  if (mode === 'factor') return { ...weekly, monthlyMode: 'factor' }
  if (hasInformedKwh(weekly)) return { ...weekly, monthlyMode: 'kwh' }
  const base = weeklyMonthBase(weekly, year)
  return { ...weekly, monthlyMode: 'kwh', monthlyKwh: base.map((value, month) => value * Math.max(0, Number(weekly.monthlyFactor[month] ?? 1))), monthlyKwhInformed: false }
}

// Faixa do fator que o modo kWh aplica, para o aviso: '' quando todos os meses ficam a menos de 0,5% de 1.
export function impliedFactorText(weekly: WeeklyConsumption, year: number): string {
  if (weekly.monthlyMode !== 'kwh') return ''
  const known = impliedMonthlyFactors(weekly, year).filter((value): value is number => value !== null)
  if (!known.length || known.every((value) => Math.abs(value - 1) <= 0.005)) return ''
  const fmt = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  const low = fmt(Math.min(...known)), high = fmt(Math.max(...known))
  return low === high ? `por ${low}` : `por ${low} a ${high}`
}

const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0]
const dayKwh = (weekly: WeeklyConsumption, weekday: Weekday) => {
  const id = weekly.dayAssignment[weekday]
  const profile = id ? weekly.profiles.find((entry) => entry.id === id) : undefined
  return profile?.hourly.reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0) ?? 0
}

// Totais da tela de consumo, pelo mesmo ano que a simulação usa (ano de referência da tarifa), para os dias
// da semana de cada mês baterem com o motor. A semana típica é a semana dos perfis vezes a escala média do
// ano (fator médio no modo Fator; kWh do ano ÷ kWh dos perfis no modo kWh).
export function consumptionTotals(weekly: WeeklyConsumption, consumption: ConsumptionProfile, year: number) {
  const base = weeklyMonthBase(weekly, year)
  const monthTotals = base.map((value, month) => weekly.monthlyMode === 'kwh'
    ? (value > 0 ? Math.max(0, Number(weekly.monthlyKwh[month] ?? 0)) : 0)
    : value * Math.max(0, Number(weekly.monthlyFactor[month] ?? 1)))
  const annual = monthTotals.reduce((sum, value) => sum + value, 0)
  const baseAnnual = base.reduce((sum, value) => sum + value, 0)
  const typicalWeek = WEEK.reduce<number>((sum, weekday) => sum + dayKwh(weekly, weekday), 0) * (baseAnnual > 0 ? annual / baseAnnual : 1)
  const daysInYear = daysIn(year, 1) === 29 ? 366 : 365
  return {
    monthTotals,
    annual,
    daily: annual / daysInYear,
    typicalWeek,
    monthlyConsumption: annual / 12,
    weeklyConsumption: annual / daysInYear * 7,
    consumption: { ...consumption, weekly, hourlyProfile: weekly.profiles[0]?.hourly ?? consumption.hourlyProfile, dailyConsumption: annual / daysInYear, weeklyConsumption: annual / daysInYear * 7, monthlyConsumption: annual / 12, annualConsumption: annual, monthlyProfile: monthTotals },
  }
}
