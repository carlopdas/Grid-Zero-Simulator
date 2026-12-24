export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type TabKey = 'consumption' | 'battery' | 'pv' | 'tariff' | 'simulation' | 'results' | 'economic' | 'report'

export interface LoadProfileDef { id: string; name: string; hourly: number[] }
export interface WeeklyConsumption {
  profiles: LoadProfileDef[]
  dayAssignment: Record<Weekday, string | null>
  monthlyMode: 'factor' | 'kwh'
  monthlyFactor: number[]
  monthlyKwh: number[]
  /** Os kWh dos 12 meses foram informados (digitados, "Distribuir igual" ou meses medidos de projeto antigo).
   * false: foram só copiados do perfil na troca para kWh. Sem o campo (projetos salvos antes do item 6),
   * os kWh guardados valem como informados. */
  monthlyKwhInformed?: boolean
}

export interface ConsumptionProfile {
  mode: 'daily' | 'hourly' | 'monthly' | 'monthly-detailed'
  type: 'comercial' | 'industrial' | 'residencial' | 'personalizado'
  dailyConsumption: number
  weeklyConsumption: number
  monthlyConsumption: number
  annualConsumption: number
  hourlyProfile: number[]
  monthlyProfile: number[] // 12 values, one per month
  weekly?: WeeklyConsumption
}

export interface IrradianceData {
  mode: 'annual' | 'monthly'
  annualAverage: number
  monthlyValues: number[] // kWh/m²/dia for each month
}

// Default monthly irradiance values for Brazil (typical values)
export const DEFAULT_MONTHLY_IRRADIANCE = [5.8, 5.6, 5.4, 5.0, 4.6, 4.4, 4.5, 4.9, 5.2, 5.5, 5.7, 5.9]

export interface GenerationData {
  mode: 'synthetic' | 'manual'
  seasonalityMode: 'auto' | 'manual-monthly' // New: how to apply seasonality
  hourlyGeneration: number[]
  monthlyHourlyProfiles?: number[][] // 12 arrays of 24 hours for manual monthly mode
  installedPower: number
  performanceRatio: number
  irradiance: IrradianceData
  annualGeneration: number
  monthlyAverage: number
  monthlyGeneration: number[] // 12 values - one per month
  inputMode?: 'calculated' | 'manual' | 'imported'
  lossMode?: 'pr' | 'detailed'
  losses?: { temperature: number; soiling: number; dcCabling: number; acCabling: number; inverter: number; mismatch: number; shading: number; availability: number }
  manualMode?: 'monthly' | 'daily'
  manualMonthlyKwh?: number[]
  manualDailyKwh?: number[]
  inverterAcPowerKw?: number
  moduleDegradationFirstYear?: number
  moduleDegradationAnnual?: number
  /** Latitude do local (graus, sul negativo). Dá a forma da curva do dia (item 11c); sem ela, -15°. */
  latitude?: number
  longitude?: number
  /** Curva importada de um ano inteiro: kWh de cada hora a partir de 1º/1 0 h, 8.760 ou 8.784 valores (item 11c). */
  importedHourlyKwh?: number[]
  /** true quando a curva de um dia (hourlyGeneration) foi importada ou digitada pelo usuário (item 11c). */
  dayCurveFromUser?: boolean
}

export interface BatteryCatalogEntry {
  id: string
  manufacturer: string
  model: string
  chemistry: string | null
  nominalEnergy: number | null
  usableEnergy: number | null
  nominalVoltage: number | null
  chargePower: number | null
  dischargePower: number | null
  cRate: number | null
  efficiency: number | null
  dod: number | null
  cycles: number | null
  warrantyCycles: number | null
  warrantyYears: number | null
  suggestedSoc: number | null
  sourceName: string | null
  sourceUrl: string | null
  unverified: string[]
}

export interface BatterySpec {
  manufacturer: string
  model: string
  chemistry: string
  nominalEnergy: number
  usableEnergy: number
  nominalVoltage: number
  voltageRange: { min: number; max: number }
  nominalChargeCurrent: number
  maxChargeCurrent: number
  nominalDischargeCurrent: number
  maxContinuousDischargeCurrent: number
  pulseDischargeCurrent: number
  maxPower: number
  efficiency: number
  dod: number
  cycles: number
  maxExpansion: number
  communication: string
  operatingTemperature: { min: number; max: number }
}

