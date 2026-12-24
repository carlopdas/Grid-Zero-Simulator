import { z } from 'zod'
import type { AnalysisMode, BatteryCatalogEntry, BatteryConfig, ConsumptionProfile, GenerationData, GeneratorConfig, InvestmentConfig, TariffConfig } from './grid-zero-types'
import { withDefaults, type Project } from './project-storage'
import { simulateYear } from './year-simulation'
import { defaultBattery, defaultGenerator, defaultTariff } from './defaults'

// Arquivo de projeto .gridzero (item 8 do plano, achados C7 e M7). Exportar e importar usam o mesmo formato
// que o salvamento no navegador, com a Análise de Investimento. A importação confere o arquivo antes de
// trocar a tela: se ele não serve, a tela fica como estava e a mensagem diz o que está errado.

export const PROJECT_FILE_VERSION = '3.1'

export interface ProjectState {
  name: string
  consumption: ConsumptionProfile
  generation: GenerationData
  battery: BatteryConfig
  generator: GeneratorConfig
  tariff: TariffConfig
  analysisMode: AnalysisMode
  windowClipping: number
  investment: InvestmentConfig
  customBatteries: BatteryCatalogEntry[]
}

export function buildProjectFile(state: ProjectState, exportedAt = new Date()) {
  return {
    version: PROJECT_FILE_VERSION,
    exportedAt: exportedAt.toISOString(),
    name: state.name || 'Projeto Grid-Zero',
    consumption: state.consumption,
    generation: state.generation,
    battery: state.battery,
    generator: state.generator,
    tariff: state.tariff,
    analysisMode: state.analysisMode,
    windowClipping: state.windowClipping,
    investment: state.investment,
    customBatteries: state.customBatteries,
  }
}

const num = z.number().finite()
const optNum = num.optional()
const optBool = z.boolean().optional()
const numbers = (length: number) => z.array(num).length(length)
const weekday = z.enum(['0', '1', '2', '3', '4', '5', '6'])
const between = (min: number, max: number) => num.min(min).max(max).optional()

