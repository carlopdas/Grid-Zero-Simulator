import { 
  ConsumptionProfile, 
  GenerationData, 
  BatteryConfig, 
  GeneratorConfig, 
  TariffConfig, 
  AnalysisMode,
  BatteryCatalogEntry,
} from './grid-zero-types'
import { legacyGdType } from './bill'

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
}

const STORAGE_KEY = 'grid-zero-projects'

export function withDefaults(project: Project): Project {
  const legacy = project as Project & { consumption?: ConsumptionProfile & { weekly?: ConsumptionProfile['weekly'] }; generation?: GenerationData & { mode?: string } }
  const consumption = legacy.consumption
  const oldHourly = Array.from({ length: 24 }, (_, index) => Number(consumption?.hourlyProfile?.[index] ?? 0))
  const weekly = consumption?.weekly ?? {
    profiles: [{ id: 'default', name: 'Perfil padrão', hourly: oldHourly }],
    dayAssignment: { 0: 'default', 1: 'default', 2: 'default', 3: 'default', 4: 'default', 5: 'default', 6: 'default' },
    monthlyMode: (consumption?.monthlyProfile?.length ? 'kwh' : 'factor') as 'kwh' | 'factor',
    monthlyFactor: Array(12).fill(1),
    monthlyKwh: Array.from({ length: 12 }, (_, index) => Number(consumption?.monthlyProfile?.[index] ?? 0)),
  }
  const generation = legacy.generation
  return {
    ...project,
    customBatteries: project.customBatteries ?? [],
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
    return Array.isArray(projects) ? projects.map(withDefaults) : []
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
    projects[existingIndex] = { ...project, updatedAt: new Date().toISOString() }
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
  windowClipping: number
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
    windowClipping
  })
}
