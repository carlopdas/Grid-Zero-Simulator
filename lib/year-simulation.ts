import type { AnalysisMode, DayInfo, DayResult, EconomicResults, GridMode, HourlySimulationResult, MonthAgg, ScenarioResult, SimulationInputs, SimulationResults, TariffConfig, YearResult } from './grid-zero-types'
import { buildYear, getDayBaseLoad, referenceYearOf } from './calendar'
import { computeBill } from './bill'
import { validateInputs } from './validation'
import { generatorDispatch, generatorFuelLiters, resolveGenerator } from './generator'
import { batteryUsableKwh, effectiveMinSoc } from './finance'
import { batteryBankKwh } from './energy-flow'
import { dayGeneration, resolveGeneration } from './generation'

const inside = (hour: number, start: number, end: number) => {
  const center = hour + 0.5
  return start <= end ? center >= start && center < end : center >= start || center < end
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? n : min))
// Dia simulado com a energia guardada no fim, separada por origem, para passar ao dia seguinte.
// startSolarKwh: energia de origem solar guardada no início do dia (para o autoconsumo do ano, achado N1).
export type DayResultWithSplit = DayResult & { endSolarKwh?: number; endGridKwh?: number; startSolarKwh?: number }
const zeroEconomic = (): EconomicResults => ({ dailyGeneration: 0, dailySolarDirectKwh: 0, dailyBatterySolarKwh: 0, dailyBatteryGridKwh: 0, dailyArbitrageChargeKwh: 0, dailyArbitrageDischargeKwh: 0, solarDirectPeakKwh: 0, solarDirectOffPeakKwh: 0, batterySolarPeakKwh: 0, batterySolarOffPeakKwh: 0, solarDirectSavings: 0, batterySolarSavings: 0, peakShavingSavings: 0, arbitrageBenefit: 0, arbitrageCost: 0, arbitrageNetSavings: 0, grossMonthlySavings: 0, monthlySavings: 0, annualSavings: 0, dailySavings: 0, currentMonthlyBill: 0, savingsCapApplied: false, savingsCapPercent: 0, originalPeakDemandKw: 0, reducedPeakDemandKw: 0, demandReductionKw: 0, paybackYears: 0, paybackDiscounted: 0, roi: 0, lcoe: 0, irr: 0, npv: 0, peakLoadKwh: 0, peakDeficitKwh: 0, peakCoveragePercent: 0, gridEnergySaved: 0 })

