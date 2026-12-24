"use client"

// Preferências de tela guardadas no navegador (item 12). Lê pelo useSyncExternalStore: no servidor e na hidratação
// vale o padrão (sem aviso de hidratação); depois, o valor salvo. Se o localStorage não estiver disponível, a escolha
// fica só na memória desta aba.
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { ENERGY_CHART_PREFS_KEY, type EnergyChartPrefs, parseEnergyChartPrefs, serializeEnergyChartPrefs } from './energy-chart-series'

const memory = new Map<string, string>()
const listeners = new Set<() => void>()

function readRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null
  try { return window.localStorage.getItem(key) } catch { return null }
}

function writeRaw(key: string, value: string) {
  memory.set(key, value)
  try { window.localStorage.setItem(key, value) } catch { /* o navegador pode bloquear o armazenamento */ }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Outra aba mudou a preferência: o valor dela vale mais que o guardado na memória desta.
  const onStorage = (event: StorageEvent) => {
    if (event.key) memory.delete(event.key)
    else memory.clear()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

const serverSnapshot = () => null

/** parse e serialize precisam ser funções fixas (do módulo), para não recalcular a cada desenho. */
export function useStoredValue<T>(key: string, parse: (raw: string | null) => T, serialize: (value: T) => string): [T, (value: T) => void] {
  const raw = useSyncExternalStore(subscribe, () => readRaw(key), serverSnapshot)
  const value = useMemo(() => parse(raw), [raw, parse])
  const setValue = useCallback((next: T) => writeRaw(key, serialize(next)), [key, serialize])
  return [value, setValue]
}

/** Séries visíveis, visão escolhida e modo do Perfil energético diário. */
export function useChartPrefs(key: string = ENERGY_CHART_PREFS_KEY): [EnergyChartPrefs, (prefs: EnergyChartPrefs) => void] {
  return useStoredValue(key, parseEnergyChartPrefs, serializeEnergyChartPrefs)
}
