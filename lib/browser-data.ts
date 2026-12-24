// O que o simulador guarda neste navegador e como apagar tudo (item 13d, achado B3). Os projetos ficam no
// localStorage em texto, sem senha: quem usa o mesmo navegador consegue abri-los. Nada disso vai para um servidor.
import { CUSTOM_BATTERIES_STORAGE_KEY } from './battery-catalog'
import { PROJECTS_STORAGE_KEY } from './project-storage'

/** Os projetos salvos, a biblioteca de baterias e as escolhas das telas (chaves que começam com "gridzero:"). */
export function isSimulatorKey(key: string): boolean {
  return key === PROJECTS_STORAGE_KEY || key === CUSTOM_BATTERIES_STORAGE_KEY || key.startsWith('gridzero:')
}

type KeyedStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>

/** As chaves do simulador num armazenamento; as de outros sites ou apps no mesmo endereço ficam de fora. */
export function simulatorKeys(storage: KeyedStorage): string[] {
  const keys: string[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key !== null && isSimulatorKey(key)) keys.push(key)
  }
  return keys
}

/**
 * Apaga deste navegador os projetos, as baterias da biblioteca e as escolhas das telas. Devolve as chaves apagadas.
 * O que está aberto na tela fica até a página fechar. A aba Bateria relê a biblioteca pelo evento de sempre.
 */
export function clearBrowserData(storage: KeyedStorage | null = typeof window === 'undefined' ? null : window.localStorage): string[] {
  if (!storage) return []
  const keys = simulatorKeys(storage)
  keys.forEach((key) => storage.removeItem(key))
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event('gridzero:battery-catalog:updated'))
  return keys
}
