import type { AnalysisMode, DayInfo, DayResult, EconomicResults, HourlySimulationResult, MonthAgg, ScenarioResult, SimulationInputs, SimulationResults, YearResult } from './grid-zero-types'
import { buildYear, getDayBaseLoad } from './calendar'
import { computeBill } from './bill'
import { validateInputs } from './validation'
import { generatorDispatch, generatorFuelLiters, resolveGenerator } from './generator'
import { batteryUsableKwh } from './finance'

const inside = (hour: number, start: number, end: number) => {
  const center = hour + 0.5
  return start <= end ? center >= start && center < end : center >= start || center < end
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? n : min))
// Dia simulado com a energia guardada no fim, separada por origem, para passar ao dia seguinte.
export type DayResultWithSplit = DayResult & { endSolarKwh?: number; endGridKwh?: number }
const zeroEconomic = (): EconomicResults => ({ dailyGeneration: 0, dailySolarDirectKwh: 0, dailyBatterySolarKwh: 0, dailyBatteryGridKwh: 0, dailyArbitrageChargeKwh: 0, dailyArbitrageDischargeKwh: 0, solarDirectPeakKwh: 0, solarDirectOffPeakKwh: 0, batterySolarPeakKwh: 0, batterySolarOffPeakKwh: 0, solarDirectSavings: 0, batterySolarSavings: 0, peakShavingSavings: 0, arbitrageBenefit: 0, arbitrageCost: 0, arbitrageNetSavings: 0, grossMonthlySavings: 0, monthlySavings: 0, annualSavings: 0, dailySavings: 0, currentMonthlyBill: 0, savingsCapApplied: false, savingsCapPercent: 0, originalPeakDemandKw: 0, reducedPeakDemandKw: 0, demandReductionKw: 0, paybackYears: 0, paybackDiscounted: 0, roi: 0, lcoe: 0, irr: 0, npv: 0, marginalSavingsPerBattery: 0, marginalPaybackYears: 0, isOptimallySized: true, peakDeficitKwh: 0, peakCoveragePercent: 0, gridEnergySaved: 0 })