// Estratégias da bateria (item 2 do plano, 23/12/2026), conforme o texto da aba Bateria:
// - arbitragem desligada ou "solar_only": carrega só com excedente solar e descarrega para autoconsumo a qualquer hora;
// - "auto_optimization": carrega com excedente solar e pela rede na janela de carga até o SOC alvo no início
//   da ponta, e descarrega só na ponta;
// - "arbitrage_only": carrega só pela rede na janela de carga e descarrega só na ponta.
// A origem da energia guardada (solar ou rede) passa de um dia para o outro (startSplit / endSolarKwh, endGridKwh).
// A recarga pela rede é distribuída pelas horas da janela de carga que faltam até o início da PRÓXIMA ponta,
// contando os dias seguintes (windowHoursAfterToday); assim o sol do fim de semana entra antes da rede.
// Ainda não usa a previsão de sol do próprio dia para reduzir a compra (M1). Uma opção para isso foi feita no item 11e
// e reprovada três vezes na revisão independente: em parte dos casos encarecia a fatura. Fica como limitação.
// Opção do item 11e, desligada por padrão: solarForPeak (M2), sem compra da rede, guarda o sol para a ponta: nos dias
// com ponta, a bateria só descarrega na ponta.
export function simulateDay(inputs: SimulationInputs, day: DayInfo, load24: number[], gen24: number[], startSoc: number, startSplit?: { solar: number; grid: number }, windowHoursAfterToday = 0): DayResultWithSplit {
  const { battery, tariff, generator, analysisMode } = inputs
  const quantity = Math.max(1, battery.quantity ?? 1)
  const capacity = Math.max(0, battery.capacity * quantity)
  const eta = Math.sqrt(clamp((battery.efficiency ?? 90) / 100, 0.0001, 1))
  const minSoc = effectiveMinSoc(battery)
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
  const startSolarKwh = solarStorage
  const peakOnlyDischarge = gridCharging
  // M2 (item 11e): sem compra da rede, guarda o sol para a ponta nos dias que têm ponta.
  const holdSolarForPeak = Boolean(battery.solarForPeak) && tariff.enabled && !gridCharging && solarCharging
  // Sobra solar depois da bateria (item 5): em Grid Zero é cortada; com injeção vai para a rede e vira crédito.
  const injection = tariff.gridMode === 'net-metering'
  const firstPeakHour = Array.from({ length: 24 }, (_, h) => h).find(h => tariff.enabled && day.isBusinessDay && inside(h, tariff.peakHours.start, tariff.peakHours.end))
  let discharged = 0, shortfall = 0, chargedToday = 0
  const hourlyData: HourlySimulationResult[] = []
  const chargeWindow = Array.from({ length: 24 }, (_, h) => h).filter(h => inside(h, battery.chargeWindowStart ?? 21, battery.chargeWindowEnd ?? 18) && !(tariff.enabled && day.isBusinessDay && inside(h, tariff.peakHours.start, tariff.peakHours.end)))
  // Item 11d: a descarga segue a ponta da tarifa; os campos de janela de descarga da bateria não entram mais.
  // Aqui só serve para a carga fora da janela não cair no horário da ponta, também nos dias sem ponta.
  const dischargeWindow = (hour: number) => inside(hour, tariff.peakHours.start, tariff.peakHours.end)
  const target = Math.min(battery.targetSocAtPeakStart ?? 95, maxSoc)
  for (let hour = 0; hour < 24; hour++) {
    const load = day.operates ? Math.max(0, load24[hour] ?? 0) : 0
    const generated = analysisMode === 'load-only' ? 0 : Math.max(0, gen24[hour] ?? 0)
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
    const shouldDischarge = holdSolarForPeak ? firstPeakHour === undefined || isPeakHour : !peakOnlyDischarge || isPeakHour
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
    const surplus = Math.max(0, solarExcess)
    const gridExport = injection ? surplus : 0
    const batteryCharge = chargeSolar + chargeGrid
    const curtailed = injection ? 0 : surplus
    hourlyData.push({ hour, originalGeneration: generated, clippedGeneration: clipped, usefulGeneration: solarDirect, load, curtailed, soc: bessActive ? clamp(soc, minSoc, maxSoc) : 0, socSolar: capacity > 0 ? solarStorage / capacity * 100 : 0, socGrid: capacity > 0 ? gridStorage / capacity * 100 : 0, batteryCharge, batteryChargeSolar: chargeSolar, batteryChargeGrid: chargeGrid, batteryDischarge: discharge, batteryDischargeSolar: dischargeSolar, batteryDischargeGrid: dischargeGrid, generatorOutput, deficit: Math.max(0, remaining), gridExport, gridImport, isPeakHour })
  }
  if (battery.enabled && analysisMode === 'pv-bess' && gridCharging && firstPeakHour === 0 && stableStart < target - 1) shortfall += Math.max(0, (target - stableStart) / 100 * capacity / eta)
  return { day, hourlyData, startSoc: stableStart, endSoc: clamp(soc, minSoc, maxSoc), gridChargeShortfallKwh: shortfall, endSolarKwh: solarStorage, endGridKwh: gridStorage, startSolarKwh }
}

