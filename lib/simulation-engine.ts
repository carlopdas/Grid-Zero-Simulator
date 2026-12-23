// Funções auxiliares usadas pela interface. O motor de simulação fica em year-simulation.ts;
// o motor antigo (runGridZeroSimulation e cálculos econômicos/dimensionamento) foi removido no
// item 1 do plano de correção (23/12/2026) porque nada mais o chamava.
import {
  SimulationInputs,
  SimulationResults,
  COMMERCIAL_PROFILE,
  INDUSTRIAL_PROFILE,
  RESIDENTIAL_PROFILE,
  DEFAULT_SOLAR_PROFILE,
} from './grid-zero-types'

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

import { simulateYear as simulateAnnualYear } from './year-simulation'
export { simulateDay, solveStableStart, simulateYear } from './year-simulation'
export { buildYear } from './calendar'
export { computeBill } from './bill'

export function getFinalTariffRate(
  baseRate: number,
  taxes: { calculateWithTaxes?: boolean; icmsPercent?: number; pisPercent?: number; cofinsPercent?: number },
): number {
  if (!taxes.calculateWithTaxes) return baseRate
  const totalTax = Math.min(0.9999, Math.max(0,
    ((taxes.icmsPercent ?? 0) + (taxes.pisPercent ?? 0) + (taxes.cofinsPercent ?? 0)) / 100,
  ))
  return baseRate / (1 - totalTax)
}

export function runMonthlySimulation(inputs: SimulationInputs, monthIndex: number): SimulationResults {
  const year = simulateAnnualYear(inputs)
  const month = year.months.find((entry) => entry.month === monthIndex)
  const days = year.days.filter((entry) => entry.day.month === monthIndex)
  if (!month || days.length === 0) return year
  return {
    ...year,
    hourlyData: days[0].hourlyData,
    totalConsumed: month.load,
    totalGenerated: month.generationOriginal,
    gridImport: month.importPeak + month.importOffPeak,
    solarDirectConsumption: month.generationUseful,
    curtailedEnergy: month.curtailed,
    dischargedEnergy: month.discharge,
    economic: { ...year.economic, monthlySavings: month.savings, annualSavings: month.savings * 12, dailySavings: month.savings / Math.max(1, month.days) },
    days,
    months: [month],
    warnings: year.warnings,
  }
}

export function generateSyntheticProfile(
  type: 'comercial' | 'industrial' | 'residencial' | 'personalizado',
  dailyConsumption: number
): number[] {
  let baseProfile: number[]
  
  switch (type) {
    case 'comercial':
      baseProfile = [...COMMERCIAL_PROFILE]
      break
    case 'industrial':
      baseProfile = [...INDUSTRIAL_PROFILE]
      break
    case 'residencial':
      baseProfile = [...RESIDENTIAL_PROFILE]
      break
    default:
      baseProfile = Array(24).fill(1)
  }
  
  const profileSum = baseProfile.reduce((a, b) => a + b, 0)
  const scale = dailyConsumption / profileSum
  
  return baseProfile.map(v => v * scale)
}

export function generateSolarFromIrradiance(
  installedPower: number,
  performanceRatio: number,
  irradiance: number
): number[] {
  const pr = performanceRatio / 100
  const dailyGeneration = installedPower * irradiance * pr
  const sum = DEFAULT_SOLAR_PROFILE.reduce((a, b) => a + b, 0)
  return DEFAULT_SOLAR_PROFILE.map(v => (v / sum) * dailyGeneration)
}
