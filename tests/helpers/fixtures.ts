// Cliente comercial fictício usado em todos os testes. Nenhum dado de cliente real.
// Mesmas entradas da auditoria independente da Etapa 1 (grid-zero/etapa1/calc/common.js).
import type { AnalysisMode, BatteryStrategy, GDType, GeneratorDispatchMode, GridMode, SimulationInputs } from '../../lib/grid-zero-types'

export const REFERENCE_YEAR = 2026
export const PV_SHAPE = [0, 0, 0, 0, 0, 0.05, 0.15, 0.35, 0.55, 0.75, 0.9, 0.95, 1.0, 0.95, 0.85, 0.7, 0.5, 0.3, 0.1, 0.02, 0, 0, 0, 0]
export const IRRADIANCE = [5.8, 5.6, 5.4, 5.0, 4.6, 4.4, 4.5, 4.9, 5.2, 5.5, 5.7, 5.9]
export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] // 2026 não é bissexto

// kW médio em cada hora (= kWh na hora). Dia útil, sábado; domingo sem carga.
export const LOAD_WEEKDAY = Array.from({ length: 24 }, (_, h) => (h >= 7 && h <= 17 ? 120 : h >= 18 && h <= 20 ? 60 : 30))
export const LOAD_SATURDAY = Array.from({ length: 24 }, (_, h) => (h >= 7 && h <= 12 ? 80 : 30))

export interface CaseOptions {
  mode?: AnalysisMode
  kwp?: number
  inverterKw?: number
  bess?: boolean
  pcs?: number
  chargePower?: number
  initialSoc?: number
  socMode?: 'auto' | 'manual'
  arbitrage?: boolean
  strategy?: BatteryStrategy
  arbitrageDailyLimit?: number
  genset?: boolean
  genKw?: number
  genMode?: GeneratorDispatchMode
  genMinPercent?: number
  dieselPrice?: number
  contracted?: number
  taxes?: boolean
  gdType?: GDType
  compensationFactor?: number
  fioBRate?: number
  movableHolidays?: boolean
  gridMode?: GridMode
  fioBRatePeak?: number
  fioBSharePercent?: number | null
  tePeak?: number
  teOffPeak?: number
}

export function makeInputs(o: CaseOptions = {}): SimulationInputs {
  const kwp = o.kwp ?? 150
  const monthlyGeneration = IRRADIANCE.map((irr, m) => kwp * irr * 0.8 * DAYS_IN_MONTH[m])
  const annual = monthlyGeneration.reduce((a, b) => a + b, 0)
  return {
    consumption: {
      mode: 'hourly', type: 'comercial', dailyConsumption: 0, weeklyConsumption: 0, monthlyConsumption: 0, annualConsumption: 0,
      hourlyProfile: LOAD_WEEKDAY.slice(), monthlyProfile: [],
      weekly: {
        profiles: [{ id: 'util', name: 'Dia útil', hourly: LOAD_WEEKDAY.slice() }, { id: 'sab', name: 'Sábado', hourly: LOAD_SATURDAY.slice() }],
        dayAssignment: { 0: null, 1: 'util', 2: 'util', 3: 'util', 4: 'util', 5: 'util', 6: 'sab' },
        monthlyMode: 'factor', monthlyFactor: Array(12).fill(1), monthlyKwh: Array(12).fill(0),
      },
    },
    generation: {
      mode: 'synthetic', seasonalityMode: 'auto', hourlyGeneration: PV_SHAPE.slice(), installedPower: kwp, performanceRatio: 80,
      irradiance: { mode: 'monthly', annualAverage: IRRADIANCE.reduce((a, b) => a + b, 0) / 12, monthlyValues: IRRADIANCE.slice() },
      annualGeneration: annual, monthlyAverage: annual / 12, monthlyGeneration, inputMode: 'calculated',
      inverterAcPowerKw: o.inverterKw ?? 0, moduleDegradationFirstYear: 2, moduleDegradationAnnual: 0.5,
    },
    windowClipping: 100,
    battery: {
      enabled: o.bess ?? false, capacity: 260, chargePower: o.chargePower ?? o.pcs ?? 125, dischargePower: o.pcs ?? 125, efficiency: 90,
      initialSoc: o.initialSoc ?? 50, minSoc: 10, maxSoc: 100, dod: 90, quantity: 1,
      arbitrageEnabled: o.arbitrage ?? false, arbitrageMinSoc: 10, arbitrageStrategy: o.strategy ?? 'auto_optimization', arbitrageDailyLimit: o.arbitrageDailyLimit ?? 0,
      chargeWindowStart: 21, chargeWindowEnd: 18, dischargeWindowStart: 18, dischargeWindowEnd: 21, targetSocAtPeakStart: 95,
      costPerKwh: 1500, socMode: o.socMode ?? 'auto', warrantedCycles: 6000, endOfLifeCapacity: 70, replacementMode: 'cycles', allowChargeOutsideWindow: false,
    },
    // Diesel de teste a R$ 6,00/L (de propósito diferente do padrão do motor, para pegar quem ignora o campo).
    generator: { enabled: o.genset ?? false, nominalPower: o.genKw ?? 60, dispatchMode: o.genMode ?? 'peak', minLoadPercent: o.genMinPercent ?? 30,
      fuelPricePerLiter: o.dieselPrice ?? 6, fuelInterceptLPerHKw: 0.033, fuelSlopeLPerKwh: 0.273 },
    tariff: {
      enabled: true, energyRate: 0.6, te: 0.3, tusd: 0.3, peakRate: 2.75, offPeakRate: 0.53, contractedDemand: o.contracted ?? 135, demandRate: 41,
      peakHours: { start: 18, end: 21 }, monthlyPeakConsumption: 0, monthlyOffPeakConsumption: 0, currentMonthlyBill: 0, minimumMonthlyBillCost: 0,
      calculateWithTaxes: o.taxes ?? false, icmsPercent: o.taxes ? 18 : 0, pisPercent: o.taxes ? 1.65 : 0, cofinsPercent: o.taxes ? 7.6 : 0,
      gdType: o.gdType ?? 'GD1', compensationFactor: o.compensationFactor ?? 1, businessDaysMode: 'calendar', referenceYear: REFERENCE_YEAR, holidays: [],
      includeMovableHolidays: o.movableHolidays ?? false, cipMonthly: 0, otherFixedMonthly: 0, fioBRate: o.fioBRate ?? 0,
      demandTolerancePercent: 5, demandOverrunMultiplier: 2, billReferenceMonth: null,
      ...(o.gridMode ? { gridMode: o.gridMode } : {}), ...(o.fioBRatePeak !== undefined ? { fioBRatePeak: o.fioBRatePeak } : {}),
      ...(o.fioBSharePercent !== undefined ? { fioBSharePercent: o.fioBSharePercent } : {}),
      ...(o.tePeak !== undefined ? { tePeak: o.tePeak } : {}), ...(o.teOffPeak !== undefined ? { teOffPeak: o.teOffPeak } : {}),
    },
    analysisMode: o.mode ?? 'pv-only',
  }
}