// Confere os campos que o motor e as abas leem: tipo certo e, nas listas, o tamanho certo. Um campo que falta
// recebe o padrão (bateria, gerador e tarifa) ou o valor que o projeto antigo trazia; um campo presente com
// tipo errado (null, texto no lugar de número) recusa o arquivo. Campos desconhecidos passam como estão.
const fileSchema = z.object({
  version: z.string().optional(),
  name: z.string().optional(),
  consumption: z.object({
    mode: z.enum(['daily', 'hourly', 'monthly', 'monthly-detailed']).optional(),
    type: z.enum(['comercial', 'industrial', 'residencial', 'personalizado']).optional(),
    dailyConsumption: optNum, weeklyConsumption: optNum, monthlyConsumption: optNum, annualConsumption: optNum,
    hourlyProfile: z.array(num).max(24).optional(),
    monthlyProfile: z.array(num).max(12).optional(),
    weekly: z.object({
      profiles: z.array(z.object({ id: z.string(), name: z.string(), hourly: numbers(24) }).passthrough()).min(1),
      dayAssignment: z.record(weekday, z.string().nullable()),
      monthlyMode: z.enum(['factor', 'kwh']),
      monthlyFactor: numbers(12),
      monthlyKwh: numbers(12),
      monthlyKwhInformed: optBool,
    }).passthrough().optional(),
  }).passthrough(),
  generation: z.object({
    mode: z.enum(['synthetic', 'manual']).optional(),
    seasonalityMode: z.enum(['auto', 'manual-monthly']).optional(),
    installedPower: num,
    performanceRatio: optNum,
    irradiance: z.object({ mode: z.enum(['annual', 'monthly']), annualAverage: num, monthlyValues: numbers(12) }).passthrough(),
    hourlyGeneration: z.array(num).max(24).optional(),
    monthlyHourlyProfiles: z.array(numbers(24)).length(12).optional(),
    // A aba Fotovoltaico lê estes dois sem conferir; o simulador sempre os grava.
    annualGeneration: optNum, monthlyAverage: num,
    monthlyGeneration: numbers(12),
    inputMode: z.enum(['calculated', 'manual', 'imported']).optional(),
    lossMode: z.enum(['pr', 'detailed']).optional(),
    losses: z.object({ temperature: num, soiling: num, dcCabling: num, acCabling: num, inverter: num, mismatch: num, shading: num, availability: num }).passthrough().optional(),
    manualMode: z.enum(['monthly', 'daily']).optional(),
    manualMonthlyKwh: z.array(num).max(12).optional(),
    manualDailyKwh: z.array(num).max(12).optional(),
    inverterAcPowerKw: optNum, moduleDegradationFirstYear: optNum, moduleDegradationAnnual: optNum, latitude: optNum, longitude: optNum,
    // Curva importada de um ano inteiro (item 11c): 8.760 ou 8.784 valores; outro tamanho não é usado como série.
    importedHourlyKwh: z.array(num).max(8784).optional(), dayCurveFromUser: optBool,
  }).passthrough(),
  battery: z.object({
    enabled: optBool, capacity: optNum, chargePower: optNum, dischargePower: optNum, efficiency: optNum, initialSoc: optNum,
    minSoc: optNum, maxSoc: optNum, dod: optNum, quantity: optNum, arbitrageEnabled: optBool, arbitrageMinSoc: optNum,
    arbitrageStrategy: z.enum(['auto_optimization', 'solar_only', 'arbitrage_only']).optional(), arbitrageDailyLimit: optNum,
    chargeWindowStart: optNum, chargeWindowEnd: optNum, dischargeWindowStart: optNum, dischargeWindowEnd: optNum,
    targetSocAtPeakStart: optNum, costPerKwh: optNum, socMode: z.enum(['auto', 'manual']).optional(), catalogId: z.string().nullable().optional(),
    cRate: optNum, warrantyYears: optNum, warrantedCycles: optNum, endOfLifeCapacity: optNum,
    replacementMode: z.enum(['cycles', 'fixed']).optional(), allowChargeOutsideWindow: optBool,
    solarForPeak: optBool,
  }).passthrough().optional(),
  generator: z.object({
    enabled: optBool, nominalPower: optNum, dispatchMode: z.enum(['peak', 'any_deficit']).optional(),
    minLoadPercent: optNum, fuelPricePerLiter: optNum, fuelInterceptLPerHKw: optNum, fuelSlopeLPerKwh: optNum,
  }).passthrough().optional(),
  tariff: z.object({
    enabled: optBool, energyRate: optNum, te: optNum, tusd: optNum, peakRate: optNum, offPeakRate: optNum,
    contractedDemand: optNum, demandRate: optNum, peakHours: z.object({ start: num, end: num }).passthrough().optional(),
    monthlyPeakConsumption: optNum, monthlyOffPeakConsumption: optNum, currentMonthlyBill: optNum, minimumMonthlyBillCost: optNum,
    calculateWithTaxes: optBool, icmsPercent: optNum, pisPercent: optNum, cofinsPercent: optNum,
    gridMode: z.enum(['zero-export', 'net-metering']).optional(), gdType: z.enum(['GD1', 'GD2', 'GD3']).optional(),
    accessRequestDate: z.string().optional(), compensationFactor: optNum, fioBSharePercent: num.nullable().optional(),
    tePeak: optNum, teOffPeak: optNum, businessDaysMode: z.enum(['calendar', 'fixed']).optional(), businessDaysPerMonth: optNum,
    referenceYear: between(1900, 2200), holidays: z.array(z.string()).optional(), includeMovableHolidays: optBool,
    cipMonthly: optNum, otherFixedMonthly: optNum, fioBRate: optNum, fioBRatePeak: optNum,
    demandTolerancePercent: optNum, demandOverrunMultiplier: optNum, billReferenceMonth: num.nullable().optional(),
  }).passthrough().optional(),
  analysisMode: z.enum(['load-only', 'pv-only', 'pv-bess']).optional(),
  windowClipping: optNum,
  // Limites que impedem o fluxo de caixa de rodar por milhares de anos (a tela aceita até 40 e 30).
  investment: z.object({
    totalInvestment: optNum, annualMaintenanceCost: optNum, annualInterestRate: optNum,
    systemLifespan: between(1, 100), tariffInflation: optNum, generalInflation: optNum,
    batteryReplacementInterval: between(0, 100), inverterReplacementYear: between(0, 100), inverterReplacementCost: optNum,
  }).passthrough().optional(),
  customBatteries: z.array(z.unknown()).optional(),
}).passthrough()

