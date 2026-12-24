// Item 13c (achado B4): estado inicial da tela. Sem investimento não há payback; sem tarifa, sem investimento ou sem
// sistema, as telas de retorno dizem o que falta no lugar dos números (lib/finance-display.ts).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { batteryBankCost, buildCashFlow, buildScenarioFinance, financeForMode, findPaybackYear, resolveInvestment } from '../lib/finance'
import { comparisonScreen, comparisonView, financeGaps, investmentScreen } from '../lib/finance-display'
import { defaultBattery, defaultConsumption, defaultGeneration, defaultGenerator, defaultTariff } from '../lib/defaults'
import { DEFAULT_INVESTMENT } from '../lib/project-storage'
import { simulateYear } from '../lib/year-simulation'
import { validateInputs } from '../lib/validation'
import type { AnalysisMode, InvestmentConfig, SimulationInputs } from '../lib/grid-zero-types'

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

// A tela ao abrir: os mesmos valores que dashboard.tsx usa no useState.
const initialInputs: SimulationInputs = {
  consumption: defaultConsumption, generation: defaultGeneration, windowClipping: 100, battery: defaultBattery,
  generator: defaultGenerator, tariff: defaultTariff, analysisMode: 'pv-bess',
}

interface State { tariff: boolean; investment: number; battery: boolean; mode: AnalysisMode }
// As duas telas como o painel as monta: a mesma conta da Análise de Investimento e dos Três cenários.
function screens(state: State, besideInvestment = false) {
  const inputs: SimulationInputs = {
    ...initialInputs, analysisMode: state.mode,
    tariff: { ...defaultTariff, enabled: state.tariff }, battery: { ...defaultBattery, enabled: state.battery },
  }
  const result = simulateYear(inputs)
  const investment: InvestmentConfig = { ...DEFAULT_INVESTMENT, totalInvestment: state.investment }
  // As mesmas props que dashboard.tsx passa às duas telas.
  return {
    investment: investmentScreen({ economic: result.economic, battery: inputs.battery, investment, generation: inputs.generation, analysisMode: state.mode, scenarios: result.scenarios, tariffEnabled: state.tariff }).view,
    comparison: comparisonScreen({ scenarios: result.scenarios!, battery: inputs.battery, generation: inputs.generation, investment, analysisMode: state.mode, tariffEnabled: state.tariff, besideInvestment }),
  }
}
const card = (view: ReturnType<typeof comparisonView>, key: 'none' | 'pvOnly' | 'pvBess') => view.cards.find((entry) => entry.key === key)!

describe('payback sem investimento', () => {
  const flowWith = (totalInvestment: number, moduleSavings: number) => buildCashFlow({
    moduleSavings, batterySavings: 0, investment: { ...DEFAULT_INVESTMENT, totalInvestment }, battery: defaultBattery, generation: defaultGeneration, bessActive: false,
  })
  test('com economia e sem investimento: sem payback (antes 0,0 ano)', () => {
    const flow = flowWith(0, 12000)
    assert.equal(flow.paybackYear, null)
    assert.equal(flow.discountedPaybackYear, null)
    assert.equal(findPaybackYear(flow.flows), 0, 'a função sozinha ainda acha 0: quem decide é o fluxo')
  })
  test('sem economia e sem investimento: sem payback (antes 1,0 ano)', () => {
    assert.equal(flowWith(0, 0).paybackYear, null)
    assert.equal(flowWith(0, 0).discountedPaybackYear, null)
  })
  test('com investimento o payback não muda', () => {
    const flow = flowWith(80000, 12000)
    assert.equal(flow.paybackYear, findPaybackYear(flow.flows))
    assert.ok(flow.paybackYear !== null && flow.paybackYear > 5 && flow.paybackYear < 8)
  })
})

describe('financeGaps', () => {
  const base = { tariffEnabled: true, totalInvestment: 80000, flowInvestment: 80000, batteryCost: 75000 }
  const cases: Array<[string, Partial<typeof base> & { noSystem?: boolean }, string[]]> = [
    ['tudo informado', {}, []],
    ['sem tarifa', { tariffEnabled: false }, ['no-tariff']],
    ['sem investimento', { totalInvestment: 0, flowInvestment: 0 }, ['no-investment']],
    ['sem tarifa e sem investimento', { tariffEnabled: false, totalInvestment: 0, flowInvestment: 0 }, ['no-tariff', 'no-investment']],
    ['investimento inválido', { totalInvestment: Number.NaN, flowInvestment: Number.NaN }, ['no-investment']],
    ['total que não passa do banco de baterias', { totalInvestment: 50000, flowInvestment: 0 }, ['battery-takes-investment']],
    ['Apenas Carga: só a falta de sistema', { noSystem: true, tariffEnabled: false, totalInvestment: 0 }, ['no-system']],
  ]
  for (const [name, change, expected] of cases) test(name, () => assert.deepEqual(financeGaps({ ...base, ...change }), expected))
})

