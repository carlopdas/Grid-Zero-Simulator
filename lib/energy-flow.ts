// Fluxo de energia (item 10 do plano, 24/12/2026). Diz de onde vem a energia (sol, rede, gerador e a energia que
// já estava guardada na bateria) e para onde vai (carga, bateria, injeção, sobra cortada, corte do inversor, perdas
// da bateria e a energia que fica guardada), em kWh, para um dia ou para o ano. Lê só os resultados do motor.
//
// Balanço: entradas = saídas. A bateria fecha pela energia guardada no início e no fim do período:
// carga da bateria + guardada no início = descarga + perdas + guardada no fim.
import type { AnalysisMode, BatteryConfig, DayResult, HourlySimulationResult } from './grid-zero-types'

export type FlowNodeId =
  | 'solar' | 'grid' | 'generator' | 'storedBefore'
  | 'battery'
  | 'load' | 'export' | 'curtailment' | 'clipping' | 'losses' | 'storedAfter'

export const FLOW_ENTRY_NODES: readonly FlowNodeId[] = ['solar', 'grid', 'generator', 'storedBefore']
export const FLOW_EXIT_NODES: readonly FlowNodeId[] = ['load', 'export', 'curtailment', 'clipping', 'losses', 'storedAfter']

export interface FlowLink { source: FlowNodeId; target: FlowNodeId; value: number }

export interface EnergyFlowSums {
  solarToLoad: number
  solarToBattery: number
  solarToExport: number
  solarToCurtailment: number
  solarToClipping: number
  gridToLoad: number
  gridToBattery: number
  generatorToLoad: number
  batteryToLoad: number
}

export interface EnergyFlowResult {
  sums: EnergyFlowSums
  links: FlowLink[] // todas as ligações, também as de valor zero; a tela esconde as muito pequenas
  storedStartKwh: number
  storedEndKwh: number
  batteryLossesKwh: number // carga + guardada no início − descarga − guardada no fim
  entries: number
  exits: number
  difference: number // entradas − saídas; zero a menos de arredondamento
}

// Capacidade do banco como o motor a usa (year-simulation.ts): capacidade × quantidade, com pelo menos 1 unidade,
// e zero quando a bateria não entra na simulação.
export function batteryBankKwh(battery: BatteryConfig, analysisMode: AnalysisMode): number {
  if (!battery.enabled || analysisMode !== 'pv-bess') return 0
  const quantity = Math.max(1, battery.quantity ?? 1)
  const capacity = (Number.isFinite(battery.capacity) ? battery.capacity : 0) * quantity
  return Math.max(0, capacity)
}

export function sumFlows(rows: HourlySimulationResult[]): EnergyFlowSums {
  const sums: EnergyFlowSums = { solarToLoad: 0, solarToBattery: 0, solarToExport: 0, solarToCurtailment: 0, solarToClipping: 0, gridToLoad: 0, gridToBattery: 0, generatorToLoad: 0, batteryToLoad: 0 }
  for (const row of rows) {
    sums.solarToLoad += row.usefulGeneration
    sums.solarToBattery += row.batteryChargeSolar
    sums.solarToExport += row.gridExport
    sums.solarToCurtailment += row.curtailed
    sums.solarToClipping += Math.max(0, row.originalGeneration - row.clippedGeneration)
    // A importação da hora inclui a carga da bateria pela rede; o resto foi para a carga.
    sums.gridToLoad += Math.max(0, row.gridImport - row.batteryChargeGrid)
    sums.gridToBattery += row.batteryChargeGrid
    sums.generatorToLoad += row.generatorOutput
    sums.batteryToLoad += row.batteryDischarge
  }
  return sums
}

export function energyFlow(rows: HourlySimulationResult[], storedStartKwh: number, storedEndKwh: number): EnergyFlowResult {
  const sums = sumFlows(rows)
  const start = Math.max(0, storedStartKwh)
  const end = Math.max(0, storedEndKwh)
  const change = end - start
  const batteryLossesKwh = sums.solarToBattery + sums.gridToBattery - sums.batteryToLoad - change
  const links: FlowLink[] = [
    { source: 'solar', target: 'load', value: sums.solarToLoad },
    { source: 'solar', target: 'battery', value: sums.solarToBattery },
    { source: 'grid', target: 'load', value: sums.gridToLoad },
    { source: 'grid', target: 'battery', value: sums.gridToBattery },
    { source: 'generator', target: 'load', value: sums.generatorToLoad },
    { source: 'storedBefore', target: 'battery', value: Math.max(0, -change) },
    { source: 'battery', target: 'load', value: sums.batteryToLoad },
    { source: 'solar', target: 'export', value: sums.solarToExport },
    { source: 'solar', target: 'curtailment', value: sums.solarToCurtailment },
    { source: 'solar', target: 'clipping', value: sums.solarToClipping },
    { source: 'battery', target: 'losses', value: Math.max(0, batteryLossesKwh) },
    { source: 'battery', target: 'storedAfter', value: Math.max(0, change) },
  ]
  const entries = links.filter((link) => FLOW_ENTRY_NODES.includes(link.source)).reduce((sum, link) => sum + link.value, 0)
  const exits = links.filter((link) => FLOW_EXIT_NODES.includes(link.target)).reduce((sum, link) => sum + link.value, 0)
  return { sums, links, storedStartKwh: start, storedEndKwh: end, batteryLossesKwh, entries, exits, difference: entries - exits }
}

export function dayEnergyFlow(day: DayResult, bankKwh: number): EnergyFlowResult {
  return energyFlow(day.hourlyData, (day.startSoc / 100) * bankKwh, (day.endSoc / 100) * bankKwh)
}

export function yearEnergyFlow(days: DayResult[], bankKwh: number): EnergyFlowResult {
  if (days.length === 0) return energyFlow([], 0, 0)
  return energyFlow(days.flatMap((day) => day.hourlyData), (days[0].startSoc / 100) * bankKwh, (days[days.length - 1].endSoc / 100) * bankKwh)
}
