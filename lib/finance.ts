import type { BatteryConfig, GenerationData, InvestmentConfig } from './grid-zero-types'

export interface CashFlowInput { moduleSavings: number; batterySavings: number; investment: InvestmentConfig; battery: BatteryConfig; generation: GenerationData; lifespan: number; bessActive: boolean }
export interface CashFlowResult { flows: number[]; irr: number | null; npv: number; paybackYear: number | null; batteryCost: number; annualBatteryCycles: number; annualBatteryLossPercent: number; replacementYear: number | null }

export function calculateNPV(rate: number, flows: number[]): number {
  if (!Number.isFinite(rate) || rate <= -1 || !flows.every(Number.isFinite)) return Number.NaN
  return flows.reduce((sum, value, year) => sum + value / (1 + rate) ** year, 0)
}
export function calculateIRR(flows: number[]): number | null {
  if (!flows.every(Number.isFinite) || !flows.some(value => value < 0) || !flows.some(value => value > 0)) return null
  let low = -0.99, high = 10
  let lowValue = calculateNPV(low, flows), highValue = calculateNPV(high, flows)
  if (!Number.isFinite(lowValue) || !Number.isFinite(highValue) || lowValue * highValue > 0) return null
  for (let iteration = 0; iteration < 160; iteration++) {
    const mid = (low + high) / 2, value = calculateNPV(mid, flows)
    if (Math.abs(value) < 1e-8) return mid
    if (lowValue * value <= 0) { high = mid; highValue = value } else { low = mid; lowValue = value }
  }
  return (low + high) / 2
}
export function findPaybackYear(flows: number[]): number | null {
  let cumulative = 0
  for (let year = 0; year < flows.length; year++) {
    const prior = cumulative
    cumulative += flows[year]
    if (cumulative >= 0 && year > 0) {
      const amount = flows[year]
      return amount > 0 ? year - 1 + Math.max(0, -prior) / amount : year
    }
  }
  return null
}
export function buildCashFlow(input: CashFlowInput): CashFlowResult {
  const { moduleSavings, investment, battery, generation, lifespan } = input
  const batteryCost = input.bessActive ? battery.capacity * (battery.quantity ?? 1) * (battery.costPerKwh ?? 1500) : 0
  const upfront = investment.totalInvestment
  const flows = [-upfront]
  const usefulCapacity = Math.max(0.001, battery.capacity * (battery.quantity ?? 1) * Math.max(0.01, (battery.maxSoc - Math.max(battery.minSoc, 100 - battery.dod)) / 100))
  const annualBatteryCycles = input.bessActive ? Math.max(0, input.batterySavings) / Math.max(1, usefulCapacity * Math.max(0.01, battery.efficiency / 100)) : 0
  const warranted = battery.warrantedCycles ?? 6000
  const eol = battery.endOfLifeCapacity ?? 70
  const annualBatteryLossPercent = warranted > 0 ? ((100 - eol) / warranted) * annualBatteryCycles : 0
  const replacementYear = !input.bessActive ? null : battery.replacementMode === 'fixed'
    ? (investment.batteryReplacementInterval ?? null)
    : annualBatteryCycles > 0 ? Math.ceil(warranted / annualBatteryCycles) : null
  for (let year = 1; year <= Math.max(1, lifespan); year++) {
    const moduleFactor = (1 - (generation.moduleDegradationFirstYear ?? 2) / 100) * (1 - (generation.moduleDegradationAnnual ?? 0.5) / 100) ** (year - 1)
    const yearsSinceBattery = replacementYear && year > replacementYear ? year - replacementYear : year - 1
    const batteryFactor = input.bessActive ? Math.max(eol / 100, 1 - annualBatteryLossPercent * yearsSinceBattery / 100) : 0
    let benefit = moduleSavings * moduleFactor + (input.bessActive ? input.batterySavings * batteryFactor : 0)
    benefit -= investment.annualMaintenanceCost
    if (input.bessActive && replacementYear === year) benefit -= batteryCost
    if (investment.inverterReplacementYear === year) benefit -= investment.inverterReplacementCost ?? 0
    flows.push(benefit)
  }
  const discount = (investment.annualInterestRate ?? 0) / 100
  return { flows, irr: calculateIRR(flows), npv: calculateNPV(discount, flows), paybackYear: findPaybackYear(flows), batteryCost, annualBatteryCycles, annualBatteryLossPercent, replacementYear }
}