const FIELD_NAMES: Record<string, string> = {
  consumption: 'consumo', generation: 'geração', battery: 'bateria', generator: 'gerador', tariff: 'tarifa',
  investment: 'investimento', analysisMode: 'modo de análise', windowClipping: 'limite do inversor (window clipping)', weekly: 'perfis da semana',
  profiles: 'perfis', hourly: 'kW por hora', dayAssignment: 'dias da semana', monthlyFactor: 'fatores dos meses',
  monthlyKwh: 'kWh dos meses', monthlyMode: 'modo dos 12 meses', installedPower: 'potência instalada',
  irradiance: 'irradiância', monthlyGeneration: 'geração dos meses', monthlyAverage: 'média mensal da geração',
  holidays: 'feriados', peakRate: 'tarifa de ponta', offPeakRate: 'tarifa fora de ponta', peakHours: 'horário de ponta', name: 'nome',
  hourlyProfile: 'perfil horário', monthlyProfile: 'consumo dos meses', performanceRatio: 'PR', hourlyGeneration: 'perfil da geração', importedHourlyKwh: 'curva importada do ano',
  capacity: 'capacidade', quantity: 'quantidade', chargePower: 'potência de carga', dischargePower: 'potência de descarga',
  efficiency: 'eficiência', minSoc: 'SOC mínimo', maxSoc: 'SOC máximo', enabled: 'ligado', nominalPower: 'potência nominal',
  totalInvestment: 'investimento total', annualMaintenanceCost: 'manutenção anual', annualInterestRate: 'juros',
  systemLifespan: 'vida útil', tariffInflation: 'reajuste da tarifa', generalInflation: 'inflação', batteryReplacementInterval: 'troca da bateria',
  inverterReplacementYear: 'ano da troca do inversor', inverterReplacementCost: 'custo da troca do inversor', customBatteries: 'baterias personalizadas',
}
const describePath = (path: (string | number)[]) => path.map((part) => typeof part === 'number' ? `${part + 1}º item` : FIELD_NAMES[part] ?? part).join(' › ')

// Sem o modo de operação com a rede: um arquivo de antes do item 5 não tem esse campo, e é a falta dele que faz
// o withDefaults refazer o tipo de GD pelo sentido antigo (lib/bill.ts, legacyGdType).
const { gridMode: _gridMode, ...tariffBase } = defaultTariff
void _gridMode

export type ParsedProjectFile =
  | { ok: true; project: Project; notes: string[] }
  | { ok: false; error: string }

/** Lê um arquivo .gridzero. Bateria, gerador e tarifa que o arquivo não traz (versões antigas), ou campos
 * que faltam neles, ficam com os valores iniciais da tela (lib/defaults.ts); `notes` diz o que faltava. */
export function parseProjectFile(text: string, fileName: string, now = new Date()): ParsedProjectFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'O arquivo não é um projeto do Grid-Zero: o conteúdo não é JSON válido.' }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'O arquivo não é um projeto do Grid-Zero.' }
  const data = raw as Record<string, unknown>
  if (!data.consumption || !data.generation) return { ok: false, error: 'O arquivo não traz o consumo e a geração do projeto.' }
  const checked = fileSchema.safeParse(raw)
  if (!checked.success) {
    const issue = checked.error.issues[0]
    return { ok: false, error: `O arquivo tem um valor que o simulador não aceita em ${describePath(issue.path)}. Nada foi alterado na tela.` }
  }
  const file = checked.data
  const notes: string[] = []
  const missing = (['battery', 'generator', 'tariff'] as const).filter((key) => !file[key])
  if (missing.length) notes.push(`O arquivo não trazia ${missing.map((key) => FIELD_NAMES[key]).join(', ')}: ficaram os valores iniciais do simulador.`)
  if (!file.investment) notes.push('O arquivo não trazia a Análise de Investimento: os campos voltaram aos valores padrão.')
  const stamp = now.toISOString()
  const name = (file.name ?? '').trim() || fileName.replace(/\.(gridzero|json)$/i, '')
  let project: Project
  try {
    project = withDefaults({
      id: `imported-${now.getTime()}`,
      name,
      consumption: file.consumption as unknown as ConsumptionProfile,
      generation: file.generation as unknown as GenerationData,
      battery: { ...defaultBattery, ...(file.battery ?? {}) } as BatteryConfig,
      generator: { ...defaultGenerator, ...(file.generator ?? {}) } as GeneratorConfig,
      tariff: { ...tariffBase, ...(file.tariff ?? {}), peakHours: { ...defaultTariff.peakHours, ...(file.tariff?.peakHours ?? {}) } } as TariffConfig,
      analysisMode: file.analysisMode ?? 'pv-bess',
      windowClipping: file.windowClipping ?? 100,
      customBatteries: (file.customBatteries ?? []) as BatteryCatalogEntry[],
      ...(file.investment ? { investment: file.investment as unknown as InvestmentConfig } : {}),
      createdAt: stamp,
      updatedAt: stamp,
    })
  } catch {
    return { ok: false, error: 'O arquivo tem dados incompletos e não pôde ser aberto. Nada foi alterado na tela.' }
  }
  // Simula uma vez antes de trocar a tela: um arquivo que o motor não consegue simular não entra.
  try {
    const result = simulateYear({ consumption: project.consumption, generation: project.generation, windowClipping: project.windowClipping, battery: project.battery, generator: project.generator, tariff: project.tariff, analysisMode: project.analysisMode }, undefined, false)
    if (![result.totalConsumed, result.totalGenerated, result.gridImport].every(Number.isFinite)) throw new Error('resultado não numérico')
  } catch {
    return { ok: false, error: 'O simulador não conseguiu simular os dados deste arquivo. Nada foi alterado na tela.' }
  }
  return { ok: true, project, notes }
}