export type BatteryStrategy = 'auto_optimization' | 'solar_only' | 'arbitrage_only'

export interface BatteryConfig {
  enabled: boolean
  capacity: number
  chargePower: number
  dischargePower: number
  efficiency: number
  initialSoc: number
  minSoc: number
  maxSoc: number
  dod: number
  specs?: BatterySpec
  quantity: number
  // Arbitrage settings
  arbitrageEnabled: boolean
  arbitrageMinSoc: number // reserva de emergência (%): com a arbitragem ligada, a bateria não descarrega abaixo dela (item 11e)
  arbitrageStrategy: BatteryStrategy // New: clearer strategy selection
  arbitrageDailyLimit: number // 0 = no limit, max kWh to buy from grid per day
  // Configurable charge/discharge windows
  chargeWindowStart: number // Hour to start charging from grid (e.g., 21.5 = 21:30)
  chargeWindowEnd: number // Hour to stop charging from grid (e.g., 17.5 = 17:30 next day)
  // Não entram mais no cálculo (item 11d): a descarga segue a ponta da tarifa. Ficam para abrir projetos salvos.
  dischargeWindowStart: number
  dischargeWindowEnd: number
  targetSocAtPeakStart: number // Target SOC (%) at the start of discharge window (default 95)
  // Investment for marginal analysis
  costPerKwh: number // R$/kWh - cost of battery capacity for ROI calculation
  socMode?: 'auto' | 'manual'
  catalogId?: string | null
  cRate?: number // dado do fabricante: só confere as potências de carga e descarga (aviso), não as limita
  warrantyYears?: number // dado do fabricante, só para registro: a troca segue os ciclos e o modo de troca
  warrantedCycles?: number
  endOfLifeCapacity?: number
  replacementMode?: 'cycles' | 'fixed'
  allowChargeOutsideWindow?: boolean
  // Item 11e, desligada por padrão: sem compra da rede, nos dias com ponta a bateria só descarrega na ponta (M2).
  solarForPeak?: boolean
}

// Regra de acionamento do gerador (item 3 do plano): só no horário de ponta, ou em qualquer hora em que falte energia.
export type GeneratorDispatchMode = 'peak' | 'any_deficit'

export interface GeneratorConfig {
  enabled: boolean
  nominalPower: number
  // Campos do item 3 do plano (23/12/2026). Opcionais para os projetos salvos antes: sem eles, o motor usa
  // GENERATOR_DEFAULTS de lib/generator.ts. Modelo em docs/engineering/modelo-gerador.md.
  dispatchMode?: GeneratorDispatchMode
  minLoadPercent?: number // potência mínima de operação, % da nominal
  fuelPricePerLiter?: number // R$/L
  fuelInterceptLPerHKw?: number // curva de consumo: L/h por kW nominal com o gerador ligado
  fuelSlopeLPerKwh?: number // curva de consumo: L por kWh entregue
}

export type GDType = 'GD1' | 'GD2' | 'GD3'
// Operação com a rede (item 5): Grid Zero não injeta (a sobra é cortada); com injeção, a sobra vira crédito
// no Sistema de Compensação (Lei 14.300/2022).
export type GridMode = 'zero-export' | 'net-metering'