describe('tela inicial', () => {
  test('sem aviso falso de geração específica (achado B4; corrigido no item 11c) nem outro aviso', () => {
    const result = simulateYear(initialInputs)
    const warnings = validateInputs(initialInputs, result)
    assert.equal(warnings.some((warning) => warning.id === 'specific-yield'), false)
    assert.deepEqual(warnings.filter((warning) => warning.severity === 'warning' || warning.severity === 'error').map((warning) => warning.id), [])
    assert.deepEqual(result.warnings.map((warning) => warning.id), [])
  })
  test('tarifa desligada e investimento zero ao abrir', () => {
    assert.equal(defaultTariff.enabled, false)
    assert.equal(DEFAULT_INVESTMENT.totalInvestment, 0)
  })
})

describe('Análise de Investimento', () => {
  test('ao abrir: diz que faltam tarifa e investimento, sem gráfico, tabela nem economia em zero (antes 1,0 ano e Viável)', () => {
    const view = screens({ tariff: false, investment: 0, battery: false, mode: 'pv-bess' }).investment
    assert.deepEqual(view.gaps, ['no-tariff', 'no-investment'])
    assert.equal(view.payback, 'Sem tarifa')
    assert.equal(view.discountedPayback, 'Sem tarifa')
    assert.equal(view.viability, 'Sem tarifa')
    for (const value of [view.irr, view.npv, view.roi, view.profitabilityIndex, view.annualSavings, view.totalSavings]) assert.equal(value, '—')
    assert.equal(view.npvTone, 'muted')
    assert.equal(view.showChart, false)
    assert.equal(view.showTable, false)
    assert.equal(view.notes.length, 2)
    assert.match(view.notes[0], /tarifa está desligada/)
    assert.match(view.notes[1], /investimento total acima/)
  })
  test('tarifa desligada com investimento: nada calculado só com os custos', () => {
    const view = screens({ tariff: false, investment: 80000, battery: false, mode: 'pv-bess' }).investment
    assert.deepEqual(view.gaps, ['no-tariff'])
    assert.equal(view.npv, '—')
    assert.equal(view.viability, 'Sem tarifa')
    assert.equal(view.totalSavings, '—')
    assert.equal(view.showChart, false, 'o gráfico desenhava o VPL de −R$ 85 mil')
    assert.equal(view.showTable, false)
  })
  test('tarifa ligada sem investimento: a economia aparece; payback, TIR e VPL não', () => {
    const view = screens({ tariff: true, investment: 0, battery: true, mode: 'pv-bess' }).investment
    assert.deepEqual(view.gaps, ['no-investment'])
    assert.equal(view.payback, 'Sem investimento')
    assert.match(view.annualSavings, /^R\$ \d/)
    assert.notEqual(view.annualSavings, 'R$ 0')
    assert.equal(view.showChart, false)
    assert.equal(view.showTable, true)
  })
  test('tarifa e investimento: números como antes', () => {
    const view = screens({ tariff: true, investment: 80000, battery: true, mode: 'pv-bess' }).investment
    assert.deepEqual(view.gaps, [])
    assert.match(view.payback, /^\d+,\d anos$/, 'vírgula decimal (item 13e)')
    assert.match(view.irr, /%$/)
    assert.match(view.npv, /^R\$ -?\d{1,3}(\.\d{3})*k$/)
    assert.ok(view.viability === 'Viável' || view.viability === 'Inviável')
    assert.equal(view.showChart, true)
    assert.equal(view.notes.length, 0)
  })
  test('Só FV com a bateria ligada e total abaixo do banco: diz que o banco leva o investimento', () => {
    const view = screens({ tariff: true, investment: 50000, battery: true, mode: 'pv-only' }).investment
    assert.deepEqual(view.gaps, ['battery-takes-investment'])
    assert.equal(view.payback, 'Sem investimento')
    assert.equal(view.notes.length, 1)
    assert.match(view.notes[0], /O total \(R\$ 50\.000,00\) não passa do custo do banco \(R\$ 75\.000,00, aba Bateria\)/)
    assert.doesNotMatch(view.notes[0], /Informe o investimento/)
  })
  test('Apenas Carga: só diz que não há sistema, nem com investimento', () => {
    for (const investment of [0, 80000]) {
      const view = screens({ tariff: true, investment, battery: false, mode: 'load-only' }).investment
      assert.deepEqual(view.gaps, ['no-system'])
      assert.equal(view.payback, 'Sem sistema')
      assert.equal(view.viability, 'Sem sistema')
      assert.equal(view.notes.length, 1)
      assert.match(view.notes[0], /Apenas Carga/)
      assert.equal(view.showChart, false)
      assert.equal(view.showTable, false)
    }
  })
})

