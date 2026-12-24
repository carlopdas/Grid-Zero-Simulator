// Séries do Perfil energético diário (item 12): quais existem no projeto, total do dia de cada uma, visões prontas,
// o modo de áreas empilhadas, o resumo do dia e as preferências salvas no navegador. Tudo aqui é puro, para os
// testes; components/grid-zero/energy-chart.tsx só desenha.
import { ENERGY_SERIES } from './chart-colors'
import type { HourlySimulationResult, SimulationInputs } from './grid-zero-types'

export type EnergySeriesKey =
  | 'load' | 'chargeGrid'
  | 'solarUseful' | 'solarOriginal' | 'curtailed'
  | 'chargeSolar' | 'discharge' | 'soc'
  | 'gridImport' | 'gridExport'
  | 'generator'

export type EnergySeriesGroup = 'Carga' | 'Solar' | 'Bateria' | 'Rede' | 'Gerador'

export interface EnergySeriesDef {
  key: EnergySeriesKey
  label: string
  color: string
  dashed: boolean
  group: EnergySeriesGroup
  /** Valor da hora: kWh (potência média da hora em kW) ou, no SOC, %. */
  value: (row: HourlySimulationResult) => number
}

const def = (key: EnergySeriesKey, series: { label: string; color: string; style: string }, group: EnergySeriesGroup, value: (row: HourlySimulationResult) => number): EnergySeriesDef =>
  ({ key, label: series.label, color: series.color, dashed: series.style === 'dashed', group, value })

/** Ordem dos botões e da legenda, agrupados como a carga, o sol, a bateria, a rede e o gerador. */
export const ENERGY_CHART_SERIES: readonly EnergySeriesDef[] = [
  def('load', ENERGY_SERIES.load, 'Carga', (row) => row.load),
  def('chargeGrid', ENERGY_SERIES.chargeGrid, 'Carga', (row) => row.batteryChargeGrid),
  def('solarUseful', ENERGY_SERIES.solarUseful, 'Solar', (row) => row.usefulGeneration),
  def('solarOriginal', ENERGY_SERIES.solarOriginal, 'Solar', (row) => row.originalGeneration),
  def('curtailed', ENERGY_SERIES.curtailed, 'Solar', (row) => row.curtailed),
  def('chargeSolar', ENERGY_SERIES.chargeSolar, 'Bateria', (row) => row.batteryChargeSolar),
  def('discharge', ENERGY_SERIES.discharge, 'Bateria', (row) => row.batteryDischarge),
  def('soc', ENERGY_SERIES.soc, 'Bateria', (row) => row.soc),
  def('gridImport', ENERGY_SERIES.gridImport, 'Rede', (row) => row.gridImport),
  def('gridExport', ENERGY_SERIES.gridExport, 'Rede', (row) => row.gridExport),
  def('generator', ENERGY_SERIES.generator, 'Gerador', (row) => row.generatorOutput),
]

export const ENERGY_SERIES_GROUPS: readonly EnergySeriesGroup[] = ['Carga', 'Solar', 'Bateria', 'Rede', 'Gerador']

const SERIES_BY_KEY = new Map(ENERGY_CHART_SERIES.map((series) => [series.key, series]))
const ALL_KEYS = ENERGY_CHART_SERIES.map((series) => series.key)

export function seriesDef(key: EnergySeriesKey): EnergySeriesDef {
  return SERIES_BY_KEY.get(key) as EnergySeriesDef
}

export function isEnergySeriesKey(value: unknown): value is EnergySeriesKey {
  return typeof value === 'string' && SERIES_BY_KEY.has(value as EnergySeriesKey)
}

/** Põe as chaves na ordem dos botões e tira as repetidas. */
export function orderSeries(keys: readonly EnergySeriesKey[]): EnergySeriesKey[] {
  const wanted = new Set(keys)
  return ALL_KEYS.filter((key) => wanted.has(key))
}

// O que o projeto tem: sem bateria, sem gerador ou sem sol, os botões dessas séries (sempre zero) não aparecem.
export interface SeriesAvailability {
  solar: boolean
  battery: boolean
  /** A bateria compra da rede (arbitragem com estratégia que não é só solar). */
  gridCharging: boolean
  /** A bateria carrega com o sol (estratégia que não é só arbitragem). */
  solarCharging: boolean
  generator: boolean
  /** Modo com injeção na rede: a sobra vai para a rede e não há corte. */
  injection: boolean
}

