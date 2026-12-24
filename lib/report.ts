import type { AnalysisMode, BatteryConfig, ConsumptionProfile, GenerationData, SimulationResults, TariffConfig } from './grid-zero-types'
import { batteryUsableKwh } from './finance'

// Relatório (item 7 do plano, achado C6). Tudo o que o relatório mostra sai daqui e vem do resultado da
// simulação: nenhum campo fixo ou zerado. Os totais de energia são do ano simulado (kWh/ano).

export interface ReportBattery {
  units: number
  nominalKwh: number // capacidade nominal do banco
  usableKwh: number // entre o SOC máximo e o mínimo efetivo, como no motor (lib/finance.ts)
  dischargePowerKw: number // potência de descarga do banco
  dischargedKwh: number // kWh/ano entregues pela bateria
  equivalentCycles: number | null // ciclos equivalentes no ano = kWh descarregados ÷ capacidade útil (null sem capacidade útil)
}

export interface ReportPeak {
  loadKwh: number // kWh/ano de consumo no horário de ponta
  gridKwh: number // kWh/ano tirados da rede na ponta
  coveragePercent: number // % do consumo na ponta atendido sem a rede
}

// Bateria só entra quando participa da simulação (ligada e modo "Fotovoltaico + BESS"), como no motor.
export function reportBattery(results: SimulationResults, battery: BatteryConfig, analysisMode: AnalysisMode): ReportBattery | null {
  if (!battery.enabled || analysisMode !== 'pv-bess') return null
  const units = Math.max(1, battery.quantity ?? 1)
  const usableKwh = batteryUsableKwh(battery)
  return {
    units,
    nominalKwh: Math.max(0, battery.capacity * units),
    usableKwh,
    dischargePowerKw: Math.max(0, battery.dischargePower * units),
    dischargedKwh: results.dischargedEnergy,
    equivalentCycles: usableKwh > 0 ? results.dischargedEnergy / usableKwh : null,
  }
}

// Ponta só existe com a tarifa ligada e algum consumo no horário de ponta.
export function reportPeak(results: SimulationResults, tariff: TariffConfig): ReportPeak | null {
  const economic = results.economic
  if (!tariff.enabled || !(economic.peakLoadKwh > 0)) return null
  return { loadKwh: economic.peakLoadKwh, gridKwh: economic.peakDeficitKwh, coveragePercent: economic.peakCoveragePercent }
}

export interface ReportInput {
  results: SimulationResults
  consumption: ConsumptionProfile
  generation: GenerationData
  battery: BatteryConfig
  tariff: TariffConfig
  analysisMode: AnalysisMode
  projectName?: string
  issuedAt?: Date
}

// Conteúdo do JSON exportado pelo relatório. As unidades de cada grupo estão em `unidades`.
export function buildReportJson({ results, consumption, generation, battery, tariff, analysisMode, projectName = '', issuedAt = new Date() }: ReportInput) {
  const bank = reportBattery(results, battery, analysisMode)
  const peak = reportPeak(results, tariff)
  return {
    dataEmissao: issuedAt.toLocaleDateString('pt-BR'),
    nomeDoProjeto: projectName,
    modoAnalise: analysisMode,
    unidades: {
      consumo: 'diario em kWh/dia, mensal em kWh/mês, anual em kWh/ano',
      geracao: 'potenciaInstalada em kWp, performanceRatio em %, irradianciaMedia em kWh/m² por dia, geracaoMediaDiaria em kWh/dia (geração do ano simulado ÷ dias)',
      bateria: 'capacidades em kWh, eficiencia e dod em %, potência em kW, energia descarregada em kWh/ano, ciclos por ano',
      resultados: 'energias em kWh/ano, percentuais em %, fioBAnual em R$/ano',
      ponta: 'energias em kWh/ano, cobertura em %',
      economico: 'economiaMensal, economiaDemanda e dieselMensal em R$/mês, economiaAnual em R$/ano, dieselLitrosAno em L/ano',
    },
    consumo: {
      perfil: consumption.type,
      diario: consumption.dailyConsumption,
      mensal: consumption.monthlyConsumption,
      anual: consumption.annualConsumption,
    },
    geracao: {
      potenciaInstalada: generation.installedPower,
      performanceRatio: generation.performanceRatio,
      irradianciaMedia: generation.irradiance.annualAverage,
      geracaoMediaDiaria: results.economic.dailyGeneration,
    },
    bateria: battery.enabled ? {
      capacidade: battery.capacity,
      // Quantidade como no motor: pelo menos 1 unidade.
      quantidade: Math.max(1, battery.quantity ?? 1),
      capacidadeTotal: Math.max(0, battery.capacity) * Math.max(1, battery.quantity ?? 1),
      eficiencia: battery.efficiency,
      dod: battery.dod,
      ...(bank ? {
        capacidadeUtil: bank.usableKwh,
        potenciaDescarga: bank.dischargePowerKw,
        energiaDescarregada: bank.dischargedKwh,
        ciclosEquivalentesAno: bank.equivalentCycles,
      } : { usadaNaSimulacao: false }),
    } : null,
    resultados: {
      energiaGerada: results.totalGenerated,
      energiaConsumida: results.totalConsumed,
      autoconsumo: results.selfConsumptionPercent,
      energiaCortada: results.curtailedEnergy,
      operacaoRede: results.gridMode === 'net-metering' ? 'com injeção' : 'Grid Zero',
      energiaInjetada: results.gridExport,
      energiaCompensada: results.compensatedEnergy ?? 0,
      fioBAnual: results.fioBCost ?? 0,
      corteInversor: results.clippingLoss,
      independenciaEnergetica: results.energyIndependence,
      energiaArmazenada: results.storedEnergy,
      energiaDescarregada: results.dischargedEnergy,
    },
    ponta: peak ? { consumo: peak.loadKwh, daRede: peak.gridKwh, cobertura: peak.coveragePercent } : null,
    economico: tariff.enabled ? {
      economiaMensal: results.economic.monthlySavings,
      economiaAnual: results.economic.annualSavings,
      economiaDemanda: results.economic.peakShavingSavings,
      dieselMensal: results.economic.generatorFuelCostMonthly ?? 0,
      dieselLitrosAno: results.generatorFuelLiters ?? 0,
    } : null,
  }
}
