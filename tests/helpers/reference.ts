// Referência independente do motor (não importa nada de lib/ além de tipos).
// Calendário ANEEL, fatura Verde A4 de demanda única e despacho horário de autoconsumo.
import type { TariffConfig } from '../../lib/grid-zero-types'
import { DAYS_IN_MONTH, IRRADIANCE, LOAD_SATURDAY, LOAD_WEEKDAY, PV_SHAPE } from './fixtures'

// REN ANEEL 1000/2021: a ponta exclui sábados, domingos, terça de Carnaval, Sexta-feira da Paixão,
// Corpus Christi e os feriados nacionais. 2026: Páscoa em 05/04.
export const ANEEL_NON_PEAK_HOLIDAYS_2026 = new Set(['01-01', '02-17', '04-03', '04-21', '05-01', '06-04', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'])

export interface RefDay { month: number; day: number; weekday: number; key: string; business: boolean }

export function refCalendar2026(): RefDay[] {
  const days: RefDay[] = []
  for (let month = 0; month < 12; month++) {
    for (let day = 1; day <= DAYS_IN_MONTH[month]; day++) {
      const weekday = new Date(Date.UTC(2026, month, day)).getUTCDay()
      const key = `${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      days.push({ month, day, weekday, key, business: weekday >= 1 && weekday <= 5 && !ANEEL_NON_PEAK_HOLIDAYS_2026.has(key) })
    }
  }
  return days
}

export function refLoad(weekday: number): number[] {
  return weekday === 0 ? Array(24).fill(0) : weekday === 6 ? LOAD_SATURDAY.slice() : LOAD_WEEKDAY.slice()
}

export function refGeneration(kwp: number, month: number): number[] {
  const daily = kwp * IRRADIANCE[month] * 0.8
  const shapeSum = PV_SHAPE.reduce((a, b) => a + b, 0)
  return PV_SHAPE.map((v) => (daily * v) / shapeSum)
}

// Lei 14.300/2022, art. 27: parcela da TUSD Fio B paga sobre a energia compensada (GD II).
export const FIO_B_SHARE: Record<number, number> = { 2023: 0.15, 2024: 0.3, 2025: 0.45, 2026: 0.6, 2027: 0.75, 2028: 0.9 }

export interface RefBillInput { energyPeak: number; energyOffPeak: number; demandKw: number; compensatedKwh?: number }
export interface RefBill { total: number; subtotal: number; overrun: number; fioB: number; billedKw: number }

// Verde A4, demanda única: faturada = max(contratada, medida); ultrapassagem acima de 105% da contratada
// custa 2 × tarifa × (medida − contratada); tributos "por dentro".
export function refBill(input: RefBillInput, tariff: TariffConfig, year = 2026): RefBill {
  const contracted = tariff.contractedDemand
  const billedKw = Math.max(contracted, input.demandKw)
  const overrun = input.demandKw > contracted * 1.05 ? 2 * tariff.demandRate * (input.demandKw - contracted) : 0
  const share = tariff.gdType === 'GD1' ? 0 : (FIO_B_SHARE[year] ?? 1)
  const fioB = (input.compensatedKwh ?? 0) * (tariff.fioBRate ?? 0) * share
  const subtotal = input.energyPeak * tariff.peakRate + input.energyOffPeak * tariff.offPeakRate + billedKw * tariff.demandRate + overrun + fioB
  const tax = tariff.calculateWithTaxes ? ((tariff.icmsPercent ?? 0) + (tariff.pisPercent ?? 0) + (tariff.cofinsPercent ?? 0)) / 100 : 0
  return { total: subtotal / (1 - tax), subtotal, overrun, fioB, billedKw }
}

export interface RefConfig {
  kwp: number; inverterKw: number
  bess: boolean; capacity: number; chargePower: number; dischargePower: number; eta: number; eMin: number; eMax: number
  genset: boolean; generatorKw: number; generatorMode: 'peak' | 'any_deficit'; generatorMinKw: number
}
export interface RefRow {
  dayIndex: number; month: number; hour: number; load: number; generation: number; pv: number; clip: number; direct: number
  chargeSolar: number; discharge: number; generator: number; gridImport: number; surplus: number; stored: number
}

// Autoconsumo puro: carrega só com excedente solar, descarrega sempre que falta energia, gerador por último.
// Gerador: liga só se a regra permite (ponta ou qualquer hora) e a falta chega à potência mínima; abaixo dela, rede.
// isPeak diz quais horas são de ponta (a conferência usa a divisão do motor; o calendário é testado à parte).
export function refYearSelfConsumption(cfg: RefConfig, initialStored: number, isPeak: (dayIndex: number, hour: number) => boolean = () => false): RefRow[] {
  const rows: RefRow[] = []
  let stored = initialStored
  refCalendar2026().forEach((day, dayIndex) => {
    const loads = refLoad(day.weekday)
    const gens = refGeneration(cfg.kwp, day.month)
    for (let hour = 0; hour < 24; hour++) {
      const load = loads[hour], generation = gens[hour]
      const limit = cfg.inverterKw > 0 ? cfg.inverterKw : Number.POSITIVE_INFINITY
      const pv = Math.min(generation, limit)
      const direct = Math.min(load, pv)
      let surplus = pv - direct, net = load - direct
      let chargeSolar = 0, discharge = 0, generator = 0
      if (cfg.bess) {
        chargeSolar = Math.min(surplus, cfg.chargePower, Math.max(0, (cfg.eMax - stored) / cfg.eta))
        stored += chargeSolar * cfg.eta
        surplus -= chargeSolar
        if (net > 0) {
          discharge = Math.min(net, cfg.dischargePower, Math.max(0, (stored - cfg.eMin) * cfg.eta))
          stored -= discharge / cfg.eta
          net -= discharge
        }
      }
      const ruleAllows = cfg.generatorMode === 'any_deficit' || isPeak(dayIndex, hour)
      if (cfg.genset && ruleAllows && net > 1e-9 && net >= cfg.generatorMinKw - 1e-9) { generator = Math.min(net, cfg.generatorKw); net -= generator }
      rows.push({ dayIndex, month: day.month, hour, load, generation, pv, clip: generation - pv, direct, chargeSolar, discharge, generator, gridImport: net, surplus, stored })
    }
  })
  return rows
}

// Diesel da referência: curva linear L/h = F0 × nominal + F1 × entregue, só nas horas em que o gerador está ligado.
export function refFuelLiters(generatorByHour: number[], nominalKw: number, f0: number, f1: number): number {
  let liters = 0
  for (const g of generatorByHour) if (g > 0) liters += f0 * nominalKw + f1 * g
  return liters
}
