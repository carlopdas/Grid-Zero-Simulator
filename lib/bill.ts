import type { Bill, BillLine, GDType, MonthAgg, TariffConfig } from './grid-zero-types'

// compensatedPeak / compensatedOffPeak: kWh de consumo de cada posto abatidos por créditos de energia
// injetada (item 5). Ficam em zero em Grid Zero e na fatura sem sistema.
export interface BillInput { importPeak: number; importOffPeak: number; measuredDemandKw: number; compensatedPeak?: number; compensatedOffPeak?: number }

// Lei 14.300/2022, art. 27: parcela da TUSD Fio B paga sobre toda a energia compensada, por ano.
// GD I (art. 26: existente ou com pedido de acesso até 07/01/2023): nada até 2045.
// GD II (pedido de acesso depois): 15% em 2023 até 90% em 2028; de 2029 em diante vale a regra da ANEEL
// (art. 17), ainda sem valor definido: o simulador usa 100% como premissa.
// GD III (art. 27, § 1º: minigeração acima de 500 kW em autoconsumo remoto ou geração compartilhada com um
// titular de 25% ou mais): 100% do Fio B até 2028. Os 40% da TUSD Fio A e os encargos (P&D, EE, TFSEE) que
// esse caso também paga não estão no modelo.
const GD2_FIO_B_PERCENT: Record<number, number> = { 2023: 15, 2024: 30, 2025: 45, 2026: 60, 2027: 75, 2028: 90 }

export function lawFioBSharePercent(gdType: GDType, year: number): number {
  if (gdType === 'GD1') return year <= 2045 ? 0 : 100
  if (gdType === 'GD3') return 100
  if (year <= 2023) return 15
  return GD2_FIO_B_PERCENT[year] ?? 100
}

// Até o item 5, a tela gravava o tipo de GD com outro sentido: "GD II" era o pedido de acesso entre 07/01/2022
// e 07/01/2023 (pela Lei 14.300, GD I) e "GD III" era o pedido depois disso (pela lei, GD II). Projetos dessa
// época não têm o campo gridMode; neles o tipo é refeito pela data do pedido ou, sem data, pelo sentido antigo.
// lib/project-storage.ts aplica isto ao abrir, importar e salvar um projeto.
export function legacyGdType(tariff: Partial<TariffConfig> | undefined): { gdType?: GDType } {
  if (!tariff || tariff.gridMode !== undefined) return {}
  if (tariff.accessRequestDate) return { gdType: tariff.accessRequestDate <= '2023-01-07' ? 'GD1' : 'GD2' }
  if (tariff.gdType === 'GD2') return { gdType: 'GD1' }
  if (tariff.gdType === 'GD3') return { gdType: 'GD2' }
  return {}
}

// % da TUSD Fio B paga sobre a energia compensada: o valor informado na tela ou, vazio, o da lei.
export function fioBSharePercent(tariff: TariffConfig, year: number): number {
  const informed = tariff.fioBSharePercent
  if (typeof informed === 'number' && Number.isFinite(informed) && informed >= 0) return Math.min(100, informed)
  return lawFioBSharePercent(tariff.gdType ?? 'GD1', year)
}

