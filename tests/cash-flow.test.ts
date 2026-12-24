// Fluxo de caixa único (item 4 do plano): C3, C4, A6 e A7.
// Modelo em docs/engineering/modelo-financeiro.md. A conta de referência abaixo é escrita à parte, sem lib/finance.ts.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { batteryLife, batteryReplacementYears, buildCashFlow, buildScenarioFinance, calculateIRR, calculateNPV, FINANCE_DEFAULTS, financeForMode, resolveInvestment, type CashFlowResult } from '../lib/finance'
import type { InvestmentConfig, SimulationInputs, YearResult } from '../lib/grid-zero-types'
import { simulateYear } from '../lib/year-simulation'
import { makeInputs, REFERENCE_YEAR, scenario, type CaseOptions } from './helpers/fixtures'
import { runScenario } from './helpers/checks'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`)
const INVESTMENT: InvestmentConfig = {
  totalInvestment: 900000, annualMaintenanceCost: 6000, annualInterestRate: 10, systemLifespan: 25, tariffInflation: 5,
  generalInflation: 4, batteryReplacementInterval: 12, inverterReplacementYear: 12, inverterReplacementCost: 50000,
}
const financeOf = (inputs: SimulationInputs, result: YearResult, investment: Partial<InvestmentConfig> = INVESTMENT) =>
  buildScenarioFinance({ scenarios: result.scenarios, battery: inputs.battery, generation: inputs.generation, investment })
const SCENARIO_OPTIONS: Record<string, CaseOptions> = { b: scenario('b').options, c2: scenario('c2').options }
const run = (o: CaseOptions, edit?: (i: SimulationInputs) => void) => {
  const inputs = makeInputs(o)
  edit?.(inputs)
  return { inputs, result: simulateYear(inputs, REFERENCE_YEAR, true) }
}

// O que a tabela mostra tem de dar os mesmos indicadores dos cartões.
function assertKpisMatchTable(f: CashFlowResult, label: string) {
  const r = f.discountRate
  f.rows.forEach((row, t) => near(row.flow, row.savings - row.maintenance - row.replacements + row.residual + (t === 0 ? -f.investment : 0), 1e-6, `${label} ano ${t}: fluxo`))
  near(f.rows.at(-1)!.discountedCumulative, f.npv, 1e-6, `${label}: VPL = último acumulado descontado`)
  near(f.npv, f.rows.reduce((s, row) => s + row.flow / (1 + r) ** row.year, 0), 1e-6, `${label}: VPL`)
  near(f.totalSavings, f.rows.reduce((s, row) => s + row.savings, 0), 1e-6, `${label}: economia total`)
  if (f.irr !== null) {
    // Relativo ao tamanho dos termos descontados: com a TIR perto de −100% eles passam de 10^20.
    const flows = f.rows.map((row) => row.flow)
    const scale = flows.reduce((s, v, t) => s + Math.abs(v) / (1 + f.irr!) ** t, 0)
    near(calculateNPV(f.irr, flows) / scale, 0, 1e-9, `${label}: TIR zera o VPL da tabela`)
  }
  // Payback: o ano em que o acumulado da tabela cruza zero, interpolado dentro do ano.
  const cross = (series: number[]) => {
    for (let t = 1; t < series.length; t++) if (series[t] >= 0) return series[t - 1] < 0 ? t - 1 + -series[t - 1] / (series[t] - series[t - 1]) : t
    return null
  }
  const simple = cross(f.rows.map((row) => row.cumulative))
  const discounted = cross(f.rows.map((row) => row.discountedCumulative))
  assert.equal(f.paybackYear === null, simple === null, `${label}: payback`)
  if (simple !== null) near(f.paybackYear!, simple, 1e-9, `${label}: payback simples`)
  assert.equal(f.discountedPaybackYear === null, discounted === null, `${label}: payback descontado`)
  if (discounted !== null) near(f.discountedPaybackYear!, discounted, 1e-9, `${label}: payback descontado`)
}

describe('fluxo de caixa único', () => {
  test('C4: o fluxo aplica o reajuste anual da tarifa à economia e a inflação geral à manutenção', () => {
    const inp = makeInputs()
    const cf = buildCashFlow({ moduleSavings: 100000, batterySavings: 0, investment: { ...INVESTMENT, tariffInflation: 8, generalInflation: 4, inverterReplacementYear: 0 }, battery: inp.battery, generation: inp.generation, bessActive: false })
    near(cf.rows[2].savings / cf.rows[1].savings, 0.995 * 1.08, 1e-12, 'economia ano 2 ÷ ano 1')
    near(cf.rows[2].maintenance / cf.rows[1].maintenance, 1.04, 1e-12, 'manutenção ano 2 ÷ ano 1')
    near(cf.rows[1].maintenance, 6000, 1e-9, 'manutenção do ano 1 em valor de hoje')
  })

  test('C3: ciclos = kWh descarregados ÷ capacidade útil, igual no motor, no fluxo e na tela da bateria', () => {
    const { inputs, result } = runScenario('b')
    const usable = 260 * (100 - 10) / 100 // SOC de 10% a 100%: 234 kWh úteis
    const f = financeOf(inputs, result)
    near(f.pvBess.annualBatteryCycles, result.dischargedEnergy / usable, 1e-9, 'ciclos do fluxo')
    near(result.cyclesPerDay * 365, result.dischargedEnergy / usable, 1e-9, 'ciclos do motor')
    near(result.scenarios.pvBess.dischargedKwh ?? Number.NaN, result.dischargedEnergy, 0, 'descarga do cenário')
    const screen = batteryLife(inputs.battery, resolveInvestment(INVESTMENT), result.scenarios.pvBess.dischargedKwh ?? 0)
    assert.equal(screen.lifeYears, f.pvBess.batteryLifeYears)
    assert.equal(screen.cyclesPerYear, f.pvBess.annualBatteryCycles)
  })

  test('tarifa em dobro não muda os ciclos (e dobra o ganho da bateria), com e sem arbitragem', () => {
    for (const id of ['b', 'c2']) {
      const base = runScenario(id)
      const doubled = run(SCENARIO_OPTIONS[id], (i) => {
        const t = i.tariff
        t.energyRate *= 2; t.te *= 2; t.tusd *= 2; t.peakRate *= 2; t.offPeakRate *= 2; t.demandRate *= 2
      })
      const a = financeOf(base.inputs, base.result).pvBess
      const b = financeOf(doubled.inputs, doubled.result).pvBess
      assert.ok(a.annualBatteryCycles > 50, `${id}: ciclos ${a.annualBatteryCycles}`)
      near(b.annualBatteryCycles, a.annualBatteryCycles, 1e-9, `${id}: ciclos`)
      near(b.batterySavings, 2 * a.batterySavings, 1e-6, `${id}: ganho da bateria`)
      assert.deepEqual(b.batteryReplacementYears, a.batteryReplacementYears)
    }
  })

  test('A6: ganho negativo da bateria entra negativo no fluxo, sem virar zero', () => {
    // Arbitragem sem diferença de preço entre ponta e fora ponta: a bateria compra da rede e perde na eficiência.
    const { inputs, result } = run({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' }, (i) => { i.tariff.peakRate = i.tariff.offPeakRate })
    const gain = result.scenarios.pvBess.annualSavings - result.scenarios.pvOnly.annualSavings
    assert.ok(gain < -1, `ganho da bateria ${gain.toFixed(2)}`)
    const f = financeOf(inputs, result, { ...INVESTMENT, inverterReplacementYear: 0 })
    near(f.pvBess.batterySavings, gain, 1e-9, 'ganho no fluxo')
    assert.ok(f.pvBess.rows[1].savings < f.pvOnly.rows[1].savings, 'economia do ano 1 com bateria abaixo da sem bateria')
    near(f.pvBess.rows[1].savings - f.pvOnly.rows[1].savings, gain, 1e-6, 'diferença no ano 1 = ganho (bateria nova)')
  })

  test('A7: o investimento do "Só FV" é o mesmo nas duas telas e desconta a bateria quando ela está ligada', () => {
    const { inputs, result } = runScenario('b')
    const input = { scenarios: result.scenarios, battery: inputs.battery, generation: inputs.generation, investment: INVESTMENT }
    const f = buildScenarioFinance(input)
    assert.equal(f.pvOnly.investment, 900000 - 260 * 1500)
    assert.equal(f.pvBess.investment, 900000)
    assert.equal(financeForMode('pv-only', f, input), f.pvOnly)
    assert.equal(financeForMode('pv-bess', f, input), f.pvBess)
    const off = buildScenarioFinance({ ...input, battery: { ...inputs.battery, enabled: false } })
    assert.equal(off.pvOnly.investment, 900000)
  })

  test('indicadores e tabela vêm da mesma série em todos os cenários', () => {
    for (const id of ['a', 'b', 'c1', 'c2', 'd', 'd2', 'e', 'g']) {
      const { inputs, result } = runScenario(id)
      const f = financeOf(inputs, result)
      assertKpisMatchTable(f.pvOnly, `${id} Só FV`)
      assertKpisMatchTable(f.pvBess, `${id} FV + bateria`)
    }
  })

  test('cenário b ano a ano contra a conta de referência (vida máxima de 12 anos, trocas nos anos 12 e 24, residual)', () => {
    const { inputs, result } = runScenario('b')
    const f = financeOf(inputs, result).pvBess
    const M = result.scenarios.pvOnly.annualSavings
    const B = result.scenarios.pvBess.annualSavings - M
    const cycles = result.dischargedEnergy / 234
    const loss = (30 / 6000) * cycles // pontos percentuais por ano
    const cost = 260 * 1500
    const ipca = (t: number) => 1.04 ** (t - 1)
    assert.equal(f.batteryLifeLimitedBy, 'max-age')
    assert.deepEqual(f.batteryReplacementYears, [12, 24])
    // Banco comprado no ano 24 (preço daquele ano), com 11 dos 12 anos de vida ainda pela frente no fim do ano 25.
    near(f.residualValue, cost * ipca(24) * 11 / 12, 1e-6, 'residual')
    const expected = [-900000]
    for (let t = 1; t <= 25; t++) {
      const installed = t > 24 ? 24 : t > 12 ? 12 : 0
      const health = Math.max(0.7, 1 - loss / 100 * (t - 1 - installed))
      const savings = (M * 0.98 * 0.995 ** (t - 1) + B * health) * 1.05 ** (t - 1)
      const maintenance = 6000 * ipca(t)
      const replacements = ((t === 12 ? cost + 50000 : 0) + (t === 24 ? cost : 0)) * ipca(t)
      const residual = t === 25 ? cost * ipca(24) * 11 / 12 : 0
      expected.push(savings - maintenance - replacements + residual)
    }
    expected.forEach((v, t) => near(f.flows[t], v, 1e-6, `ano ${t}`))
    near(f.npv, calculateNPV(0.1, expected), 1e-6, 'VPL')
    near(f.irr ?? Number.NaN, calculateIRR(expected) ?? Number.NaN, 1e-9, 'TIR')
  })

  test('troca pelos ciclos: vida menor que a máxima, troca no ano em que a vida acumulada se completa e bateria nova depois', () => {
    const { inputs, result } = runScenario('b')
    // Ciclos garantidos escolhidos para a vida dar cerca de 5,35 anos com a descarga do cenário b (item 11c: a curva
    // do dia mudou e a descarga junto; antes eram 600 ciclos fixos).
    const cycles = result.dischargedEnergy / 234
    const warranted = Math.round(5.35 * cycles)
    const battery = { ...inputs.battery, warrantedCycles: warranted }
    const f = buildScenarioFinance({ scenarios: result.scenarios, battery, generation: inputs.generation, investment: INVESTMENT }).pvBess
    const life = warranted / cycles
    assert.ok(life > 5.3 && life < 5.4, `vida ${life}`)
    assert.equal(f.batteryLifeLimitedBy, 'cycles')
    // 5,35 / 10,7 / 16,05 / 21,4 anos acumulados: trocas no fim dos anos 6, 11, 17 e 22 (e não 6, 12, 18, 24).
    assert.deepEqual(f.batteryReplacementYears, [6, 11, 17, 22])
    near(f.residualValue, 260 * 1500 * 1.04 ** 21 * (5 * life - 25) / life, 1e-6, 'residual')
    const B = f.batterySavings
    const tariff = (t: number) => 1.05 ** (t - 1)
    const moduleRow = (t: number) => result.scenarios.pvOnly.annualSavings * 0.98 * 0.995 ** (t - 1) * tariff(t)
    const loss = 30 / warranted * cycles / 100
    near(f.rows[6].savings, moduleRow(6) + B * Math.max(0.7, 1 - loss * 5) * tariff(6), 1e-6, 'ano 6, bateria no fim')
    near(f.rows[7].savings, moduleRow(7) + B * tariff(7), 1e-6, 'ano 7, bateria nova')
  })

  test('intervalo fixo ignora os ciclos; não há troca no último ano', () => {
    const { inputs, result } = runScenario('b')
    const fixed = buildScenarioFinance({ scenarios: result.scenarios, battery: { ...inputs.battery, replacementMode: 'fixed' }, generation: inputs.generation, investment: { ...INVESTMENT, batteryReplacementInterval: 10 } }).pvBess
    assert.equal(fixed.batteryLifeLimitedBy, 'fixed')
    assert.deepEqual(fixed.batteryReplacementYears, [10, 20])
    near(fixed.residualValue, 260 * 1500 * 1.04 ** 19 * 0.5, 1e-6, 'residual com 5 de 10 anos usados')
    assert.deepEqual(batteryReplacementYears(12, 24), [12])
    const end = buildScenarioFinance({ scenarios: result.scenarios, battery: inputs.battery, generation: inputs.generation, investment: { ...INVESTMENT, systemLifespan: 24 } }).pvBess
    assert.deepEqual(end.batteryReplacementYears, [12])
    near(end.residualValue, 0, 1e-9, 'bateria trocada no ano 12 chega ao fim no ano 24')
    const inverterAtEnd = buildScenarioFinance({ scenarios: result.scenarios, battery: inputs.battery, generation: inputs.generation, investment: { ...INVESTMENT, inverterReplacementYear: 25 } }).pvBess
    assert.equal(inverterAtEnd.inverterReplacementYear, null)
  })

  test('troca do inversor com o campo vazio: 10% do investimento total informado nos dois cenários, com a bateria ligada', () => {
    const { inputs, result } = runScenario('b')
    const empty = { ...INVESTMENT, inverterReplacementCost: undefined }
    const f = financeOf(inputs, result, empty)
    const expected = 90000 * 1.04 ** 11
    near(f.pvOnly.rows[12].replacements, expected, 1e-6, 'Só FV')
    near(f.pvBess.rows[12].replacements - 260 * 1500 * 1.04 ** 11, expected, 1e-6, 'FV + bateria (menos a troca da bateria)')
    assert.equal(resolveInvestment(empty).inverterReplacementCost, 90000, 'o que o campo mostra')
  })

  test('modo "Sem sistema": investimento informado, nenhuma economia', () => {
    const { inputs, result } = runScenario('b')
    const input = { scenarios: result.scenarios, battery: inputs.battery, generation: inputs.generation, investment: INVESTMENT }
    const f = financeForMode('load-only', buildScenarioFinance(input), input)
    assert.equal(f.investment, 900000)
    assert.ok(f.rows.every((row) => row.savings === 0))
    assert.equal(f.batteryLifeYears, null)
    near(f.rows[12].replacements, 50000 * 1.04 ** 11, 1e-6, 'só o inversor')
  })

  test('vida pelos ciclos ínfima: no mínimo 1 ano, uma troca por ano, sem travar', () => {
    const { inputs, result } = runScenario('b')
    const f = buildScenarioFinance({ scenarios: result.scenarios, battery: { ...inputs.battery, warrantedCycles: 1e-8 }, generation: inputs.generation, investment: INVESTMENT }).pvBess
    assert.equal(f.batteryLifeYears, 1)
    assert.deepEqual(f.batteryReplacementYears, Array.from({ length: 24 }, (_, i) => i + 1))
    assert.ok(f.flows.every(Number.isFinite))
    assert.deepEqual(batteryReplacementYears(1e-10, 25), [])
  })

  test('vida útil do sistema não inteira é arredondada', () => {
    const inp = makeInputs()
    const f = buildCashFlow({ moduleSavings: 100000, batterySavings: 0, investment: { ...INVESTMENT, systemLifespan: 24.6 }, battery: inp.battery, generation: inp.generation, bessActive: false })
    assert.equal(f.rows.length, 26)
  })

  test('bateria que não descarrega: zero ciclo, vida pela máxima, sem perda e sem NaN', () => {
    const inp = makeInputs({ mode: 'pv-bess', bess: true })
    const f = buildCashFlow({ moduleSavings: 100000, batterySavings: 0, investment: INVESTMENT, battery: inp.battery, generation: inp.generation, bessActive: true, annualDischargedKwh: 0 })
    assert.equal(f.annualBatteryCycles, 0)
    assert.equal(f.annualBatteryLossPercent, 0)
    assert.equal(f.batteryLifeYears, 12)
    assert.equal(f.batteryLifeLimitedBy, 'max-age')
    assert.ok(f.flows.every(Number.isFinite))
  })

  test('projeto antigo sem os campos novos usa os padrões da tela; valores inválidos ficam nos limites', () => {
    const r = resolveInvestment({ totalInvestment: 500000, annualMaintenanceCost: 2000, annualInterestRate: 8, systemLifespan: 25, tariffInflation: 3 })
    assert.equal(r.generalInflation, FINANCE_DEFAULTS.generalInflation)
    assert.equal(r.batteryReplacementInterval, FINANCE_DEFAULTS.batteryReplacementInterval)
    assert.equal(r.inverterReplacementYear, FINANCE_DEFAULTS.inverterReplacementYear)
    assert.equal(r.inverterReplacementCost, 50000)
    const bad = resolveInvestment({ totalInvestment: -1, annualMaintenanceCost: Number.NaN, annualInterestRate: Number.NaN, systemLifespan: 0, tariffInflation: -150, batteryReplacementInterval: -3, inverterReplacementYear: -2 })
    assert.equal(bad.totalInvestment, 0)
    assert.equal(bad.annualMaintenanceCost, 0)
    assert.equal(bad.annualInterestRate, FINANCE_DEFAULTS.annualInterestRate)
    assert.equal(bad.systemLifespan, 1)
    assert.equal(bad.tariffInflation, -99)
    assert.equal(bad.batteryReplacementInterval, 1)
    assert.equal(bad.inverterReplacementYear, 0)
  })
})