export function availabilityFromInputs(inputs: Pick<SimulationInputs, 'analysisMode' | 'battery' | 'generator' | 'tariff'>): SeriesAvailability {
  // As mesmas regras do motor (lib/year-simulation.ts): sem tarifa não há arbitragem; no modo só carga não há sol,
  // bateria nem gerador.
  const battery = inputs.battery.enabled && inputs.analysisMode === 'pv-bess'
  const arbitrage = battery && inputs.battery.arbitrageEnabled && inputs.tariff.enabled
  const solar = inputs.analysisMode !== 'load-only'
  return {
    solar,
    battery,
    gridCharging: arbitrage && inputs.battery.arbitrageStrategy !== 'solar_only',
    solarCharging: battery && solar && !(arbitrage && inputs.battery.arbitrageStrategy === 'arbitrage_only'),
    generator: inputs.generator.enabled && inputs.analysisMode !== 'load-only',
    injection: inputs.tariff.gridMode === 'net-metering',
  }
}

/** Sem as entradas do projeto, decide pelo que aparece nas horas do dia. */
export function availabilityFromRows(rows: readonly HourlySimulationResult[]): SeriesAvailability {
  const any = (pick: (row: HourlySimulationResult) => number) => rows.some((row) => pick(row) > 0)
  const battery = any((row) => row.soc) || any((row) => row.batteryCharge) || any((row) => row.batteryDischarge)
  return {
    solar: any((row) => row.originalGeneration),
    battery,
    gridCharging: any((row) => row.batteryChargeGrid),
    solarCharging: any((row) => row.batteryChargeSolar),
    generator: any((row) => row.generatorOutput),
    injection: any((row) => row.gridExport),
  }
}

/**
 * Botões do projeto: os que as entradas prometem e, junto, os de qualquer série com energia no dia mostrado. Assim um
 * dia vindo de uma simulação anterior (as entradas mudaram e a nova ainda não terminou) não esconde energia.
 */
export function projectSeries(inputs: Pick<SimulationInputs, 'analysisMode' | 'battery' | 'generator' | 'tariff'> | undefined, rows: readonly HourlySimulationResult[]): EnergySeriesKey[] {
  if (!inputs) return availableSeries(availabilityFromRows(rows))
  // Junta só as séries que têm energia no dia; as regras pelas horas do dia acenderiam, por exemplo, o corte zerado
  // num dia sem injeção de um projeto com injeção.
  const withEnergy = ALL_KEYS.filter((key) => rows.some((row) => Math.abs(seriesDef(key).value(row)) > 0))
  return orderSeries([...availableSeries(availabilityFromInputs(inputs)), ...withEnergy])
}

export function availableSeries(availability: SeriesAvailability): EnergySeriesKey[] {
  return ALL_KEYS.filter((key) => {
    switch (key) {
      case 'load':
      case 'gridImport':
        return true
      case 'solarUseful':
      case 'solarOriginal':
        return availability.solar
      case 'curtailed':
        return availability.solar && !availability.injection
      case 'gridExport':
        return availability.solar && availability.injection
      case 'chargeGrid':
        return availability.battery && availability.gridCharging
      case 'chargeSolar':
        return availability.battery && availability.solarCharging
      case 'discharge':
      case 'soc':
        return availability.battery
      case 'generator':
        return availability.generator
    }
  })
}

// Visões prontas. Escolher uma só preenche os botões; mexer num botão vira "Personalizada".
export type EnergyChartView = 'client' | 'battery' | 'solar' | 'grid' | 'all'
export type EnergyChartViewChoice = EnergyChartView | 'custom'

export const ENERGY_CHART_VIEWS: readonly { id: EnergyChartView; label: string; keys: readonly EnergySeriesKey[] }[] = [
  // O que atende a carga do cliente: sol, bateria, gerador e rede. Em áreas empilhadas, a pilha chega à carga.
  { id: 'client', label: 'Visão do cliente', keys: ['load', 'gridImport', 'solarUseful', 'discharge', 'generator'] },
  { id: 'battery', label: 'Bateria', keys: ['chargeGrid', 'chargeSolar', 'discharge', 'soc'] },
  { id: 'solar', label: 'Solar', keys: ['solarOriginal', 'solarUseful', 'curtailed', 'gridExport'] },
  { id: 'grid', label: 'Rede', keys: ['gridImport', 'gridExport'] },
  { id: 'all', label: 'Tudo', keys: ALL_KEYS },
]

export function isEnergyChartView(value: unknown): value is EnergyChartView {
  return ENERGY_CHART_VIEWS.some((view) => view.id === value)
}