export interface TariffConfig {
  enabled: boolean
  // energyRate, te e tusd não entram no cálculo (item 11d): ficam para abrir projetos salvos. A energia usa
  // peakRate e offPeakRate, e o crédito de um posto no outro usa tePeak e teOffPeak.
  energyRate: number
  te: number
  tusd: number
  peakRate: number // R$/kWh na ponta (TE + TUSD + encargos)
  offPeakRate: number // R$/kWh fora ponta
  contractedDemand: number // kW de demanda contratada
  demandRate: number // R$/kW - tarifa de demanda
  peakHours: { start: number; end: number } // Now supports half-hour (e.g., 17.5 = 17:30)
  // Consumo por posto da fatura: só para conferir a carga simulada na aba Tarifa (item 11d), não muda a simulação
  monthlyPeakConsumption: number // kWh/mes consumidos na ponta
  monthlyOffPeakConsumption: number // kWh/mes consumidos fora ponta
  // Fatura atual (teto de economia)
  currentMonthlyBill: number // R$/mes - valor da ultima conta
  minimumMonthlyBillCost?: number
  calculateWithTaxes?: boolean
  icmsPercent?: number
  pisPercent?: number
  cofinsPercent?: number
  // Lei 14.300/2022
  gridMode?: GridMode // padrão 'zero-export'
  gdType: GDType
  accessRequestDate?: string // ISO date string
  compensationFactor?: number // não é mais usado (item 5): o Fio B sai de fioBSharePercent ou da tabela da Lei 14.300
  fioBSharePercent?: number | null // % da TUSD Fio B paga sobre a energia compensada; vazio = tabela da lei pelo tipo de GD e ano
  tePeak?: number // TE ponta (R$/kWh), para usar crédito de um posto no outro (art. 12, § 3º)
  teOffPeak?: number // TE fora ponta (R$/kWh)
  businessDaysMode?: 'calendar' | 'fixed'
  businessDaysPerMonth?: number
  referenceYear?: number
  holidays?: string[]
  /** Não é mais lido (item 11b): a terça de Carnaval, a Sexta-feira da Paixão e o Corpus Christi ficam sempre fora da ponta, como manda a ANEEL. Fica só para abrir projetos antigos. */
  includeMovableHolidays?: boolean
  cipMonthly?: number
  otherFixedMonthly?: number
  fioBRate?: number // TUSD Fio B fora ponta (R$/kWh)
  fioBRatePeak?: number // TUSD Fio B ponta (R$/kWh); vazio = a de fora ponta
  demandTolerancePercent?: number
  demandOverrunMultiplier?: number
  billReferenceMonth?: number | null
}

export type AnalysisMode = 'load-only' | 'pv-only' | 'pv-bess'

export interface SimulationInputs {
  consumption: ConsumptionProfile
  generation: GenerationData
  windowClipping: number
  battery: BatteryConfig
  generator: GeneratorConfig
  tariff: TariffConfig
  analysisMode: AnalysisMode
}

export interface HourlySimulationResult {
  hour: number
  originalGeneration: number
  clippedGeneration: number
  usefulGeneration: number
  load: number
  curtailed: number
  soc: number
  socSolar: number // SOC de origem solar
  socGrid: number // SOC de origem rede (arbitragem)
  batteryCharge: number
  batteryChargeSolar: number // Carga de origem solar
  batteryChargeGrid: number // Carga de origem rede
  batteryDischarge: number
  batteryDischargeSolar: number // Descarga de origem solar
  batteryDischargeGrid: number // Descarga de origem rede (arbitragem)
  generatorOutput: number
  deficit: number
  gridExport: number
  gridImport: number
  isPeakHour: boolean
}

export interface EconomicResults {
  // Daily values (kWh/dia)
  dailyGeneration: number
  dailySolarDirectKwh: number // Energia solar autoconsumida diretamente
  dailyBatterySolarKwh: number // Energia solar descarregada da bateria
  dailyBatteryGridKwh: number // Energia da rede descarregada da bateria (arbitragem)
  dailyArbitrageChargeKwh: number // Energia comprada da rede para arbitragem
  dailyArbitrageDischargeKwh: number // Energia descarregada na ponta (arbitragem)
  
  // Hourly detailed savings (para calculo correto com tarifa horaria)
  solarDirectPeakKwh: number // kWh solar direto na ponta
  solarDirectOffPeakKwh: number // kWh solar direto fora ponta
  batterySolarPeakKwh: number // kWh bateria solar descarregada na ponta
  batterySolarOffPeakKwh: number // kWh bateria solar descarregada fora ponta
  
  // Monthly savings breakdown (R$/mes) - TUDO EM BASE MENSAL
  solarDirectSavings: number // Calculado hora a hora com tarifa do horario
  batterySolarSavings: number // Calculado hora a hora com tarifa do horario
  peakShavingSavings: number // (reducao_demanda_kW) x (tarifa_demanda_R$_kW)
  arbitrageBenefit: number // Descarga_Ponta × Tarifa_Ponta × 30
  arbitrageCost: number // Compra_FP × Tarifa_FP × 30
  arbitrageNetSavings: number // Eco_Arbitragem = Beneficio - Custo
  
