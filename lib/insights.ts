import type { BatteryConfig, SimulationResults, TariffConfig } from './grid-zero-types'
import { fmtNum } from './format'
import { batteryUsableKwh } from './finance'

export type InsightSeverity = 'critical' | 'attention' | 'info'

export interface Insight {
  id: string
  severity: InsightSeverity
  title: string
  value: string
  suggestion: string
  magnitude: number
}

const SEVERITY_ORDER: Record<InsightSeverity, number> = { critical: 0, attention: 1, info: 2 }

function formatDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return month && day ? `${day}/${month}` : isoDate
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

export function buildInsights(
  results: SimulationResults,
  tariff: TariffConfig,
  battery: BatteryConfig,
  batteryEnabled: boolean,
): Insight[] {
  const insights: Insight[] = []
  const days = results.days ?? []
  const rows = days.flatMap((day) => day.hourlyData)

  const tolerance = tariff.demandTolerancePercent ?? 5
  const demandLimit = tariff.contractedDemand * (1 + tolerance / 100)
  if (tariff.enabled && tariff.contractedDemand > 0) {
    let peak: { kw: number; date: string; hour: number } | null = null
    for (const day of days) {
      for (const row of day.hourlyData) {
        if (row.gridImport > demandLimit && (!peak || row.gridImport > peak.kw)) {
          peak = { kw: row.gridImport, date: day.day.date, hour: row.hour }
        }
      }
    }
    if (peak) {
      insights.push({
        id: 'demand-overrun',
        severity: 'critical',
        title: 'Ultrapassagem de demanda contratada',
        value: `${fmtNum(peak.kw)} kW em ${formatDayMonth(peak.date)} às ${formatHour(peak.hour)} · limite ${fmtNum(demandLimit)} kW`,
        suggestion: 'Reduza o pico com bateria ou gerador, ou reveja a demanda contratada.',
        magnitude: peak.kw - demandLimit,
      })
    }
  }

  const totalOriginal = rows.reduce((sum, row) => sum + row.originalGeneration, 0)
  const totalCurtailed = rows.reduce((sum, row) => sum + row.curtailed, 0)
  const curtailedShare = totalOriginal > 0 ? totalCurtailed / totalOriginal : 0
  if (totalOriginal > 0 && curtailedShare > 0.05) {
    insights.push({
      id: 'high-curtailment',
      severity: 'attention',
      title: 'Corte alto da geração',
      value: `${fmtNum(totalCurtailed, 0)} kWh/ano (${fmtNum(curtailedShare * 100)}% da geração)`,
      suggestion: 'Aumente a carga diurna, ajuste o window clipping ou avalie baterias.',
      magnitude: curtailedShare,
    })
  }

  if (batteryEnabled) {
    const businessDays = days.filter((day) => day.day.isBusinessDay)
    // Ciclo equivalente sobre a capacidade útil, a mesma definição do motor e do fluxo de caixa.
    const capacity = batteryUsableKwh(battery)
    if (businessDays.length > 0 && capacity > 0) {
      let dischargeTotal = 0
      const targetSoc = battery.maxSoc - 2
      let daysBelowTarget = 0
      for (const day of businessDays) {
        let dayDischarge = 0
        let dayMaxSoc = 0
        for (const row of day.hourlyData) {
          dayDischarge += row.batteryDischarge
          if (row.soc > dayMaxSoc) dayMaxSoc = row.soc
        }
        dischargeTotal += dayDischarge
        if (dayMaxSoc < targetSoc) daysBelowTarget += 1
      }
      const cyclesPerDay = dischargeTotal / businessDays.length / capacity
      const belowShare = daysBelowTarget / businessDays.length
      if (cyclesPerDay < 0.5 || belowShare >= 0.8) {
        insights.push({
          id: 'battery-underused',
          severity: 'attention',
          title: 'Bateria pouco utilizada',
          value: `${fmtNum(cyclesPerDay, 2)} ciclos/dia · ${fmtNum(belowShare * 100, 0)}% dos dias úteis abaixo de ${fmtNum(targetSoc, 0)}% de SOC`,
          suggestion: 'Reduza a capacidade instalada ou amplie a janela de descarga.',
          magnitude: Math.max((0.5 - cyclesPerDay) / 0.5, belowShare >= 0.8 ? belowShare - 0.8 : 0),
        })
      }
    }

    const chargeGrid = rows.reduce((sum, row) => sum + row.batteryChargeGrid, 0)
    const chargeSolar = rows.reduce((sum, row) => sum + row.batteryChargeSolar, 0)
    const totalCharge = chargeGrid + chargeSolar
    const gridShare = totalCharge > 0 ? chargeGrid / totalCharge : 0
    if (totalCharge > 0 && gridShare > 0.8) {
      insights.push({
        id: 'battery-grid-charge',
        severity: 'info',
        title: 'Bateria carregada quase toda pela rede',
        value: `${fmtNum(gridShare * 100)}% da carga (${fmtNum(chargeGrid, 0)} kWh/ano)`,
        suggestion: 'Reduza a carga via rede ou direcione o excedente solar para a bateria.',
        magnitude: gridShare,
      })
    }
  }

  const billWarning = results.warnings?.find((warning) => warning.id === 'bill-divergence')
  if (billWarning) {
    const match = billWarning.message.match(/diverge\s+([\d.,]+)%/i)
    const pct = match ? Number(match[1].replace(',', '.')) : NaN
    const validPct = Number.isFinite(pct)
    insights.push({
      id: 'bill-divergence',
      severity: 'attention',
      title: 'Fatura calculada diferente da informada',
      value: validPct ? `${fmtNum(pct)}% de diferença` : billWarning.message,
      suggestion: 'Confira o valor da fatura e o mês de referência.',
      magnitude: validPct ? pct / 100 : 0.1,
    })
  }

  const shortfall = results.gridChargeShortfallKwh ?? 0
  if (shortfall > 0.5) {
    const shortfallDays = days.filter((day) => day.gridChargeShortfallKwh > 0).length
    insights.push({
      id: 'grid-charge-shortfall',
      severity: 'attention',
      title: 'Carga pela rede insuficiente para o SOC alvo',
      value: `${fmtNum(shortfall)} kWh em ${shortfallDays} dia(s)`,
      suggestion: 'Aumente a potência de carga via rede ou amplie a janela de carga.',
      magnitude: shortfall,
    })
  }

  const unstableDays = days.filter((day) => day.stable === false).length
  if (unstableDays > 0) {
    insights.push({
      id: 'unstable-initial-soc',
      severity: 'info',
      title: 'SOC inicial automático sem estabilizar',
      value: `${unstableDays} dia(s) sem convergência`,
      suggestion: 'Defina o SOC inicial manualmente ou reduza a variação diária.',
      magnitude: unstableDays,
    })
  }

  if (results.totalConsumed > 0 && results.generatorEnergy > results.totalConsumed * 0.1) {
    const generatorShare = results.generatorEnergy / results.totalConsumed
    insights.push({
      id: 'generator-share',
      severity: 'attention',
      title: 'Uso significativo do gerador',
      value: `${fmtNum(generatorShare * 100)}% da carga (${fmtNum(results.generatorEnergy, 0)} kWh/ano)`,
      suggestion: 'Aumente a capacidade FV ou de armazenamento.',
      magnitude: generatorShare,
    })
  }

  if (!batteryEnabled && results.curtailedPercent > 15) {
    insights.push({
      id: 'battery-potential',
      severity: 'info',
      title: 'Potencial para baterias',
      value: `${fmtNum(results.curtailedEnergy, 0)} kWh/ano cortados (${fmtNum(results.curtailedPercent)}% da geração)`,
      suggestion: 'Instale baterias para aproveitar o excedente solar.',
      magnitude: results.curtailedPercent / 100,
    })
  }

  return insights.sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.magnitude - a.magnitude,
  )
}