describe('Três cenários', () => {
  test('ao abrir: sem fatura nem economia em R$ 0,00, sem selo Melhor VPL nos dois (antes os dois ganhavam)', () => {
    const view = screens({ tariff: false, investment: 0, battery: false, mode: 'pv-bess' }).comparison
    for (const entry of view.cards) {
      assert.equal(entry.bill, '—')
      assert.equal(entry.savings, '—')
      assert.equal(entry.best, false)
    }
    assert.equal(card(view, 'pvOnly').finance?.payback, 'Sem tarifa')
    assert.equal(card(view, 'pvBess').finance?.npv, '—')
    assert.match(view.note ?? '', /tarifa está desligada/)
    assert.equal(view.batteryIncrement, null)
  })
  test('tarifa desligada com a bateria ligada: sem a frase do que a bateria acrescenta', () => {
    assert.equal(screens({ tariff: false, investment: 80000, battery: true, mode: 'pv-bess' }).comparison.batteryIncrement, null)
  })
  test('tarifa ligada sem investimento: frase do investimento na aba Resultados; na aba Econômico, quem explica é a Análise', () => {
    const state: State = { tariff: true, investment: 0, battery: true, mode: 'pv-bess' }
    const results = screens(state).comparison
    assert.match(results.note ?? '', /aba Econômico/)
    assert.equal(card(results, 'pvBess').finance?.payback, 'Sem investimento')
    assert.match(results.batteryIncrement ?? '', /^A bateria /)
    assert.equal(screens(state, true).comparison.note, null)
  })
  test('total abaixo do banco de baterias: só o FV + bateria vale, sem selo, e a frase fica nas duas abas', () => {
    const state: State = { tariff: true, investment: 50000, battery: true, mode: 'pv-bess' }
    const results = screens(state).comparison
    assert.equal(card(results, 'pvOnly').finance?.payback, 'Sem investimento')
    assert.notEqual(card(results, 'pvBess').finance?.npv, '—')
    assert.equal(results.cards.some((entry) => entry.best), false, 'um cenário sozinho não ganha "melhor"')
    assert.match(results.note ?? '', /O total \(R\$ 50\.000,00\) não passa do custo do banco \(R\$ 75\.000,00, aba Bateria\)/)
    assert.doesNotMatch(results.note ?? '', /Sem o investimento total/)
    assert.equal(screens(state, true).comparison.note, results.note, 'a Análise de Investimento mostra o FV + bateria e não explica o Só FV')
    assert.equal(screens({ ...state, mode: 'pv-only' }, true).comparison.note, null, 'no modo Só FV a Análise já explica')
  })
  test('empate de VPL (bateria desligada): nenhum selo', () => {
    const view = screens({ tariff: true, investment: 80000, battery: false, mode: 'pv-bess' }).comparison
    assert.equal(card(view, 'pvOnly').finance?.npv, card(view, 'pvBess').finance?.npv)
    assert.equal(view.cards.some((entry) => entry.best), false)
    assert.equal(view.batteryIncrement, null, 'sem bateria, sem a frase da bateria')
  })
  test('tarifa, investimento e bateria: um selo só, no maior VPL', () => {
    const view = screens({ tariff: true, investment: 80000, battery: true, mode: 'pv-bess' }).comparison
    assert.equal(view.cards.filter((entry) => entry.best).length, 1)
    assert.equal(view.note, null)
  })
  test('Apenas Carga: sem indicadores, sem selo e sem frase de investimento', () => {
    const view = screens({ tariff: true, investment: 80000, battery: false, mode: 'load-only' }).comparison
    assert.ok(view.cards.every((entry) => entry.finance === null && !entry.best))
    assert.equal(view.note, null)
  })
})

describe('telas (leitura do código)', () => {
  test('os dois cartões leem as funções testadas acima', () => {
    assert.match(source('components/grid-zero/investment-analysis.tsx'), /investmentScreen\(\{ economic, battery, investment, generation, analysisMode, scenarios, tariffEnabled \}\)/)
    assert.match(source('components/grid-zero/scenario-comparison.tsx'), /comparisonScreen\(\{ scenarios: results\.scenarios, battery, generation, investment, analysisMode, tariffEnabled, besideInvestment \}\)/)
    assert.match(source('components/grid-zero/investment-analysis.tsx'), /\{view\.showChart && \(/)
    assert.match(source('components/grid-zero/investment-analysis.tsx'), /\{view\.showTable && <Collapsible/)
  })
  test('o painel passa o estado da tarifa às três telas, e besideInvestment só na aba Econômico', () => {
    const code = source('components/grid-zero/dashboard.tsx')
    assert.equal((code.match(/tariffEnabled=\{tariff\.enabled\}/g) ?? []).length, 3)
    const economic = code.slice(code.indexOf('<TabsContent value="economic"'), code.indexOf('<TabsContent value="report"'))
    assert.equal((code.match(/besideInvestment/g) ?? []).length, 1)
    assert.match(economic, /<ScenarioComparison [^>]*besideInvestment/)
  })
  test('aba Simulação e Excel: sem tarifa, sem tarifa nem custo', () => {
    const code = source('components/grid-zero/simulation-tab.tsx')
    assert.match(code, /\n  const priced = tariff\.enabled\n/)
    assert.match(code, /\.\.\.\(priced \? \['Tarifa R\$\/kWh','Custo R\$'\] : \[\]\)/)
    assert.equal((code.match(/\{priced && <>/g) ?? []).length, 2, 'linha da hora e linha do total')
    assert.equal((code.match(/\.\.\.\(priced \? \{/g) ?? []).length, 5, 'Excel: hora, total, fatura do mês, economia do mês, tarifas das entradas')
  })
})