  // Totals BEFORE cap
  grossMonthlySavings: number // Soma bruta de todos componentes
  
  // Totals AFTER cap (economia real)
  monthlySavings: number // min(grossMonthlySavings, fatura * 0.95)
  annualSavings: number
  annualSolarSavings?: number
  annualBatterySavings?: number
  dailySavings: number
  
  // Cap info
  currentMonthlyBill: number // Fatura informada pelo usuario
  savingsCapApplied: boolean // true se a trava foi aplicada
  savingsCapCut?: number
  savingsCapPercent: number // % da fatura que a economia representa
  
  // Demand reduction (peak shaving)
  originalPeakDemandKw: number // Demanda maxima original
  reducedPeakDemandKw: number // Demanda maxima com bateria
  demandReductionKw: number // Reducao de demanda
  
  // Investment metrics
  paybackYears: number
  paybackDiscounted: number
  roi: number
  lcoe: number
  irr: number
  npv: number
  
  // Horário de ponta no ano (item 7 do plano): só existe com a tarifa ligada.
  peakLoadKwh: number // kWh/ano de consumo no horário de ponta
  peakDeficitKwh: number // kWh/ano tirados da rede no horário de ponta
  peakCoveragePercent: number // % do consumo na ponta atendido sem a rede (sol, bateria e gerador)
  
  // Legacy (keep for compatibility)
  gridEnergySaved: number
  generatorEnergySavings?: number // R$/mês de energia da rede que o gerador evitou (ajustado como as outras parcelas)
  generatorFuelCostMonthly?: number // R$/mês de diesel (o resultado anual tem generatorFuelCost, em R$/ano)
  compensationSavings?: number // R$/mês de consumo abatido por créditos de energia injetada (ajustado como as outras parcelas)
  fioBCostMonthly?: number // R$/mês de TUSD Fio B sobre a energia compensada (entra subtraindo)
}

export interface InvestmentConfig {
  totalInvestment: number
  annualMaintenanceCost: number
  annualInterestRate: number
  systemLifespan: number
  tariffInflation: number
  generalInflation?: number
  batteryReplacementInterval?: number
  inverterReplacementYear?: number
  inverterReplacementCost?: number
}


export interface SimWarning { id: string; severity: 'info' | 'warning' | 'error'; tab: TabKey; field?: string; message: string }
export interface DayInfo { date: string; month: number; weekday: Weekday; isHoliday: boolean; holidayName?: string; isBusinessDay: boolean; operates: boolean }
export interface BillLine { key: 'energyPeak' | 'energyOffPeak' | 'demand' | 'overrun' | 'fioB' | 'taxes' | 'minimum' | 'cip' | 'otherFixed' | 'savingsCap'; label: string; quantity?: number; unit?: string; rate?: number; value: number }
export interface Bill { lines: BillLine[]; total: number }
export interface DayResult { day: DayInfo; hourlyData: HourlySimulationResult[]; startSoc: number; endSoc: number; gridChargeShortfallKwh: number; iterations?: number; stable?: boolean }
export interface MonthAgg {
  month: number; days: number; businessDays: number; load: number; loadPeak: number; loadOffPeak: number
  generationOriginal: number; generationUseful: number; curtailed: number; chargeSolar: number; chargeGrid: number; discharge: number
  importPeak: number; importOffPeak: number; measuredDemandKw: number; measuredDemandNoSystemKw: number
  billBefore: Bill; billAfter: Bill
  billSavings: number // fatura antes − fatura depois (já com a trava de economia)
  generatorKwh: number; generatorFuelLiters: number; generatorFuelCost: number
  savings: number // billSavings − generatorFuelCost
  // Injeção e compensação (item 5); tudo zero em Grid Zero.
  clippingLoss: number // kWh cortados pelo limite do inversor
  exportPeak: number; exportOffPeak: number // kWh injetados na rede
  compensatedPeak: number; compensatedOffPeak: number // kWh de consumo abatidos por créditos
  creditBalanceKwh: number // saldo de créditos no fim do mês no ano típico (kWh, dois postos), com o saldo herdado de anos anteriores
}
export interface ScenarioResult { label: string; annualSavings: number; monthlySavings: number; annualBillBefore: number; annualBillAfter: number; dischargedKwh?: number }
export interface YearResult extends SimulationResults { days: DayResult[]; months: MonthAgg[]; selectedDay: DayResult; warnings: SimWarning[]; cyclesPerDay: number; chargeInputKwh: number; gridChargeShortfallKwh: number; scenarios: { none: ScenarioResult; pvOnly: ScenarioResult; pvBess: ScenarioResult } }