// Estratégias da bateria (item 2 do plano, 23/12/2026), conforme o texto da aba Bateria:
// - arbitragem desligada ou "solar_only": carrega só com excedente solar e descarrega para autoconsumo a qualquer hora;
// - "auto_optimization": carrega com excedente solar e pela rede na janela de carga até o SOC alvo no início
//   da ponta, e descarrega só na ponta;
// - "arbitrage_only": carrega só pela rede na janela de carga e descarrega só na ponta.
// A origem da energia guardada (solar ou rede) passa de um dia para o outro (startSplit / endSolarKwh, endGridKwh).
// A recarga pela rede é distribuída pelas horas da janela de carga que faltam até o início da PRÓXIMA ponta,
// contando os dias seguintes (windowHoursAfterToday); assim o sol do fim de semana entra antes da rede.
// Ainda não usa a previsão de sol do próprio dia para reduzir a compra (fica para o item 11, M1).
export function simulateDay(inputs: SimulationInputs, day: DayInfo, load24: number[], gen24: number[], startSoc: number, startSplit?: { solar: number; grid: number }, windowHoursAfterToday = 0): DayResultWithSplit {
  const { battery, tariff, generator, analysisMode } = inputs
  const quantity = Math.max(1, battery.quantity ?? 1)
  const capacity = Math.max(0, battery.capacity * quantity)
  const eta = Math.sqrt(clamp((battery.efficiency ?? 90) / 100, 0.0001, 1))
  const minSoc = Math.max(battery.minSoc ?? 0, 100 - (battery.dod ?? 100), battery.arbitrageMinSoc ?? 0)
  const maxSoc = battery.maxSoc ?? 100
  // Gerador (item 3): regra de acionamento e potência mínima em lib/generator.ts. "Sem sistema" (load-only)
  // é a referência sem nenhum equipamento, então o gerador fica desligado nesse modo.
  const gen = resolveGenerator(generator)
  if (analysisMode === 'load-only') gen.enabled = false
  let soc = battery.enabled && analysisMode === 'pv-bess' ? clamp(startSoc, minSoc, maxSoc) : 0
  const stableStart = soc
  // Sem tarifa não há ponta: a arbitragem não tem o que fazer e a bateria opera em autoconsumo.
  const arbitrageActive = battery.arbitrageEnabled && tariff.enabled
  const gridCharging = arbitrageActive && battery.arbitrageStrategy !== 'solar_only'
  const solarCharging = !(arbitrageActive && battery.arbitrageStrategy === 'arbitrage_only')
  // Energia de partida sem origem conhecida: conta como rede nas estratégias que compram da rede,
  // para não virar descarga "solar" que nunca entrou (autoconsumo acima de 100%).
  const startCell = capacity * soc / 100
  const splitTotal = startSplit ? Math.max(0, startSplit.solar) + Math.max(0, startSplit.grid) : 0
  let solarStorage = splitTotal > 0 ? startCell * Math.max(0, startSplit!.solar) / splitTotal : gridCharging ? 0 : startCell
  let gridStorage = splitTotal > 0 ? startCell * Math.max(0, startSplit!.grid) / splitTotal : gridCharging ? startCell : 0
  const peakOnlyDischarge = gridCharging
  const firstPeakHour = Array.from({ length: 24 }, (_, h) => h).find(h => tariff.enabled && day.isBusinessDay && inside(h, tariff.peakHours.start, tariff.peakHours.end))
  let discharged = 0, shortfall = 0, chargedToday = 0
  const hourlyData: HourlySimulationResult[] = []
  const chargeWindow = Array.from({ length: 24 }, (_, h) => h).filter(h => inside(h, battery.chargeWindowStart ?? 21.5, battery.chargeWindowEnd ?? 17.5) && !(tariff.enabled && day.isBusinessDay && inside(h, tariff.peakHours.start, tariff.peakHours.end)))
  const dischargeWindow = (hour: number) => inside(hour, battery.dischargeWindowStart ?? 17.5, battery.dischargeWindowEnd ?? 21.5)
  const target = Math.min(battery.targetSocAtPeakStart ?? 95, maxSoc)
  for (let hour = 0; hour < 24; hour++) {
    const load = day.operates ? Math.max(0, load24[hour] ?? 0) : 0
    const generated = analysisMode === 'load-only' ? 0 : Math.max(0, gen24[hour] ?? 0)
    const clippingLimit = battery.enabled ? undefined : undefined
    const inverterLimit = inputs.generation.inverterAcPowerKw && inputs.generation.inverterAcPowerKw > 0 ? inputs.generation.inverterAcPowerKw : inputs.generation.installedPower * inputs.windowClipping / 100
    const clipped = Math.min(generated, Math.max(0, inverterLimit))
    const isPeakHour = Boolean(tariff.enabled && day.isBusinessDay && inside(hour, tariff.peakHours.start, tariff.peakHours.end))
    const solarDirect = Math.min(load, clipped)
    let solarExcess = Math.max(0, clipped - solarDirect)
    let remaining = Math.max(0, load - solarDirect)
    let chargeSolar = 0, chargeGrid = 0, discharge = 0, dischargeSolar = 0, dischargeGrid = 0, generatorOutput = 0
    const bessActive = battery.enabled && analysisMode === 'pv-bess'
    const maxChargePower = Math.max(0, battery.chargePower * quantity)
    const maxDischargePower = Math.max(0, battery.dischargePower * quantity)
    if (bessActive && capacity > 0 && solarExcess > 0 && solarCharging) {
      chargeSolar = Math.min(solarExcess, maxChargePower, Math.max(0, capacity * (maxSoc - soc) / 100 / eta))
      solarStorage += chargeSolar * eta
      soc += chargeSolar * eta / capacity * 100
      solarExcess -= chargeSolar
    }
    const shouldDischarge = !peakOnlyDischarge || isPeakHour
    const availableCellEnergy = solarStorage + gridStorage
    if (bessActive && remaining > 0 && shouldDischarge && soc > minSoc) {
      discharge = Math.min(remaining, maxDischargePower, capacity * (soc - minSoc) / 100 * eta, availableCellEnergy * eta)
      const cellEnergy = discharge / eta
      if (isPeakHour && solarStorage + gridStorage > 0) {
        dischargeSolar = discharge * solarStorage / (solarStorage + gridStorage)
        dischargeGrid = discharge - dischargeSolar
      } else {
        dischargeSolar = Math.min(discharge, solarStorage * eta)
        dischargeGrid = discharge - dischargeSolar
      }
      solarStorage = Math.max(0, solarStorage - dischargeSolar / eta)
      gridStorage = Math.max(0, gridStorage - dischargeGrid / eta)
      soc -= cellEnergy / capacity * 100
      remaining -= discharge
      discharged += discharge
    }
    const inChargeWindow = chargeWindow.includes(hour) || (battery.allowChargeOutsideWindow && !isPeakHour && !dischargeWindow(hour))
    const dailyLimit = battery.arbitrageDailyLimit > 0 ? Math.max(0, battery.arbitrageDailyLimit - chargedToday) : Number.POSITIVE_INFINITY
    if (bessActive && gridCharging && inChargeWindow && !isPeakHour && soc < target && capacity > 0) {
      const remainingHours = Math.max(1, firstPeakHour !== undefined && hour < firstPeakHour ? chargeWindow.filter(h => h >= hour && h < firstPeakHour).length : chargeWindow.filter(h => h >= hour).length + windowHoursAfterToday)
      const energyNeedInput = Math.max(0, (target - soc) / 100 * capacity) / eta
      const planned = energyNeedInput / remainingHours
      const demandHeadroom = tariff.contractedDemand > 0 ? Math.max(0, tariff.contractedDemand - (load - solarDirect)) : Number.POSITIVE_INFINITY
      chargeGrid = Math.min(planned, maxChargePower - chargeSolar, demandHeadroom, dailyLimit)
      chargeGrid = Math.max(0, chargeGrid)
      gridStorage += chargeGrid * eta
      soc += chargeGrid * eta / capacity * 100
      chargedToday += chargeGrid
    }
    // Falta de recarga: medida no fim da hora que antecede a ponta, onde o alvo vale.
    if (bessActive && gridCharging && firstPeakHour !== undefined && hour === firstPeakHour - 1 && soc < target - 1) {
      shortfall += Math.max(0, (target - soc) / 100 * capacity / eta)
    }
    generatorOutput = generatorDispatch(gen, remaining, isPeakHour)
    remaining -= generatorOutput
    const gridImport = Math.max(0, remaining) + chargeGrid
    const gridExport = Math.max(0, solarExcess)
    const batteryCharge = chargeSolar + chargeGrid
    const clippedCurtailed = Math.max(0, clipped - solarDirect - chargeSolar)
    hourlyData.push({ hour, originalGeneration: generated, clippedGeneration: clipped, usefulGeneration: solarDirect, load, curtailed: clippedCurtailed, soc: bessActive ? clamp(soc, minSoc, maxSoc) : 0, socSolar: capacity > 0 ? solarStorage / capacity * 100 : 0, socGrid: capacity > 0 ? gridStorage / capacity * 100 : 0, batteryCharge, batteryChargeSolar: chargeSolar, batteryChargeGrid: chargeGrid, batteryDischarge: discharge, batteryDischargeSolar: dischargeSolar, batteryDischargeGrid: dischargeGrid, generatorOutput, deficit: Math.max(0, remaining), gridExport, gridImport, isPeakHour })
  }
  if (battery.enabled && analysisMode === 'pv-bess' && gridCharging && firstPeakHour === 0 && stableStart < target - 1) shortfall += Math.max(0, (target - stableStart) / 100 * capacity / eta)
  return { day, hourlyData, startSoc: stableStart, endSoc: clamp(soc, minSoc, maxSoc), gridChargeShortfallKwh: shortfall, endSolarKwh: solarStorage, endGridKwh: gridStorage }
}

