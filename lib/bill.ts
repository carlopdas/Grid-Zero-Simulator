import type { Bill, BillLine, TariffConfig } from './grid-zero-types'

export interface BillInput { importPeak: number; importOffPeak: number; measuredDemandKw: number; compensatedKwh: number }

export function computeBill(input: BillInput, tariff: TariffConfig): Bill {
  if (!tariff.enabled) return { lines: [], total: 0 }
  const contracted = Math.max(0, tariff.contractedDemand ?? 0)
  const demandRate = Math.max(0, tariff.demandRate ?? 0)
  const demandBilled = contracted > 0 ? Math.max(contracted, input.measuredDemandKw) : input.measuredDemandKw
  const tol = (tariff.demandTolerancePercent ?? 5) / 100
  const overrun = contracted > 0 && input.measuredDemandKw > contracted * (1 + tol)
    ? (input.measuredDemandKw - contracted) * demandRate * (tariff.demandOverrunMultiplier ?? 2) : 0
  const energyPeak = input.importPeak * tariff.peakRate
  const energyOffPeak = input.importOffPeak * tariff.offPeakRate
  const demand = demandBilled * demandRate
  const fioB = input.compensatedKwh * (tariff.fioBRate ?? 0) * (1 - (tariff.compensationFactor ?? 1))
  const subtotal = energyPeak + energyOffPeak + demand + overrun + fioB
  const taxPercent = (tariff.icmsPercent ?? 0) + (tariff.pisPercent ?? 0) + (tariff.cofinsPercent ?? 0)
  const taxes = tariff.calculateWithTaxes && taxPercent < 100 ? subtotal / (1 - taxPercent / 100) - subtotal : 0
  const minimum = Math.max(0, tariff.minimumMonthlyBillCost ?? 0)
  const beforeFixed = subtotal + taxes
  const total = Math.max(beforeFixed, minimum) + (tariff.cipMonthly ?? 0) + (tariff.otherFixedMonthly ?? 0)
  const lines: BillLine[] = [
    { key: 'energyPeak', label: 'Energia ponta', quantity: input.importPeak, unit: 'kWh', rate: tariff.peakRate, value: energyPeak },
    { key: 'energyOffPeak', label: 'Energia fora ponta', quantity: input.importOffPeak, unit: 'kWh', rate: tariff.offPeakRate, value: energyOffPeak },
    { key: 'demand', label: 'Demanda faturada', quantity: demandBilled, unit: 'kW', rate: demandRate, value: demand },
    { key: 'overrun', label: 'Ultrapassagem de demanda', value: overrun },
    { key: 'fioB', label: 'TUSD Fio B', quantity: input.compensatedKwh, unit: 'kWh', rate: tariff.fioBRate ?? 0, value: fioB },
    { key: 'taxes', label: 'Impostos', value: taxes },
    { key: 'minimum', label: 'Complemento até faturamento mínimo', value: Math.max(0, minimum - beforeFixed) },
    { key: 'cip', label: 'CIP', value: tariff.cipMonthly ?? 0 },
    { key: 'otherFixed', label: 'Outros fixos', value: tariff.otherFixedMonthly ?? 0 },
  ]
  return { lines, total: Number.isFinite(total) ? total : 0 }
}