export function computeBill(input: BillInput, tariff: TariffConfig, year = tariff.referenceYear ?? new Date().getFullYear()): Bill {
  if (!tariff.enabled) return { lines: [], total: 0 }
  const contracted = Math.max(0, tariff.contractedDemand ?? 0)
  const demandRate = Math.max(0, tariff.demandRate ?? 0)
  const demandBilled = contracted > 0 ? Math.max(contracted, input.measuredDemandKw) : input.measuredDemandKw
  const tol = (tariff.demandTolerancePercent ?? 5) / 100
  const overrun = contracted > 0 && input.measuredDemandKw > contracted * (1 + tol)
    ? (input.measuredDemandKw - contracted) * demandRate * (tariff.demandOverrunMultiplier ?? 2) : 0
  // Os créditos abatem a energia de cada posto; nunca mais do que o consumido.
  const compensatedPeak = Math.min(Math.max(0, input.compensatedPeak ?? 0), Math.max(0, input.importPeak))
  const compensatedOffPeak = Math.min(Math.max(0, input.compensatedOffPeak ?? 0), Math.max(0, input.importOffPeak))
  const billedPeak = input.importPeak - compensatedPeak
  const billedOffPeak = input.importOffPeak - compensatedOffPeak
  const energyPeak = billedPeak * tariff.peakRate
  const energyOffPeak = billedOffPeak * tariff.offPeakRate
  const demand = demandBilled * demandRate
  const share = fioBSharePercent(tariff, year) / 100
  const fioBOffPeakRate = Math.max(0, tariff.fioBRate ?? 0)
  const fioBPeakRate = Math.max(0, tariff.fioBRatePeak ?? fioBOffPeakRate)
  const compensated = compensatedPeak + compensatedOffPeak
  const fioB = (compensatedPeak * fioBPeakRate + compensatedOffPeak * fioBOffPeakRate) * share
  const subtotal = energyPeak + energyOffPeak + demand + overrun + fioB
  const taxPercent = (tariff.icmsPercent ?? 0) + (tariff.pisPercent ?? 0) + (tariff.cofinsPercent ?? 0)
  const taxes = tariff.calculateWithTaxes && taxPercent < 100 ? subtotal / (1 - taxPercent / 100) - subtotal : 0
  const minimum = Math.max(0, tariff.minimumMonthlyBillCost ?? 0)
  const beforeFixed = subtotal + taxes
  const total = Math.max(beforeFixed, minimum) + (tariff.cipMonthly ?? 0) + (tariff.otherFixedMonthly ?? 0)
  const sharePercent = Math.round(share * 1000) / 10
  const lines: BillLine[] = [
    { key: 'energyPeak', label: compensatedPeak > 0 ? 'Energia ponta (depois dos créditos)' : 'Energia ponta', quantity: billedPeak, unit: 'kWh', rate: tariff.peakRate, value: energyPeak },
    { key: 'energyOffPeak', label: compensatedOffPeak > 0 ? 'Energia fora ponta (depois dos créditos)' : 'Energia fora ponta', quantity: billedOffPeak, unit: 'kWh', rate: tariff.offPeakRate, value: energyOffPeak },
    { key: 'demand', label: 'Demanda faturada', quantity: demandBilled, unit: 'kW', rate: demandRate, value: demand },
    { key: 'overrun', label: 'Ultrapassagem de demanda', value: overrun },
    { key: 'fioB', label: `TUSD Fio B sobre a energia compensada (${sharePercent.toLocaleString('pt-BR')}%)`, quantity: compensated, unit: 'kWh', ...(fioBPeakRate === fioBOffPeakRate ? { rate: fioBOffPeakRate } : {}), value: fioB },
    { key: 'taxes', label: 'Impostos', value: taxes },
    { key: 'minimum', label: 'Complemento até faturamento mínimo', value: Math.max(0, minimum - beforeFixed) },
    { key: 'cip', label: 'CIP', value: tariff.cipMonthly ?? 0 },
    { key: 'otherFixed', label: 'Outros fixos', value: tariff.otherFixedMonthly ?? 0 },
  ]
  return { lines, total: Number.isFinite(total) ? total : 0 }
}

/**
 * Consumo por posto da fatura conferido com a carga simulada (item 11d). Os dois campos da aba Tarifa não entram na
 * simulação; servem para ver se o perfil de carga da aba Consumo bate com a fatura. Compara com o mês de referência
 * da fatura, quando escolhido, ou com a média dos meses. Diferença em % do valor da fatura; null sem valor informado.
 */
export const POSTO_CHECK_TOLERANCE_PERCENT = 10
export interface PostoConsumptionCheck {
  basis: 'reference' | 'average'
  month?: number
  simulatedPeak: number
  simulatedOffPeak: number
  peakDiffPercent: number | null
  offPeakDiffPercent: number | null
}
export function postoConsumptionCheck(tariff: TariffConfig, months: Pick<MonthAgg, 'month' | 'loadPeak' | 'loadOffPeak'>[]): PostoConsumptionCheck | null {
  if (!tariff.enabled || months.length === 0) return null
  const reference = tariff.billReferenceMonth == null ? undefined : months[tariff.billReferenceMonth - 1]
  const simulatedPeak = reference ? reference.loadPeak : months.reduce((sum, month) => sum + month.loadPeak, 0) / months.length
  const simulatedOffPeak = reference ? reference.loadOffPeak : months.reduce((sum, month) => sum + month.loadOffPeak, 0) / months.length
  const diff = (simulated: number, informed: number | undefined) => typeof informed === 'number' && informed > 0 ? (simulated - informed) / informed * 100 : null
  return {
    basis: reference ? 'reference' : 'average',
    ...(reference ? { month: reference.month } : {}),
    simulatedPeak, simulatedOffPeak,
    peakDiffPercent: diff(simulatedPeak, tariff.monthlyPeakConsumption),
    offPeakDiffPercent: diff(simulatedOffPeak, tariff.monthlyOffPeakConsumption),
  }
}
