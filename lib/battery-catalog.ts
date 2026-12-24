import { BatteryCatalogEntry } from './grid-zero-types'

export const PERSONALIZED_BATTERY: BatteryCatalogEntry = {
  id: 'personalizado',
  manufacturer: 'Personalizado',
  model: 'Personalizado',
  chemistry: null,
  nominalEnergy: null,
  usableEnergy: null,
  nominalVoltage: null,
  chargePower: null,
  dischargePower: null,
  cRate: null,
  efficiency: null,
  dod: null,
  cycles: null,
  warrantyCycles: null,
  warrantyYears: null,
  suggestedSoc: null,
  sourceName: null,
  sourceUrl: null,
  unverified: [
    'química', 'tensão nominal', 'capacidade nominal', 'capacidade útil',
    'potência de carga', 'potência de descarga', 'C-rate', 'eficiência',
    'DOD', 'ciclos', 'garantia', 'SOC sugerido',
  ],
}

export const BATTERY_CATALOG: BatteryCatalogEntry[] = [PERSONALIZED_BATTERY]
export const CUSTOM_BATTERIES_STORAGE_KEY = 'gridzero:battery-catalog:custom'

export function readCustomBatteries(): BatteryCatalogEntry[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(CUSTOM_BATTERIES_STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isBatteryCatalogEntry) : []
  } catch {
    return []
  }
}

export function saveCustomBattery(entry: BatteryCatalogEntry): BatteryCatalogEntry[] {
  const entries = [...readCustomBatteries().filter((item) => item.id !== entry.id), entry]
  window.localStorage.setItem(CUSTOM_BATTERIES_STORAGE_KEY, JSON.stringify(entries))
  window.dispatchEvent(new Event('gridzero:battery-catalog:updated'))
  return entries
}

// Junta as baterias personalizadas de um projeto às da biblioteca (item 8 do plano, achado C7). Antes, abrir um
// projeto trocava a biblioteca inteira pela lista do projeto, e um projeto sem a lista apagava todas. Agora
// nada é apagado: entram as do projeto que a biblioteca não tem (pelo id), e uma bateria com o mesmo id fica
// como está na biblioteca. Devolve quantas entraram.
export function mergeCustomBatteryLists(library: BatteryCatalogEntry[], incoming: unknown): { entries: BatteryCatalogEntry[]; added: number } {
  const valid = Array.isArray(incoming) ? incoming.filter(isBatteryCatalogEntry) : []
  const ids = new Set(library.map((entry) => entry.id))
  const fresh = valid.filter((entry) => !ids.has(entry.id) && ids.add(entry.id))
  return { entries: [...library, ...fresh], added: fresh.length }
}

export function mergeCustomBatteries(incoming: unknown): number {
  if (typeof window === 'undefined') return 0
  const { entries, added } = mergeCustomBatteryLists(readCustomBatteries(), incoming)
  if (added > 0) {
    window.localStorage.setItem(CUSTOM_BATTERIES_STORAGE_KEY, JSON.stringify(entries))
    window.dispatchEvent(new Event('gridzero:battery-catalog:updated'))
  }
  return added
}

export function replaceCustomBatteries(entries: BatteryCatalogEntry[]): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(CUSTOM_BATTERIES_STORAGE_KEY, JSON.stringify(entries.filter(isBatteryCatalogEntry)))
    window.dispatchEvent(new Event('gridzero:battery-catalog:updated'))
  }
}

function isBatteryCatalogEntry(value: unknown): value is BatteryCatalogEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Partial<BatteryCatalogEntry>
  const numericFields: (keyof BatteryCatalogEntry)[] = [
    'nominalEnergy', 'usableEnergy', 'nominalVoltage', 'chargePower', 'dischargePower',
    'cRate', 'efficiency', 'dod', 'cycles', 'warrantyCycles', 'warrantyYears', 'suggestedSoc',
  ]
  return typeof entry.id === 'string'
    && typeof entry.manufacturer === 'string'
    && typeof entry.model === 'string'
    && (entry.chemistry === null || typeof entry.chemistry === 'string')
    && numericFields.every((field) => entry[field] === null || typeof entry[field] === 'number')
    && (entry.sourceName === null || typeof entry.sourceName === 'string')
    && (entry.sourceUrl === null || typeof entry.sourceUrl === 'string')
    && Array.isArray(entry.unverified) && entry.unverified.every((field) => typeof field === 'string')
}
