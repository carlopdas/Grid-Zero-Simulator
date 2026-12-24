import { 
  ConsumptionProfile, 
  GenerationData, 
  BatteryConfig, 
  GeneratorConfig, 
  TariffConfig, 
  AnalysisMode,
  BatteryCatalogEntry,
  InvestmentConfig,
} from './grid-zero-types'
import { legacyGdType } from './bill'
import { fallbackWeekly } from './consumption'

export interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  consumption: ConsumptionProfile
  generation: GenerationData
  battery: BatteryConfig
  generator: GeneratorConfig
  tariff: TariffConfig
  analysisMode: AnalysisMode
  windowClipping: number
  customBatteries?: BatteryCatalogEntry[]
  /** Análise de Investimento (item 8 do plano). Projetos salvos antes não têm o campo: ao abrir, a tela
   * volta aos valores padrão e avisa, em vez de herdar os números do projeto anterior. */
  investment?: InvestmentConfig
}

export const PROJECTS_STORAGE_KEY = 'grid-zero-projects'
const STORAGE_KEY = PROJECTS_STORAGE_KEY

// Valores iniciais da Análise de Investimento (os mesmos da tela antes do item 8).
export const DEFAULT_INVESTMENT: InvestmentConfig = {
  totalInvestment: 0,
  annualMaintenanceCost: 0,
  annualInterestRate: 8,
  systemLifespan: 25,
  tariffInflation: 3,
  generalInflation: 4,
  batteryReplacementInterval: 12,
  inverterReplacementYear: 12,
}

export function withDefaults(project: Project): Project {
  const legacy = project as Project & { consumption?: ConsumptionProfile & { weekly?: ConsumptionProfile['weekly'] }; generation?: GenerationData & { mode?: string } }
  const consumption = legacy.consumption
  const oldHourly = Array.from({ length: 24 }, (_, index) => Number(consumption?.hourlyProfile?.[index] ?? 0))
  // Sem perfis por dia da semana: kWh por mês só se os meses guardados diferem do perfil (item 6, C1).
  const weekly = consumption?.weekly ?? fallbackWeekly({ ...(consumption ?? {}), hourlyProfile: oldHourly } as ConsumptionProfile)
  const generation = legacy.generation
  return {
    ...project,
    customBatteries: project.customBatteries ?? [],
    ...(project.investment ? { investment: { ...DEFAULT_INVESTMENT, ...project.investment } } : {}),
    consumption: {
      ...consumption!,
      hourlyProfile: oldHourly,
      monthlyProfile: Array.from({ length: 12 }, (_, index) => Number(consumption?.monthlyProfile?.[index] ?? 0)),
      weekly,
    },
    generation: {
      ...generation!,
      inputMode: generation?.inputMode ?? (generation?.mode === 'manual' ? 'imported' : 'calculated'),
      lossMode: generation?.lossMode ?? 'pr',
      losses: generation?.losses ?? { temperature: 8, soiling: 2, dcCabling: 1.5, acCabling: 1, inverter: 2, mismatch: 1, shading: 0, availability: 0.5 },
      manualMode: generation?.manualMode ?? 'monthly',
      manualMonthlyKwh: Array.from({ length: 12 }, (_, index) => Number(generation?.manualMonthlyKwh?.[index] ?? generation?.monthlyGeneration?.[index] ?? 0)),
      manualDailyKwh: Array.from({ length: 12 }, (_, index) => Number(generation?.manualDailyKwh?.[index] ?? 0)),
      inverterAcPowerKw: generation?.inverterAcPowerKw ?? 0,
      moduleDegradationFirstYear: generation?.moduleDegradationFirstYear ?? 2,
      moduleDegradationAnnual: generation?.moduleDegradationAnnual ?? 0.5,
    },
    battery: {
      ...project.battery,
      costPerKwh: project.battery?.costPerKwh ?? 1500,
      socMode: project.battery?.socMode ?? 'auto', cRate: project.battery?.cRate ?? 0.5,
      warrantedCycles: project.battery?.warrantedCycles ?? 6000, endOfLifeCapacity: project.battery?.endOfLifeCapacity ?? 70,
      replacementMode: project.battery?.replacementMode ?? 'cycles', allowChargeOutsideWindow: project.battery?.allowChargeOutsideWindow ?? false,
    },
    tariff: {
      ...project.tariff,
      ...legacyGdType(project.tariff), // projetos de antes do item 5 (lib/bill.ts)
      gridMode: project.tariff?.gridMode ?? 'zero-export',
      businessDaysMode: project.tariff?.businessDaysMode ?? 'calendar', businessDaysPerMonth: project.tariff?.businessDaysPerMonth ?? 21,
      referenceYear: project.tariff?.referenceYear ?? new Date().getFullYear(), holidays: project.tariff?.holidays ?? [],
      includeMovableHolidays: project.tariff?.includeMovableHolidays ?? false, cipMonthly: project.tariff?.cipMonthly ?? 0,
      otherFixedMonthly: project.tariff?.otherFixedMonthly ?? 0, fioBRate: project.tariff?.fioBRate ?? 0,
      demandTolerancePercent: project.tariff?.demandTolerancePercent ?? 5, demandOverrunMultiplier: project.tariff?.demandOverrunMultiplier ?? 2,
      billReferenceMonth: project.tariff?.billReferenceMonth ?? null,
    },
  }
}

export function generateProjectId(): string {
  return `proj_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
}

export function getAllProjects(): Project[] {
  if (typeof window === 'undefined') return []
  
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return []
    const projects = JSON.parse(stored) as Project[]
    if (!Array.isArray(projects)) return []
    // Um projeto guardado com defeito não impede de listar os outros (item 8).
    return projects.flatMap((project) => {
      try { return [withDefaults(project)] } catch { return [] }
    })
  } catch {
    return []
  }
}

export function saveProject(project: Project): void {
  if (typeof window === 'undefined') return
  project = withDefaults(project)
  const projects = getAllProjects()
  const existingIndex = projects.findIndex(p => p.id === project.id)
  
  if (existingIndex >= 0) {
    // Regravar mantém a data de criação do projeto (item 8).
    projects[existingIndex] = { ...project, createdAt: projects[existingIndex].createdAt ?? project.createdAt, updatedAt: new Date().toISOString() }
  } else {
    projects.push(project)
  }
  
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
}

export function deleteProject(id: string): void {
  if (typeof window === 'undefined') return
  
  const projects = getAllProjects().filter(p => p.id !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
}

export function getProject(id: string): Project | null {
  const projects = getAllProjects()
  return projects.find(p => p.id === id) || null
}

export function createNewProject(
  name: string,
  consumption: ConsumptionProfile,
  generation: GenerationData,
  battery: BatteryConfig,
  generator: GeneratorConfig,
  tariff: TariffConfig,
  analysisMode: AnalysisMode,
  windowClipping: number,
  investment?: InvestmentConfig
): Project {
  const now = new Date().toISOString()
  return withDefaults({
    id: generateProjectId(),
    name,
    createdAt: now,
    updatedAt: now,
    consumption,
    generation,
    battery,
    generator,
    tariff,
    analysisMode,
    windowClipping,
    ...(investment ? { investment } : {}),
  })
}