// Cenários de referência (mesmos ids da Etapa 1). "matchesReference" marca os que o motor deve
// reproduzir hora a hora contra o despacho independente de tests/helpers/reference.ts.
export interface Scenario { id: string; description: string; options: CaseOptions; matchesReference: boolean }
export const INJECTION: CaseOptions = { gridMode: 'net-metering', gdType: 'GD2', fioBRate: 0.1, fioBRatePeak: 1.2, tePeak: 0.45, teOffPeak: 0.29 }

export const SCENARIOS: Scenario[] = [
  { id: 'a', description: 'FV 150 kWp sem bateria e sem gerador', options: { mode: 'pv-only' }, matchesReference: true },
  { id: 'b', description: 'FV 250 kWp + bateria 260 kWh, só carga solar (gerador indisponível)', options: { mode: 'pv-bess', kwp: 250, bess: true }, matchesReference: true },
  { id: 'c1', description: 'FV 150 + bateria, arbitragem arbitrage_only', options: { mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' }, matchesReference: false },
  { id: 'c2', description: 'FV 150 + bateria, arbitragem auto_optimization (padrão)', options: { mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'auto_optimization' }, matchesReference: false },
  { id: 'c3', description: 'FV 150 + bateria, arbitragem ligada com estratégia solar_only (= autoconsumo)', options: { mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'solar_only' }, matchesReference: true },
  { id: 'd', description: 'FV 150 + bateria + gerador 60 kW só na ponta (padrão)', options: { mode: 'pv-bess', bess: true, genset: true }, matchesReference: true },
  { id: 'd2', description: 'FV 150 + bateria + gerador 60 kW sempre que faltar energia', options: { mode: 'pv-bess', bess: true, genset: true, genMode: 'any_deficit' }, matchesReference: true },
  { id: 'e', description: 'FV 250 kWp, inversor 120 kW CA (clipping), PCS 50 kW', options: { mode: 'pv-bess', kwp: 250, bess: true, inverterKw: 120, pcs: 50 }, matchesReference: true },
  { id: 'f1', description: 'FV 250 + bateria, SOC inicial manual 100%', options: { mode: 'pv-bess', kwp: 250, bess: true, socMode: 'manual', initialSoc: 100 }, matchesReference: true },
  { id: 'f2', description: 'FV 250 + bateria, SOC inicial manual no mínimo (10%)', options: { mode: 'pv-bess', kwp: 250, bess: true, socMode: 'manual', initialSoc: 10 }, matchesReference: true },
  { id: 'g', description: 'FV 150 só FV, domingo sem carga (excedente), GD2 com Fio B, Grid Zero', options: { mode: 'pv-only', gdType: 'GD2', compensationFactor: 0.838, fioBRate: 0.25 }, matchesReference: true },
  // Com injeção na rede (item 5). TE e Fio B por posto de um A4 Verde fictício.
  { id: 'h', description: 'FV 250 só FV com injeção na rede, GD II 2026', options: { mode: 'pv-only', kwp: 250, ...INJECTION }, matchesReference: true },
  { id: 'h2', description: 'FV 600 só FV com injeção: crédito passa para a ponta e sobra', options: { mode: 'pv-only', kwp: 600, ...INJECTION }, matchesReference: true },
  { id: 'h3', description: 'FV 250 + bateria 260 kWh com injeção na rede', options: { mode: 'pv-bess', kwp: 250, bess: true, ...INJECTION }, matchesReference: true },
]

export function scenario(id: string): Scenario {
  const found = SCENARIOS.find((s) => s.id === id)
  if (!found) throw new Error(`cenário ${id} não existe`)
  return found
}