export function solveStableStart(inputs: SimulationInputs, day: DayInfo, load24: number[], gen24: number[], windowHoursAfterToday = 0): { soc: number; iterations: number; stable: boolean; split?: { solar: number; grid: number } } {
  const { battery } = inputs
  const minimum = Math.max(battery.minSoc ?? 0, 100 - (battery.dod ?? 100), battery.arbitrageMinSoc ?? 0)
  const maximum = battery.maxSoc ?? 100
  if (battery.socMode === 'manual') return { soc: clamp(battery.initialSoc, minimum, maximum), iterations: 0, stable: true }
  let soc = minimum
  let split: { solar: number; grid: number } | undefined
  for (let iteration = 1; iteration <= 10; iteration++) {
    const result = simulateDay(inputs, day, load24, gen24, soc, split, windowHoursAfterToday)
    if (Math.abs(result.endSoc - soc) < 0.5) return { soc, iterations: iteration, stable: true, split }
    soc = clamp(result.endSoc, minimum, maximum)
    split = { solar: result.endSolarKwh ?? 0, grid: result.endGridKwh ?? 0 }
  }
  return { soc, iterations: 10, stable: false, split }
}

function monthlyEnergy(inputs: SimulationInputs, month: number, days: DayInfo[]): number {
  const generation = inputs.generation
  if (generation.inputMode === 'manual') {
    return generation.manualMode === 'daily' ? (generation.manualDailyKwh?.[month] ?? 0) * days.length : generation.manualMonthlyKwh?.[month] ?? 0
  }
  return generation.monthlyGeneration?.[month] ?? 0
}
// Partidas do gerador: horas ligadas cuja hora anterior estava desligada. O ano se repete, então a hora
// anterior a 01/01 0h é 31/12 23h; ligado o ano inteiro conta uma partida.
function countStarts(rows: HourlySimulationResult[]): number {
  const on = rows.map((row) => row.generatorOutput > 0)
  const starts = on.filter((value, i) => value && !on[(i - 1 + on.length) % on.length]).length
  return starts === 0 && on.some(Boolean) ? 1 : starts
}
function scenarioLabel(mode: AnalysisMode): string { return mode === 'load-only' ? 'Sem sistema' : mode === 'pv-only' ? 'Só FV' : 'FV + bateria' }