export function keysForView(view: EnergyChartView, available: readonly EnergySeriesKey[]): EnergySeriesKey[] {
  const keys = new Set(ENERGY_CHART_VIEWS.find((item) => item.id === view)?.keys ?? [])
  return available.filter((key) => keys.has(key))
}

export type EnergyChartMode = 'lines' | 'areas'

export interface EnergyChartPrefs {
  view: EnergyChartViewChoice
  /** Séries escolhidas à mão; vale quando a visão é "Personalizada". */
  visible: EnergySeriesKey[]
  mode: EnergyChartMode
}

export const ENERGY_CHART_PREFS_KEY = 'gridzero:ui:energy-chart'
export const DEFAULT_ENERGY_CHART_PREFS: EnergyChartPrefs = { view: 'client', visible: [], mode: 'lines' }

/** Lê as preferências salvas. Qualquer coisa estranha volta ao padrão, campo por campo. */
export function parseEnergyChartPrefs(raw: string | null): EnergyChartPrefs {
  if (!raw) return DEFAULT_ENERGY_CHART_PREFS
  let data: unknown
  try { data = JSON.parse(raw) } catch { return DEFAULT_ENERGY_CHART_PREFS }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return DEFAULT_ENERGY_CHART_PREFS
  const record = data as Record<string, unknown>
  const visible = Array.isArray(record.visible) ? orderSeries(record.visible.filter(isEnergySeriesKey)) : []
  const view: EnergyChartViewChoice = record.view === 'custom' || isEnergyChartView(record.view) ? record.view : DEFAULT_ENERGY_CHART_PREFS.view
  const mode: EnergyChartMode = record.mode === 'areas' ? 'areas' : 'lines'
  return { view, visible, mode }
}

export function serializeEnergyChartPrefs(prefs: EnergyChartPrefs): string {
  return JSON.stringify({ view: prefs.view, visible: orderSeries(prefs.visible), mode: prefs.mode })
}

/**
 * Visão que vale neste projeto. As preferências valem para todos os projetos: uma visão salva que aqui não tem série
 * (Bateria num projeto sem bateria), ou uma escolha à mão só com séries que o projeto não tem, volta para a Visão do
 * cliente. Uma escolha à mão vazia (o usuário desligou tudo) continua vazia.
 */
export function effectivePrefs(prefs: EnergyChartPrefs, available: readonly EnergySeriesKey[]): EnergyChartPrefs {
  if (prefs.view !== 'custom') return keysForView(prefs.view, available).length > 0 ? prefs : { ...prefs, view: 'client' }
  const wanted = new Set(prefs.visible)
  if (prefs.visible.length > 0 && !available.some((key) => wanted.has(key))) return { ...prefs, view: 'client' }
  return prefs
}

/** Séries que aparecem: as da visão pronta, ou as escolhidas à mão, sempre só entre as que o projeto tem. */
export function visibleSeries(prefs: EnergyChartPrefs, available: readonly EnergySeriesKey[]): EnergySeriesKey[] {
  const effective = effectivePrefs(prefs, available)
  if (effective.view !== 'custom') return keysForView(effective.view, available)
  const wanted = new Set(effective.visible)
  return available.filter((key) => wanted.has(key))
}

export function toggleSeries(prefs: EnergyChartPrefs, available: readonly EnergySeriesKey[], key: EnergySeriesKey): EnergyChartPrefs {
  const current = visibleSeries(prefs, available)
  const visible = current.includes(key) ? current.filter((item) => item !== key) : orderSeries([...current, key])
  return { ...prefs, view: 'custom', visible }
}

export function isolateSeries(prefs: EnergyChartPrefs, key: EnergySeriesKey): EnergyChartPrefs {
  return { ...prefs, view: 'custom', visible: [key] }
}

export function chooseView(prefs: EnergyChartPrefs, available: readonly EnergySeriesKey[], view: EnergyChartView): EnergyChartPrefs {
  return { ...prefs, view, visible: keysForView(view, available) }
}

// Totais do dia: os mesmos valores das colunas da tabela da Simulação, somados hora a hora (passo de 1 h, kW = kWh).
export type EnergyTotals = Record<Exclude<EnergySeriesKey, 'soc'>, number>

export function dayTotals(rows: readonly HourlySimulationResult[]): EnergyTotals {
  const totals = {} as EnergyTotals
  for (const series of ENERGY_CHART_SERIES) {
    if (series.key === 'soc') continue
    totals[series.key] = rows.reduce((sum, row) => sum + series.value(row), 0)
  }
  return totals
}

