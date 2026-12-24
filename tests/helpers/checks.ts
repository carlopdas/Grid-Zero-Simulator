import type { HourlySimulationResult, SimulationInputs, YearResult } from '../../lib/grid-zero-types'
import { simulateYear } from '../../lib/year-simulation'
import { resolveGenerator } from '../../lib/generator'
import { makeInputs, REFERENCE_YEAR, scenario } from './fixtures'

// Tolerância de energia por hora: 0,001 kWh (critério de aceitação do plano, item 0).
export const KWH_TOL = 1e-3

const cache = new Map<string, { inputs: SimulationInputs; result: YearResult }>()

export function runScenario(id: string): { inputs: SimulationInputs; result: YearResult } {
  const hit = cache.get(id)
  if (hit) return hit
  const inputs = makeInputs(scenario(id).options)
  const entry = { inputs, result: simulateYear(inputs, REFERENCE_YEAR, true) }
  cache.set(id, entry)
  return entry
}

export function rows(result: YearResult): HourlySimulationResult[] {
  return result.days.flatMap((d) => d.hourlyData)
}

export function sum(list: HourlySimulationResult[], pick: (r: HourlySimulationResult) => number): number {
  return list.reduce((s, r) => s + pick(r), 0)
}

export function bessActive(inputs: SimulationInputs): boolean {
  return inputs.battery.enabled && inputs.analysisMode === 'pv-bess'
}

export function usableBounds(inputs: SimulationInputs) {
  const b = inputs.battery
  const capacity = b.capacity * (b.quantity ?? 1)
  // A reserva da arbitragem só vale com a arbitragem ligada (item 11e); conta própria, sem usar lib/finance.ts.
  const minSoc = Math.max(b.minSoc, 100 - b.dod, b.arbitrageEnabled ? b.arbitrageMinSoc : 0)
  return { capacity, minSoc, maxSoc: b.maxSoc, eta: Math.sqrt(b.efficiency / 100) }
}

export interface InvariantReport {
  maxSolarBalanceErr: number // geração após o inversor = útil + carga solar + corte + injeção (item 5, A3)
  exportInGridZero: number // horas com injeção em Grid Zero
  curtailWithInjection: number // horas com corte (além do inversor) no modo com injeção
  maxLoadBalanceErr: number // carga = útil + descarga + gerador + (importação − carga pela rede)
  maxStoredLedgerErr: number // energia armazenada hora a hora vs SOC informado
  socOutOfRange: number
  chargeOverPower: number
  dischargeOverPower: number
  generatorOverPower: number
  generatorBelowMin: number // horas com o gerador ligado abaixo da potência mínima
  generatorOutsideRule: number // horas com o gerador ligado fora da ponta no modo "só na ponta"
  negativeValues: number
  maxDayContinuityErr: number
}

export function checkInvariants(result: YearResult, inputs: SimulationInputs): InvariantReport {
  const b = inputs.battery
  const { capacity, minSoc, maxSoc, eta } = usableBounds(inputs)
  const active = bessActive(inputs)
  const g = resolveGenerator(inputs.generator)
  const injection = inputs.tariff.gridMode === 'net-metering'
  const rep: InvariantReport = { maxSolarBalanceErr: 0, exportInGridZero: 0, curtailWithInjection: 0, maxLoadBalanceErr: 0, maxStoredLedgerErr: 0, socOutOfRange: 0, chargeOverPower: 0, dischargeOverPower: 0, generatorOverPower: 0, generatorBelowMin: 0, generatorOutsideRule: 0, negativeValues: 0, maxDayContinuityErr: 0 }
  const keys: (keyof HourlySimulationResult)[] = ['originalGeneration', 'clippedGeneration', 'usefulGeneration', 'load', 'curtailed', 'batteryChargeSolar', 'batteryChargeGrid', 'batteryDischarge', 'generatorOutput', 'gridImport', 'gridExport']
  result.days.forEach((day, i) => {
    if (active && i > 0) rep.maxDayContinuityErr = Math.max(rep.maxDayContinuityErr, Math.abs(day.startSoc - result.days[i - 1].endSoc))
    let stored = (day.startSoc / 100) * capacity
    for (const r of day.hourlyData) {
      // A parte cortada pelo inversor (original − após o inversor) é conferida em grid-injection.test.ts.
      rep.maxSolarBalanceErr = Math.max(rep.maxSolarBalanceErr, Math.abs(r.clippedGeneration - (r.usefulGeneration + r.batteryChargeSolar + r.curtailed + r.gridExport)))
      if (!injection && r.gridExport > 1e-9) rep.exportInGridZero++
      if (injection && r.curtailed > 1e-9) rep.curtailWithInjection++
      rep.maxLoadBalanceErr = Math.max(rep.maxLoadBalanceErr, Math.abs(r.load - (r.usefulGeneration + r.batteryDischarge + r.generatorOutput + (r.gridImport - r.batteryChargeGrid))))
      for (const k of keys) if ((r[k] as number) < -1e-9) rep.negativeValues++
      if (r.batteryChargeSolar + r.batteryChargeGrid > b.chargePower * b.quantity + 1e-9) rep.chargeOverPower++
      if (r.batteryDischarge > b.dischargePower * b.quantity + 1e-9) rep.dischargeOverPower++
      if (inputs.generator.enabled && r.generatorOutput > inputs.generator.nominalPower + 1e-9) rep.generatorOverPower++
      if (r.generatorOutput > 0 && r.generatorOutput < g.nominalPower * g.minLoadPercent / 100 - 1e-9) rep.generatorBelowMin++
      if (r.generatorOutput > 0 && g.dispatchMode !== 'any_deficit' && !r.isPeakHour) rep.generatorOutsideRule++
      if (active) {
        stored += (r.batteryChargeSolar + r.batteryChargeGrid) * eta - r.batteryDischarge / eta
        rep.maxStoredLedgerErr = Math.max(rep.maxStoredLedgerErr, Math.abs(stored - (r.soc / 100) * capacity))
        if (r.soc < minSoc - 1e-6 || r.soc > maxSoc + 1e-6) rep.socOutOfRange++
        if (stored < (minSoc / 100) * capacity - 1e-6 || stored > (maxSoc / 100) * capacity + 1e-6) rep.socOutOfRange++
      }
    }
  })
  return rep
}
