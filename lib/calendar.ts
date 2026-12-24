import type { ConsumptionProfile, DayInfo, TariffConfig, Weekday } from './grid-zero-types'

const FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho',
  '09-07': 'Independência do Brasil', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados',
  '11-15': 'Proclamação da República', '11-20': 'Dia da Consciência Negra', '12-25': 'Natal',
}

function easterDate(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

function dateKey(date: Date): string { return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }

export function buildYear(year: number, tariff: TariffConfig, consumption: ConsumptionProfile): DayInfo[] {
  const movable = new Map<string, string>()
  if (tariff.includeMovableHolidays ?? false) {
    const easter = easterDate(year)
    const add = (offset: number, name: string) => { const date = new Date(easter); date.setDate(date.getDate() + offset); movable.set(dateKey(date), `${name} (conferir com a distribuidora)`) }
    add(-48, 'Carnaval'); add(-47, 'Carnaval'); add(-2, 'Sexta-feira Santa'); add(60, 'Corpus Christi')
  }
  const custom = new Set(tariff.holidays ?? [])
  const all: DayInfo[] = []
  const fixedUseCount = Array(12).fill(0) as number[]
  const count = new Date(year, 11, 31).getDate() === 31 && new Date(year, 1, 29).getMonth() === 1 ? 366 : 365
  for (let offset = 0; offset < count; offset++) {
    const date = new Date(year, 0, 1 + offset), weekday = date.getDay() as Weekday, month = date.getMonth()
    const key = dateKey(date), holidayName = FIXED_HOLIDAYS[key] ?? movable.get(key) ?? (custom.has(key) ? 'Feriado personalizado' : undefined)
    const isHoliday = Boolean(holidayName)
    let isBusinessDay = weekday >= 1 && weekday <= 5 && !isHoliday
    if (isBusinessDay && tariff.businessDaysMode === 'fixed') {
      const limit = Math.max(0, tariff.businessDaysPerMonth ?? 21)
      if (fixedUseCount[month] >= limit) isBusinessDay = false
      else fixedUseCount[month] += 1
    }
    const dateString = `${year}-${String(month + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    all.push({ date: dateString, month, weekday, isHoliday, ...(holidayName ? { holidayName } : {}), isBusinessDay, operates: consumption.weekly?.dayAssignment?.[weekday] !== null })
  }
  return all
}

// Carga de cada hora em kW. Valor negativo ou inválido conta como 0 (item 11, M8): antes, um kW negativo vindo de
// um CSV entrava na soma do mês e mudava a escala dos outros dias, embora a hora fosse simulada com carga 0.
const kw = (value: unknown) => { const n = Number(value ?? 0); return Number.isFinite(n) ? Math.max(0, n) : 0 }
export function getDayBaseLoad(consumption: ConsumptionProfile, day: DayInfo): number[] {
  const weekly = consumption.weekly
  if (!weekly) return Array.from({ length: 24 }, (_, hour) => kw(consumption.hourlyProfile?.[hour]))
  const profileId = weekly.dayAssignment[day.weekday]
  const profile = profileId === null ? undefined : weekly.profiles.find((item) => item.id === profileId)
  return Array.from({ length: 24 }, (_, hour) => day.operates ? kw(profile?.hourly?.[hour]) : 0)
}