export function socRange(rows: readonly HourlySimulationResult[]): { min: number; max: number } | null {
  if (rows.length === 0) return null
  const values = rows.map((row) => row.soc)
  return { min: Math.min(...values), max: Math.max(...values) }
}

/** Linhas do gráfico. gridToLoad é a parte da importação que vai para a carga (o resto carrega a bateria). */
export interface EnergyChartRow extends Record<EnergySeriesKey, number> {
  hora: string
  hour: number
  isPeakHour: boolean
  gridToLoad: number
}

export function chartRows(rows: readonly HourlySimulationResult[]): EnergyChartRow[] {
  return rows.map((row) => {
    const values = {} as Record<EnergySeriesKey, number>
    for (const series of ENERGY_CHART_SERIES) values[series.key] = series.value(row)
    return {
      ...values,
      hora: `${String(row.hour).padStart(2, '0')}:00`,
      hour: row.hour,
      isPeakHour: row.isPeakHour,
      gridToLoad: Math.max(0, row.gridImport - row.batteryChargeGrid),
    }
  })
}

export interface StackLayer { dataKey: keyof EnergyChartRow; series: EnergySeriesKey; label: string }

/** Séries que atendem a carga do cliente; nas áreas empilhadas, todas juntas chegam à linha da carga. */
export const LOAD_SOURCES: readonly Exclude<EnergySeriesKey, 'soc'>[] = ['solarUseful', 'discharge', 'generator', 'gridImport']

/**
 * Camadas das áreas empilhadas, de baixo para cima: sol, bateria, gerador e rede. Com o botão da carga da bateria pela
 * rede desligado, a rede entra inteira numa camada só (a área tem o mesmo total do botão) e o topo da pilha passa da
 * linha da carga exatamente pelo que foi para a bateria. Com ele ligado, a rede se divide em "para a carga" e, por
 * cima, "para a bateria". Em ambos os casos, com todas as fontes ligadas, o topo é a carga + a carga da bateria pela
 * rede, e a linha da carga do cliente fica por cima para comparar.
 */
export function stackLayers(visible: readonly EnergySeriesKey[]): StackLayer[] {
  const shown = new Set(visible)
  const layers: StackLayer[] = []
  for (const key of ['solarUseful', 'discharge', 'generator'] as const) {
    if (shown.has(key)) layers.push({ dataKey: key, series: key, label: seriesDef(key).label })
  }
  const split = shown.has('chargeGrid')
  if (shown.has('gridImport')) {
    layers.push(split
      ? { dataKey: 'gridToLoad', series: 'gridImport', label: 'Importação da rede (para a carga)' }
      : { dataKey: 'gridImport', series: 'gridImport', label: seriesDef('gridImport').label })
  }
  if (split) layers.push({ dataKey: 'chargeGrid', series: 'chargeGrid', label: seriesDef('chargeGrid').label })
  return layers
}

/** Séries que viram camada da pilha (as outras ficam em linha ou barra). */
export const STACKED_SERIES: readonly EnergySeriesKey[] = [...LOAD_SOURCES, 'chargeGrid']

export interface DaySummary {
  /** (solar útil + carga solar da bateria) ÷ solar original. */
  selfConsumptionPct: number | null
  loadFromSolarPct: number | null
  loadFromBatteryPct: number | null
  /** kWh que a bateria entregou nas horas de ponta. */
  peakDischargeKwh: number | null
  /** Sobra do sol ÷ solar original: corte no Grid Zero, injeção no modo com injeção. */
  surplusPct: number | null
  surplusLabel: 'Sobra cortada' | 'Injeção na rede'
}

export function daySummary(rows: readonly HourlySimulationResult[], availability: SeriesAvailability): DaySummary {
  const totals = dayTotals(rows)
  const ratio = (part: number, whole: number) => whole > 0 ? part / whole * 100 : null
  const solar = availability.solar && totals.solarOriginal > 0
  return {
    selfConsumptionPct: solar ? ratio(totals.solarUseful + totals.chargeSolar, totals.solarOriginal) : null,
    loadFromSolarPct: availability.solar ? ratio(totals.solarUseful, totals.load) : null,
    loadFromBatteryPct: availability.battery ? ratio(totals.discharge, totals.load) : null,
    peakDischargeKwh: availability.battery ? rows.reduce((sum, row) => sum + (row.isPeakHour ? row.batteryDischarge : 0), 0) : null,
    surplusPct: solar ? ratio(availability.injection ? totals.gridExport : totals.curtailed, totals.solarOriginal) : null,
    surplusLabel: availability.injection ? 'Injeção na rede' : 'Sobra cortada',
  }
}