export function solveStableStart(inputs: SimulationInputs, day: DayInfo, load24: number[], gen24: number[], windowHoursAfterToday = 0): { soc: number; iterations: number; stable: boolean; split?: { solar: number; grid: number } } {
  const { battery } = inputs
  const minimum = effectiveMinSoc(battery)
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

// Partidas do gerador: horas ligadas cuja hora anterior estava desligada. O ano se repete, então a hora
// anterior a 01/01 0h é 31/12 23h; ligado o ano inteiro conta uma partida.
function countStarts(rows: HourlySimulationResult[]): number {
  const on = rows.map((row) => row.generatorOutput > 0)
  const starts = on.filter((value, i) => value && !on[(i - 1 + on.length) % on.length]).length
  return starts === 0 && on.some(Boolean) ? 1 : starts
}
function scenarioLabel(mode: AnalysisMode): string { return mode === 'load-only' ? 'Sem sistema' : mode === 'pv-only' ? 'Só FV' : 'FV + bateria' }

// Créditos de energia injetada (item 5; Lei 14.300/2022, art. 12 e 13). Cada mês, a energia injetada num posto
// abate primeiro o consumo do mesmo posto; a sobra abate o outro posto pela relação das tarifas de energia (TE)
// dos dois postos, e o que ainda sobra fica como crédito para os meses seguintes.
export interface CreditFactors { offPeakToPeak: number; peakToOffPeak: number; fromTe: boolean }
export function creditFactors(tariff: TariffConfig): CreditFactors {
  const tePeak = tariff.tePeak ?? 0
  const teOffPeak = tariff.teOffPeak ?? 0
  if (tePeak > 0 && teOffPeak > 0) return { offPeakToPeak: teOffPeak / tePeak, peakToOffPeak: tePeak / teOffPeak, fromTe: true }
  // Sem as TE por posto: da fora ponta para a ponta usa a relação das tarifas totais, que dá menos crédito do
  // que a das TE; da ponta para a fora ponta, 1 para 1. O aviso credit-te-missing pede as TE.
  const ratio = tariff.peakRate > 0 ? Math.min(1, Math.max(0, tariff.offPeakRate / tariff.peakRate)) : 1
  return { offPeakToPeak: ratio, peakToOffPeak: 1, fromTe: false }
}
export interface CreditMonthInput { importPeak: number; importOffPeak: number; exportPeak: number; exportOffPeak: number }
export interface CreditMonthResult { compensatedPeak: number; compensatedOffPeak: number; crossKwh: number; balancePeak: number; balanceOffPeak: number }
export function compensateMonths(months: CreditMonthInput[], factors: CreditFactors, start = { peak: 0, offPeak: 0 }): CreditMonthResult[] {
  let balancePeak = Math.max(0, start.peak), balanceOffPeak = Math.max(0, start.offPeak)
  return months.map((m) => {
    let creditPeak = balancePeak + Math.max(0, m.exportPeak)
    let creditOffPeak = balanceOffPeak + Math.max(0, m.exportOffPeak)
    let compensatedPeak = Math.min(Math.max(0, m.importPeak), creditPeak)
    creditPeak -= compensatedPeak
    let compensatedOffPeak = Math.min(Math.max(0, m.importOffPeak), creditOffPeak)
    creditOffPeak -= compensatedOffPeak
    let crossKwh = 0
    const missingPeak = Math.max(0, m.importPeak) - compensatedPeak
    if (missingPeak > 0 && creditOffPeak > 0 && factors.offPeakToPeak > 0) {
      const used = Math.min(creditOffPeak, missingPeak / factors.offPeakToPeak)
      creditOffPeak -= used
      compensatedPeak += used * factors.offPeakToPeak
      crossKwh += used * factors.offPeakToPeak
    }
    const missingOffPeak = Math.max(0, m.importOffPeak) - compensatedOffPeak
    if (missingOffPeak > 0 && creditPeak > 0 && factors.peakToOffPeak > 0) {
      const used = Math.min(creditPeak, missingOffPeak / factors.peakToOffPeak)
      creditPeak -= used
      compensatedOffPeak += used * factors.peakToOffPeak
      crossKwh += used * factors.peakToOffPeak
    }
    balancePeak = creditPeak
    balanceOffPeak = creditOffPeak
    return { compensatedPeak, compensatedOffPeak, crossKwh, balancePeak, balanceOffPeak }
  })
}
// Ano típico: o ano se repete, então janeiro começa com os créditos que sobram em dezembro de uma primeira volta.
export function compensateYear(months: CreditMonthInput[], factors: CreditFactors): { months: CreditMonthResult[]; start: { peak: number; offPeak: number }; unusedKwh: number } {
  const first = compensateMonths(months, factors)
  const last = first.at(-1)
  const start = { peak: last?.balancePeak ?? 0, offPeak: last?.balanceOffPeak ?? 0 }
  const result = compensateMonths(months, factors, start)
  const end = result.at(-1)
  const unusedKwh = Math.max(0, (end?.balancePeak ?? 0) + (end?.balanceOffPeak ?? 0) - start.peak - start.offPeak)
  return { months: result, start, unusedKwh }
}

export function simulateYear(inputs: SimulationInputs, year = referenceYearOf(inputs.tariff), includeScenarios = true): YearResult {
  const calendar = buildYear(year, inputs.tariff, inputs.consumption)
  const gen = resolveGenerator(inputs.generator)
  const daysInMonth = Array.from({ length: 12 }, (_, m) => calendar.filter(day => day.month === m))
  const monthLoadBase = daysInMonth.map(days => days.reduce((sum, day) => sum + getDayBaseLoad(inputs.consumption, day).reduce((a, b) => a + b, 0), 0))
  const weekly = inputs.consumption.weekly
  const monthlyLoadScale = daysInMonth.map((_, month) => weekly?.monthlyMode === 'kwh'
    ? ((weekly.monthlyKwh[month] ?? 0) / (monthLoadBase[month] || 1))
    : (weekly?.monthlyFactor[month] ?? 1))
  const makeLoad = (day: DayInfo) => getDayBaseLoad(inputs.consumption, day).map(value => value * monthlyLoadScale[day.month])
  // Geração de cada dia pela conta única de lib/generation.ts (item 11c): energia do mês pelo modo escolhido e curva
  // pelo sol do local, ou a série importada do ano hora a hora. Os totais guardados no projeto não são lidos.
  const resolvedGeneration = resolveGeneration(inputs.generation, year)
  const makeGeneration = (day: DayInfo) => dayGeneration(resolvedGeneration, inputs.generation, day.month, Number(day.date.slice(8, 10)), daysInMonth[day.month].length)
  // horas da janela de carga nos dias seguintes até o início da próxima ponta
  const windowHours = (day: DayInfo, before?: number) => Array.from({ length: 24 }, (_, h) => h).filter(h => inside(h, inputs.battery.chargeWindowStart ?? 21, inputs.battery.chargeWindowEnd ?? 18) && !(inputs.tariff.enabled && day.isBusinessDay && inside(h, inputs.tariff.peakHours.start, inputs.tariff.peakHours.end)) && (before === undefined || h < before)).length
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
  const gridMode: GridMode = inputs.tariff.gridMode === 'net-metering' ? 'net-metering' : 'zero-export'
  const rowsByMonth = daysInMonth.map((_, month) => days.filter(result => result.day.month === month).flatMap(result => result.hourlyData))
  const sumRows = (rows: HourlySimulationResult[], pick: (row: HourlySimulationResult) => number) => rows.reduce((s, row) => s + pick(row), 0)
  const energyByMonth = rowsByMonth.map((rows) => ({
    importPeak: sumRows(rows, (row) => row.isPeakHour ? row.gridImport : 0),
    importOffPeak: sumRows(rows, (row) => !row.isPeakHour ? row.gridImport : 0),
    exportPeak: sumRows(rows, (row) => row.isPeakHour ? row.gridExport : 0),
    exportOffPeak: sumRows(rows, (row) => !row.isPeakHour ? row.gridExport : 0),
  }))
  const factors = creditFactors(inputs.tariff)
  const credits = gridMode === 'net-metering' ? compensateYear(energyByMonth, factors) : null
  const months: MonthAgg[] = daysInMonth.map((monthDays, month) => {
    const rows = rowsByMonth[month]
    const { importPeak, importOffPeak, exportPeak, exportOffPeak } = energyByMonth[month]
    const load = sumRows(rows, (row) => row.load)
    const loadPeak = sumRows(rows, (row) => row.isPeakHour ? row.load : 0)
    const loadOffPeak = load - loadPeak
    const measuredDemandKw = rows.reduce((max, row) => Math.max(max, row.gridImport), 0)
    const measuredDemandNoSystemKw = rows.reduce((max, row) => Math.max(max, row.load), 0)
    const generationOriginal = sumRows(rows, (row) => row.originalGeneration)
    const generationUseful = sumRows(rows, (row) => row.usefulGeneration)
    const curtailed = sumRows(rows, (row) => row.curtailed)
    const clippingLoss = sumRows(rows, (row) => row.originalGeneration - row.clippedGeneration)
    const chargeSolar = sumRows(rows, (row) => row.batteryChargeSolar)
    const chargeGrid = sumRows(rows, (row) => row.batteryChargeGrid)
    const discharge = sumRows(rows, (row) => row.batteryDischarge)
    const credit = credits?.months[month]
    const compensatedPeak = credit?.compensatedPeak ?? 0
    const compensatedOffPeak = credit?.compensatedOffPeak ?? 0
    const before = computeBill({ importPeak: loadPeak, importOffPeak: loadOffPeak, measuredDemandKw: measuredDemandNoSystemKw }, inputs.tariff, year)
    const after = computeBill({ importPeak, importOffPeak, measuredDemandKw, compensatedPeak, compensatedOffPeak }, inputs.tariff, year)
    const generatorKwh = sumRows(rows, (row) => row.generatorOutput)
    const generatorLiters = rows.reduce((s, row) => s + generatorFuelLiters(gen, row.generatorOutput), 0)
    const billSavings = before.total - after.total
    return { month, days: monthDays.length, businessDays: monthDays.filter(day => day.isBusinessDay).length, load, loadPeak, loadOffPeak, generationOriginal, generationUseful, curtailed, chargeSolar, chargeGrid, discharge, importPeak, importOffPeak, measuredDemandKw, measuredDemandNoSystemKw, billBefore: before, billAfter: after, billSavings, generatorKwh, generatorFuelLiters: generatorLiters, generatorFuelCost: generatorLiters * gen.fuelPricePerLiter, savings: billSavings,
      clippingLoss, exportPeak, exportOffPeak, compensatedPeak, compensatedOffPeak, creditBalanceKwh: (credit?.balancePeak ?? 0) + (credit?.balanceOffPeak ?? 0) }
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
  const gridExport = flatRows.reduce((s, row) => s + row.gridExport, 0)
  const clippingLoss = flatRows.reduce((s, row) => s + row.originalGeneration - row.clippedGeneration, 0)
  // Achado N1: a energia solar que já estava guardada no início do ano (SOC inicial) e não foi reposta no fim
  // não é sol deste ano; sai do autoconsumo.
  const bessOn = inputs.battery.enabled && inputs.analysisMode === 'pv-bess'
  const eta = Math.sqrt(clamp((inputs.battery.efficiency ?? 90) / 100, 0.0001, 1))
  const solarFromBeforeYear = bessOn ? eta * Math.max(0, (days[0].startSolarKwh ?? 0) - (days.at(-1)!.endSolarKwh ?? 0)) : 0
  const solarBatteryUsed = Math.max(0, solarBatteryDischarge - solarFromBeforeYear)
  const selfConsumed = solarDirect + solarBatteryUsed
  const compensatedEnergy = months.reduce((s, m) => s + m.compensatedPeak + m.compensatedOffPeak, 0)
  const lineValue = (bill: MonthAgg['billAfter'], key: string) => bill.lines.find((line) => line.key === key)?.value ?? 0
  const annualFioB = months.reduce((s, m) => s + lineValue(m.billAfter, 'fioB'), 0)
  const annualCompensationValue = months.reduce((s, m) => s + m.compensatedPeak * inputs.tariff.peakRate + m.compensatedOffPeak * inputs.tariff.offPeakRate, 0)
  // A trava vale para a fatura; o diesel é um custo fora da fatura e sai depois dela.
  const rawSavingsBeforeCap = months.reduce((sum, month) => sum + month.billSavings, 0)
  const savingsLimit = Math.max(0, inputs.tariff.currentMonthlyBill - (inputs.tariff.minimumMonthlyBillCost ?? 0))
  const savingsCapApplied = inputs.tariff.currentMonthlyBill > 0 && rawSavingsBeforeCap / 12 > savingsLimit
  const savingsCapCut = savingsCapApplied ? rawSavingsBeforeCap / 12 - savingsLimit : 0
  if (savingsCapApplied && rawSavingsBeforeCap > 0) {
    // Achado M10: a parte cortada pela trava volta para a fatura nova, numa linha própria, para que fatura atual
    // menos fatura nova seja a economia mostrada, mês a mês. O corte se divide só entre os meses com economia, na
    // proporção dela: um mês em que o sistema aumenta a fatura fica como está (antes a escala reduzia também a perda).
    const totalCut = rawSavingsBeforeCap - savingsLimit * 12
    const positive = months.reduce((sum, month) => sum + Math.max(0, month.billSavings), 0)
    const share = positive > 0 ? Math.min(1, totalCut / positive) : 0
    months.forEach((month) => {
      if (!(month.billSavings > 0)) return
      const cut = month.billSavings * share
      month.billSavings -= cut
      month.billAfter = { lines: [...month.billAfter.lines, { key: 'savingsCap', label: 'Ajuste da trava de economia', value: cut }], total: month.billAfter.total + cut }
    })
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
  const annualEnergyGross = annualSolarDirectSavings + annualBatterySolarSavings + annualArbitrageBenefit - annualArbitrageCost + annualGeneratorEnergy + annualCompensationValue - annualFioB
  const energyAdjustment = annualEnergyGross !== 0 ? (annualBillSavings - annualDemandSavings) / annualEnergyGross : 0
  const peakLoadKwh = flatRows.reduce((sum, row) => sum + (row.isPeakHour ? row.load : 0), 0)
  const peakImportKwh = flatRows.reduce((sum, row) => sum + (row.isPeakHour ? row.gridImport : 0), 0)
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
    // Ponta (item 7): cobertura = parte do consumo na ponta que não veio da rede. Antes era 1 − importação ÷
    // consumo do ano todo, e o relatório chamava isso de cobertura da ponta.
    peakLoadKwh: peakLoadKwh,
    peakDeficitKwh: peakImportKwh,
    peakCoveragePercent: peakLoadKwh > 0 ? Math.max(0, Math.min(100, (1 - peakImportKwh / peakLoadKwh) * 100)) : 0,
    gridEnergySaved: Math.max(0, totalConsumed - gridImport),
    generatorEnergySavings: annualGeneratorEnergy * energyAdjustment / 12,
    generatorFuelCostMonthly: annualFuelCost / 12,
    compensationSavings: annualCompensationValue * energyAdjustment / 12,
    fioBCostMonthly: annualFioB * energyAdjustment / 12,
  }
  // Com gerador ligado, ele entra nos dois cenários com sistema (e o nome diz isso); "Sem sistema" fica sem ele.
  const withGenerator = gen.enabled && gen.nominalPower > 0 ? ' + gerador' : ''
  const scenarios: { none: ScenarioResult; pvOnly: ScenarioResult; pvBess: ScenarioResult } = {
    none: { label: 'Sem sistema', annualSavings: 0, monthlySavings: 0, annualBillBefore: baselineBill, annualBillAfter: baselineBill, dischargedKwh: 0 },
    pvOnly: { label: `Só FV${withGenerator}`, annualSavings, monthlySavings: annualSavings / 12, annualBillBefore: baselineBill, annualBillAfter: actualBill, dischargedKwh: discharged },
    pvBess: { label: `FV + bateria${withGenerator}`, annualSavings, monthlySavings: annualSavings / 12, annualBillBefore: baselineBill, annualBillAfter: actualBill, dischargedKwh: discharged },
  }
  // Energia guardada no fim menos no início do ano, com o banco como o motor o usa (pelo menos 1 unidade; item 11).
  const storageChangeKwh = (days.at(-1)!.endSoc - days[0].startSoc) / 100 * batteryBankKwh(inputs.battery, inputs.analysisMode)
  const emptyResults: SimulationResults = {
    hourlyData: selectedDay.hourlyData, days, months,
    totalGenerated, totalConsumed, clippingLoss, solarDirectConsumption: solarDirect, solarBatteryCharge: chargedSolar, gridBatteryCharge: chargedGrid,
    batteryLosses: chargedSolar + chargedGrid - discharged - storageChangeKwh, storageVariationKwh: storageChangeKwh,
    selfConsumption: selfConsumed, selfConsumptionPercent: totalGenerated > 0 ? selfConsumed / totalGenerated * 100 : 0, curtailedEnergy: curtailed, curtailedPercent: totalGenerated > 0 ? curtailed / totalGenerated * 100 : 0,
    storedEnergy: chargedSolar + chargedGrid, dischargedEnergy: discharged, generatorEnergy: flatRows.reduce((s, r) => s + r.generatorOutput, 0),
    generatorFuelLiters: months.reduce((s, m) => s + m.generatorFuelLiters, 0), generatorFuelCost: annualFuelCost,
    generatorHours: flatRows.filter((r) => r.generatorOutput > 0).length, generatorStarts: countStarts(flatRows),
    energyIndependence: totalConsumed > 0 ? (totalConsumed - gridImport) / totalConsumed * 100 : 0,
    potentialExport: curtailed + gridExport, effectivelyUsed: solarDirect + discharged, gridImport, gridExport, economic: annualEconomic,
    gridMode, compensatedEnergy, unusedCreditsKwh: credits?.unusedKwh ?? 0, fioBCost: annualFioB,
    crossPostoCreditKwh: credits?.months.reduce((s, m) => s + m.crossKwh, 0) ?? 0, creditFromTe: factors.fromTe,
    // Ciclo equivalente = kWh descarregados ÷ capacidade útil (a mesma definição do fluxo de caixa, lib/finance.ts).
    warnings: [], cyclesPerDay: batteryUsableKwh(inputs.battery) > 0 ? discharged / batteryUsableKwh(inputs.battery) / calendar.length : 0,
    chargeInputKwh: chargedSolar + chargedGrid, gridChargeShortfallKwh: days.reduce((s, d) => s + d.gridChargeShortfallKwh, 0), scenarios,
  }
  if (includeScenarios) {
    // Item 13b (B1): o cenário que tem o mesmo modo da simulação principal é ela mesma (no modo só carga, o motor já
    // desliga bateria e gerador; fora do modo com bateria, ou com a bateria desligada, a bateria não entra).
    // Reaproveita o resultado em vez de simular o ano de novo.
    // tests/performance.test.ts confere que os cenários saem iguais aos simulados à parte.
    const main: Pick<YearResult, 'months' | 'dischargedEnergy'> = { months, dischargedEnergy: discharged }
    const noSystem = inputs.analysisMode === 'load-only'
      ? main
      : simulateYear({ ...inputs, analysisMode: 'load-only', battery: { ...inputs.battery, enabled: false }, generator: { ...inputs.generator, enabled: false } }, year, false)
    const pvOnly = inputs.analysisMode === 'pv-only' || (inputs.analysisMode === 'pv-bess' && !inputs.battery.enabled)
      ? main
      : simulateYear({ ...inputs, analysisMode: 'pv-only', battery: { ...inputs.battery, enabled: false } }, year, false)
    const pvBess = inputs.battery.enabled
      ? inputs.analysisMode === 'pv-bess' ? main : simulateYear({ ...inputs, analysisMode: 'pv-bess' }, year, false)
      : pvOnly
    const toScenario = (label: string, result: Pick<YearResult, 'months' | 'dischargedEnergy'>): ScenarioResult => {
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