export function simulateYear(inputs: SimulationInputs, year = inputs.tariff.referenceYear ?? new Date().getFullYear(), includeScenarios = true): YearResult {
  const calendar = buildYear(year, inputs.tariff, inputs.consumption)
  const gen = resolveGenerator(inputs.generator)
  const daysInMonth = Array.from({ length: 12 }, (_, m) => calendar.filter(day => day.month === m))
  const monthLoadBase = daysInMonth.map(days => days.reduce((sum, day) => sum + getDayBaseLoad(inputs.consumption, day).reduce((a, b) => a + b, 0), 0))
  const weekly = inputs.consumption.weekly
  const monthlyLoadScale = daysInMonth.map((_, month) => weekly?.monthlyMode === 'kwh'
    ? ((weekly.monthlyKwh[month] ?? 0) / (monthLoadBase[month] || 1))
    : (weekly?.monthlyFactor[month] ?? 1))
  const makeLoad = (day: DayInfo) => getDayBaseLoad(inputs.consumption, day).map(value => value * monthlyLoadScale[day.month])
  const makeGeneration = (day: DayInfo) => {
    const monthly = monthlyEnergy(inputs, day.month, daysInMonth[day.month])
    const total = Math.max(0, monthly) / Math.max(1, daysInMonth[day.month].length)
    const shape = inputs.generation.monthlyHourlyProfiles?.[day.month] ?? inputs.generation.hourlyGeneration
    const shapeSum = shape.reduce((sum, n) => sum + Math.max(0, n), 0)
    return Array.from({ length: 24 }, (_, hour) => shapeSum > 0 ? total * Math.max(0, shape[hour] ?? 0) / shapeSum : 0)
  }
  // horas da janela de carga nos dias seguintes até o início da próxima ponta
  const windowHours = (day: DayInfo, before?: number) => Array.from({ length: 24 }, (_, h) => h).filter(h => inside(h, inputs.battery.chargeWindowStart ?? 21.5, inputs.battery.chargeWindowEnd ?? 17.5) && !(inputs.tariff.enabled && day.isBusinessDay && inside(h, inputs.tariff.peakHours.start, inputs.tariff.peakHours.end)) && (before === undefined || h < before)).length
  const peakStartOf = (day: DayInfo) => Array.from({ length: 24 }, (_, h) => h).find(h => inputs.tariff.enabled && day.isBusinessDay && inside(h, inputs.tariff.peakHours.start, inputs.tariff.peakHours.end))
  const peakStarts = calendar.map(peakStartOf)
  const fullWindow = calendar.map((day) => windowHours(day))
  const windowBeforePeak = calendar.map((day, i) => peakStarts[i] === undefined ? 0 : windowHours(day, peakStarts[i]))
  const anyPeak = peakStarts.some((ps) => ps !== undefined)
  const lookahead = calendar.map((_, i) => {
    if (!anyPeak) return 0
    let total = 0
    // o ano se repete: depois de 31/12 a próxima ponta é a do primeiro dia útil de janeiro
    for (let k = 1; k <= calendar.length; k++) {
      const j = (i + k) % calendar.length
      if (peakStarts[j] !== undefined) return total + windowBeforePeak[j]
      total += fullWindow[j]
    }
    return total
  })
  const firstBusinessDay = calendar.find(day => day.month === 0 && day.isBusinessDay) ?? calendar[0]
  const start = solveStableStart(inputs, firstBusinessDay, makeLoad(firstBusinessDay), makeGeneration(firstBusinessDay), lookahead[calendar.indexOf(firstBusinessDay)])
  let soc = start.soc
  let split = start.split
  const days: DayResultWithSplit[] = calendar.map((day, index) => {
    const result = simulateDay(inputs, day, makeLoad(day), makeGeneration(day), soc, split, lookahead[index])
    if (index === 0) { result.iterations = start.iterations; result.stable = start.stable }
    soc = result.endSoc
    split = { solar: result.endSolarKwh ?? 0, grid: result.endGridKwh ?? 0 }
    return result
  })
  const months: MonthAgg[] = daysInMonth.map((monthDays, month) => {
    const dayResults = days.filter(result => result.day.month === month)
    const rows = dayResults.flatMap(result => result.hourlyData)
    const load = rows.reduce((s, row) => s + row.load, 0)
    const loadPeak = rows.reduce((s, row) => s + (row.isPeakHour ? row.load : 0), 0)
    const loadOffPeak = load - loadPeak
    const importPeak = rows.reduce((s, row) => s + (row.isPeakHour ? row.gridImport : 0), 0)
    const importOffPeak = rows.reduce((s, row) => s + (!row.isPeakHour ? row.gridImport : 0), 0)
    const measuredDemandKw = rows.reduce((max, row) => Math.max(max, row.gridImport), 0)
    const measuredDemandNoSystemKw = rows.reduce((max, row) => Math.max(max, row.load), 0)
    const generationOriginal = rows.reduce((s, row) => s + row.originalGeneration, 0)
    const generationUseful = rows.reduce((s, row) => s + row.usefulGeneration, 0)
    const curtailed = rows.reduce((s, row) => s + row.curtailed, 0)
    const chargeSolar = rows.reduce((s, row) => s + row.batteryChargeSolar, 0)
    const chargeGrid = rows.reduce((s, row) => s + row.batteryChargeGrid, 0)
    const discharge = rows.reduce((s, row) => s + row.batteryDischarge, 0)
    const compensatedKwh = rows.reduce((sum, row) => sum + row.gridExport, 0)
    const before = computeBill({ importPeak: loadPeak, importOffPeak: loadOffPeak, measuredDemandKw: measuredDemandNoSystemKw, compensatedKwh: 0 }, inputs.tariff)
    const after = computeBill({ importPeak, importOffPeak, measuredDemandKw, compensatedKwh }, inputs.tariff)
    const generatorKwh = rows.reduce((s, row) => s + row.generatorOutput, 0)
    const generatorLiters = rows.reduce((s, row) => s + generatorFuelLiters(gen, row.generatorOutput), 0)
    const billSavings = before.total - after.total
    return { month, days: monthDays.length, businessDays: monthDays.filter(day => day.isBusinessDay).length, load, loadPeak, loadOffPeak, generationOriginal, generationUseful, curtailed, chargeSolar, chargeGrid, discharge, importPeak, importOffPeak, measuredDemandKw, measuredDemandNoSystemKw, billBefore: before, billAfter: after, billSavings, generatorKwh, generatorFuelLiters: generatorLiters, generatorFuelCost: generatorLiters * gen.fuelPricePerLiter, savings: billSavings }
  })
  const selectedDay = days[0]
  const flatRows = days.flatMap(day => day.hourlyData)
  const totalConsumed = flatRows.reduce((s, row) => s + row.load, 0)
  const totalGenerated = flatRows.reduce((s, row) => s + row.originalGeneration, 0)
  const gridImport = flatRows.reduce((s, row) => s + row.gridImport, 0)
  const solarDirect = flatRows.reduce((s, row) => s + row.usefulGeneration, 0)
  const solarBatteryDischarge = flatRows.reduce((s, row) => s + row.batteryDischargeSolar, 0)
  const chargedSolar = flatRows.reduce((s, row) => s + row.batteryChargeSolar, 0)
  const chargedGrid = flatRows.reduce((s, row) => s + row.batteryChargeGrid, 0)
  const discharged = flatRows.reduce((s, row) => s + row.batteryDischarge, 0)
  const curtailed = flatRows.reduce((s, row) => s + row.curtailed, 0)
  // A trava vale para a fatura; o diesel é um custo fora da fatura e sai depois dela.
  const rawSavingsBeforeCap = months.reduce((sum, month) => sum + month.billSavings, 0)
  const savingsLimit = Math.max(0, inputs.tariff.currentMonthlyBill - (inputs.tariff.minimumMonthlyBillCost ?? 0))
  const savingsCapApplied = inputs.tariff.currentMonthlyBill > 0 && rawSavingsBeforeCap / 12 > savingsLimit
  const savingsCapCut = savingsCapApplied ? rawSavingsBeforeCap / 12 - savingsLimit : 0
  if (savingsCapApplied && rawSavingsBeforeCap > 0) {
    const ratio = (savingsLimit * 12) / rawSavingsBeforeCap
    months.forEach((month) => { month.billSavings *= ratio })
  }
  months.forEach((month) => { month.savings = month.billSavings - month.generatorFuelCost })
  const annualBillSavings = months.reduce((s, month) => s + month.billSavings, 0)
  const annualFuelCost = months.reduce((s, month) => s + month.generatorFuelCost, 0)
  const annualSavings = months.reduce((s, month) => s + month.savings, 0)
  const baselineBill = months.reduce((s, m) => s + m.billBefore.total, 0)
  const actualBill = months.reduce((s, m) => s + m.billAfter.total, 0)
  const priceAt = (row: HourlySimulationResult) => row.isPeakHour ? inputs.tariff.peakRate : inputs.tariff.offPeakRate
  const annualSolarDirectSavings = flatRows.reduce((sum, row) => sum + row.usefulGeneration * priceAt(row), 0)
  const annualBatterySolarSavings = flatRows.reduce((sum, row) => sum + row.batteryDischargeSolar * priceAt(row), 0)
  const annualArbitrageBenefit = flatRows.reduce((sum, row) => sum + row.batteryDischargeGrid * priceAt(row), 0)
  const annualArbitrageCost = flatRows.reduce((sum, row) => sum + row.batteryChargeGrid * priceAt(row), 0)
  const annualGeneratorEnergy = flatRows.reduce((sum, row) => sum + row.generatorOutput * priceAt(row), 0)
  const annualDemandSavings = months.reduce((sum, month) => sum + month.billBefore.lines.filter(line => line.key === 'demand' || line.key === 'overrun').reduce((subtotal, line) => subtotal + line.value, 0) - month.billAfter.lines.filter(line => line.key === 'demand' || line.key === 'overrun').reduce((subtotal, line) => subtotal + line.value, 0), 0)
  const annualEnergyGross = annualSolarDirectSavings + annualBatterySolarSavings + annualArbitrageBenefit - annualArbitrageCost + annualGeneratorEnergy
  const energyAdjustment = annualEnergyGross !== 0 ? (annualBillSavings - annualDemandSavings) / annualEnergyGross : 0
  const annualEconomic: EconomicResults = {
    ...zeroEconomic(), dailyGeneration: totalGenerated / calendar.length,
    dailySolarDirectKwh: solarDirect / calendar.length, dailyBatterySolarKwh: solarBatteryDischarge / calendar.length,
    dailyBatteryGridKwh: flatRows.reduce((sum, row) => sum + row.batteryDischargeGrid, 0) / calendar.length,
    dailyArbitrageChargeKwh: chargedGrid / calendar.length, dailyArbitrageDischargeKwh: flatRows.reduce((sum, row) => sum + row.batteryDischargeGrid, 0) / calendar.length,
    solarDirectPeakKwh: flatRows.reduce((sum, row) => sum + (row.isPeakHour ? row.usefulGeneration : 0), 0),
    solarDirectOffPeakKwh: flatRows.reduce((sum, row) => sum + (!row.isPeakHour ? row.usefulGeneration : 0), 0),
    batterySolarPeakKwh: flatRows.reduce((sum, row) => sum + (row.isPeakHour ? row.batteryDischargeSolar : 0), 0),
    batterySolarOffPeakKwh: flatRows.reduce((sum, row) => sum + (!row.isPeakHour ? row.batteryDischargeSolar : 0), 0),
    solarDirectSavings: annualSolarDirectSavings * energyAdjustment / 12,
    batterySolarSavings: annualBatterySolarSavings * energyAdjustment / 12,
    peakShavingSavings: annualDemandSavings / 12,
    arbitrageBenefit: annualArbitrageBenefit * energyAdjustment / 12,
    arbitrageCost: annualArbitrageCost * energyAdjustment / 12,
    arbitrageNetSavings: (annualArbitrageBenefit - annualArbitrageCost) * energyAdjustment / 12,
    grossMonthlySavings: rawSavingsBeforeCap / 12, monthlySavings: annualSavings / 12, annualSavings,
    dailySavings: annualSavings / calendar.length, currentMonthlyBill: inputs.tariff.currentMonthlyBill,
    savingsCapApplied, savingsCapCut, savingsCapPercent: inputs.tariff.currentMonthlyBill > 0 ? annualBillSavings / 12 / inputs.tariff.currentMonthlyBill * 100 : 0,
    originalPeakDemandKw: Math.max(0, ...months.map(month => month.measuredDemandNoSystemKw)),
    reducedPeakDemandKw: Math.max(0, ...months.map(month => month.measuredDemandKw)),
    demandReductionKw: Math.max(0, months.reduce((s, m) => s + (m.measuredDemandNoSystemKw - m.measuredDemandKw), 0) / Math.max(1, months.length)), 
    peakDeficitKwh: flatRows.filter(row => row.isPeakHour).reduce((sum, row) => sum + row.gridImport, 0),
    peakCoveragePercent: totalConsumed > 0 ? Math.min(100, (1 - gridImport / totalConsumed) * 100) : 0,
    gridEnergySaved: Math.max(0, totalConsumed - gridImport),
    generatorEnergySavings: annualGeneratorEnergy * energyAdjustment / 12,
    generatorFuelCostMonthly: annualFuelCost / 12,
  }
  // Com gerador ligado, ele entra nos dois cenários com sistema (e o nome diz isso); "Sem sistema" fica sem ele.
  const withGenerator = gen.enabled && gen.nominalPower > 0 ? ' + gerador' : ''
  const scenarios: { none: ScenarioResult; pvOnly: ScenarioResult; pvBess: ScenarioResult } = {
    none: { label: 'Sem sistema', annualSavings: 0, monthlySavings: 0, annualBillBefore: baselineBill, annualBillAfter: baselineBill, dischargedKwh: 0 },
    pvOnly: { label: `Só FV${withGenerator}`, annualSavings, monthlySavings: annualSavings / 12, annualBillBefore: baselineBill, annualBillAfter: actualBill, dischargedKwh: discharged },
    pvBess: { label: `FV + bateria${withGenerator}`, annualSavings, monthlySavings: annualSavings / 12, annualBillBefore: baselineBill, annualBillAfter: actualBill, dischargedKwh: discharged },
  }
  const emptyResults: SimulationResults = {
    hourlyData: selectedDay.hourlyData, days, months,
    totalGenerated, totalConsumed, clippingLoss: 0, solarDirectConsumption: solarDirect, solarBatteryCharge: chargedSolar, gridBatteryCharge: chargedGrid,
    batteryLosses: chargedSolar + chargedGrid - discharged - ((days.at(-1)!.endSoc - days[0].startSoc) / 100 * inputs.battery.capacity * (inputs.battery.quantity ?? 1)), storageVariationKwh: (days.at(-1)!.endSoc - days[0].startSoc) / 100 * inputs.battery.capacity * (inputs.battery.quantity ?? 1),
    selfConsumption: solarDirect + solarBatteryDischarge, selfConsumptionPercent: totalGenerated > 0 ? (solarDirect + solarBatteryDischarge) / totalGenerated * 100 : 0, curtailedEnergy: curtailed, curtailedPercent: totalGenerated > 0 ? curtailed / totalGenerated * 100 : 0,
    storedEnergy: chargedSolar + chargedGrid, dischargedEnergy: discharged, generatorEnergy: flatRows.reduce((s, r) => s + r.generatorOutput, 0),
    generatorFuelLiters: months.reduce((s, m) => s + m.generatorFuelLiters, 0), generatorFuelCost: annualFuelCost,
    generatorHours: flatRows.filter((r) => r.generatorOutput > 0).length, generatorStarts: countStarts(flatRows),
    energyIndependence: totalConsumed > 0 ? (totalConsumed - gridImport) / totalConsumed * 100 : 0,
    potentialExport: flatRows.reduce((s, r) => s + r.gridExport, 0), effectivelyUsed: solarDirect + discharged, gridImport, gridExport: flatRows.reduce((s, r) => s + r.gridExport, 0), economic: annualEconomic,
    sizing: { requiredEnergy: 0, correctedEnergy: 0, batteryCount: 0, requiredPower: 0, totalCapacity: 0, systemVoltage: 0, peakCurrent: 0, warnings: [] },
    // Ciclo equivalente = kWh descarregados ÷ capacidade útil (a mesma definição do fluxo de caixa, lib/finance.ts).
    warnings: [], cyclesPerDay: batteryUsableKwh(inputs.battery) > 0 ? discharged / batteryUsableKwh(inputs.battery) / calendar.length : 0,
    chargeInputKwh: chargedSolar + chargedGrid, gridChargeShortfallKwh: days.reduce((s, d) => s + d.gridChargeShortfallKwh, 0), scenarios,
  }
  if (includeScenarios) {
    const noSystem = simulateYear({ ...inputs, analysisMode: 'load-only', battery: { ...inputs.battery, enabled: false }, generator: { ...inputs.generator, enabled: false } }, year, false)
    const pvOnly = simulateYear({ ...inputs, analysisMode: 'pv-only', battery: { ...inputs.battery, enabled: false } }, year, false)
    const pvBess = inputs.battery.enabled
      ? simulateYear({ ...inputs, analysisMode: 'pv-bess' }, year, false)
      : pvOnly
    const toScenario = (label: string, result: YearResult): ScenarioResult => {
      const annualBillBefore = result.months.reduce((sum, month) => sum + month.billBefore.total, 0)
      const annualBillAfter = result.months.reduce((sum, month) => sum + month.billAfter.total, 0)
      const annualSavings = result.months.reduce((sum, month) => sum + month.savings, 0)
      return { label, annualSavings, monthlySavings: annualSavings / 12, annualBillBefore, annualBillAfter, dischargedKwh: result.dischargedEnergy }
    }
    scenarios.none = toScenario('Sem sistema', noSystem)
    scenarios.pvOnly = toScenario(`Só FV${withGenerator}`, pvOnly)
    scenarios.pvBess = toScenario(`FV + bateria${withGenerator}`, pvBess)
    // Quanto o gerador muda a economia: a mesma simulação sem ele (inclui o efeito na demanda e na trava).
    if (withGenerator && inputs.analysisMode !== 'load-only') {
      const noGenerator = simulateYear({ ...inputs, generator: { ...inputs.generator, enabled: false } }, year, false)
      emptyResults.generatorNetSavings = annualSavings - noGenerator.economic.annualSavings
    }
  }
  emptyResults.economic.annualSolarSavings = scenarios.pvOnly.annualSavings
  emptyResults.economic.annualBatterySavings = scenarios.pvBess.annualSavings - scenarios.pvOnly.annualSavings
  const warnings = validateInputs(inputs, emptyResults)
  emptyResults.warnings = warnings
  return { ...emptyResults, days, months, selectedDay, warnings, cyclesPerDay: emptyResults.cyclesPerDay ?? 0, chargeInputKwh: chargedSolar + chargedGrid, gridChargeShortfallKwh: emptyResults.gridChargeShortfallKwh ?? 0, scenarios }
}