export interface SimulationResults {
  days?: DayResult[]
  months?: MonthAgg[]
  warnings?: SimWarning[]
  cyclesPerDay?: number
  chargeInputKwh?: number
  gridChargeShortfallKwh?: number
  scenarios?: { none: ScenarioResult; pvOnly: ScenarioResult; pvBess: ScenarioResult }
  hourlyData: HourlySimulationResult[]
  totalGenerated: number
  totalConsumed: number
  clippingLoss: number // kWh/ano cortados pelo limite do inversor (antes do despacho)
  solarDirectConsumption: number
  solarBatteryCharge: number
  gridBatteryCharge: number
  batteryLosses: number
  storageVariationKwh: number
  selfConsumption: number

  selfConsumptionPercent: number
  curtailedEnergy: number
  curtailedPercent: number
  storedEnergy: number
  dischargedEnergy: number
  generatorEnergy: number
  generatorFuelLiters?: number // L/ano
  generatorFuelCost?: number // R$/ano
  generatorHours?: number // horas ligado no ano
  generatorStarts?: number // partidas no ano
  generatorNetSavings?: number // R$/ano: economia com o gerador − economia sem ele, no mesmo modo de análise
  energyIndependence: number
  potentialExport: number // sobra solar depois da bateria: cortada em Grid Zero, injetada com injeção
  effectivelyUsed: number
  gridImport: number
  gridExport: number // kWh/ano injetados na rede (zero em Grid Zero)
  gridMode?: GridMode
  compensatedEnergy?: number // kWh/ano de consumo abatidos por créditos
  unusedCreditsKwh?: number // kWh/ano de créditos que sobram (vencem em 60 meses)
  fioBCost?: number // R$/ano de TUSD Fio B sobre a energia compensada
  crossPostoCreditKwh?: number // kWh/ano de consumo abatidos por crédito do outro posto tarifário
  creditFromTe?: boolean // a passagem de crédito entre postos usou as TE informadas
  economic: EconomicResults
}

export const COMMERCIAL_PROFILE = [
  0.2, 0.15, 0.1, 0.1, 0.15, 0.3, 0.5, 0.8, 1.0, 1.0,
  1.0, 0.9, 0.85, 0.9, 1.0, 1.0, 0.95, 0.8, 0.6, 0.4,
  0.35, 0.3, 0.25, 0.22
]

export const INDUSTRIAL_PROFILE = [
  0.6, 0.6, 0.6, 0.6, 0.65, 0.75, 0.9, 1.0, 1.0, 1.0,
  1.0, 0.95, 0.9, 0.95, 1.0, 1.0, 1.0, 0.95, 0.85, 0.75,
  0.7, 0.65, 0.6, 0.6
]

export const RESIDENTIAL_PROFILE = [
  0.3, 0.2, 0.15, 0.15, 0.15, 0.2, 0.4, 0.6, 0.5, 0.4,
  0.35, 0.4, 0.5, 0.45, 0.4, 0.45, 0.55, 0.7, 0.9, 1.0,
  0.95, 0.8, 0.6, 0.4
]

// Dia claro no equinócio a 15° S, pela conta de lib/generation.ts (item 11c, M4): sol das 6 h às 18 h. A curva antiga
// ia das 5 h às 20 h e gerava às 18 h e às 19 h. O motor usa a curva de cada mês pela latitude; esta é só a forma de
// partida da curva de um dia editável.
export const DEFAULT_SOLAR_PROFILE = [
  0, 0, 0, 0, 0, 0, 0.133, 0.387, 0.615, 0.801,
  0.932, 1, 1, 0.932, 0.801, 0.615, 0.387, 0.133, 0, 0,
  0, 0, 0, 0
]

export const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
]

export const SOLAR_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]
