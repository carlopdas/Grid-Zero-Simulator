// Funções auxiliares usadas pela interface. O motor de simulação fica em year-simulation.ts;
// o motor antigo (runGridZeroSimulation e cálculos econômicos/dimensionamento) foi removido no
// item 1 do plano de correção (23/12/2026) porque nada mais o chamava.
import {
  ConsumptionProfile,
  SimulationInputs,
  COMMERCIAL_PROFILE,
  INDUSTRIAL_PROFILE,
  RESIDENTIAL_PROFILE,
  DEFAULT_SOLAR_PROFILE,
} from './grid-zero-types'

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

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

/** Perfil horário sintético refeito quando o consumo é diário por tipo (item 13f): antes, um useEffect do painel
 * refazia o perfil depois de cada mudança que o próprio onChange já tinha refeito (duas atualizações por mudança). */
export function withSyntheticProfile(consumption: ConsumptionProfile): ConsumptionProfile {
  if (consumption.type === 'personalizado' || consumption.mode !== 'daily') return consumption
  return { ...consumption, hourlyProfile: generateSyntheticProfile(consumption.type, consumption.dailyConsumption) }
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
