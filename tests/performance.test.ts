// Item 13b (achado B1): menos simulações do ano por mudança, com os mesmos números.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SCENARIOS, makeInputs, REFERENCE_YEAR, type CaseOptions } from './helpers/fixtures'
import { simulateYear } from '../lib/year-simulation'
import type { ScenarioResult, SimulationInputs } from '../lib/grid-zero-types'

// Os cenários de comparação como eram feitos antes: cada um simulado à parte, sem reaproveitar a simulação principal.
function scenariosSimulatedApart(inputs: SimulationInputs) {
  const toScenario = (label: string, scenarioInputs: SimulationInputs): ScenarioResult => {
    const result = simulateYear(scenarioInputs, REFERENCE_YEAR, false)
    const annualBillBefore = result.months.reduce((sum, month) => sum + month.billBefore.total, 0)
    const annualBillAfter = result.months.reduce((sum, month) => sum + month.billAfter.total, 0)
    const annualSavings = result.months.reduce((sum, month) => sum + month.savings, 0)
    return { label, annualSavings, monthlySavings: annualSavings / 12, annualBillBefore, annualBillAfter, dischargedKwh: result.dischargedEnergy }
  }
  const main = simulateYear(inputs, REFERENCE_YEAR, true)
  const suffix = main.scenarios.pvOnly.label.replace('Só FV', '')
  const pvOnlyInputs = { ...inputs, analysisMode: 'pv-only' as const, battery: { ...inputs.battery, enabled: false } }
  return {
    none: toScenario('Sem sistema', { ...inputs, analysisMode: 'load-only', battery: { ...inputs.battery, enabled: false }, generator: { ...inputs.generator, enabled: false } }),
    pvOnly: toScenario(`Só FV${suffix}`, pvOnlyInputs),
    pvBess: inputs.battery.enabled ? toScenario(`FV + bateria${suffix}`, { ...inputs, analysisMode: 'pv-bess' }) : toScenario(`FV + bateria${suffix}`, pvOnlyInputs),
  }
}

const VARIANTS: { name: string; options: CaseOptions }[] = [
  ...SCENARIOS.map((s) => ({ name: `cenário ${s.id}`, options: s.options })),
  { name: 'só carga com bateria e gerador nas entradas', options: { mode: 'load-only', bess: true, genset: true } },
  { name: 'só FV com bateria ligada nas entradas', options: { mode: 'pv-only', bess: true } },
  { name: 'só FV com gerador', options: { mode: 'pv-only', genset: true } },
  { name: 'FV + bateria desligada no modo com bateria', options: { mode: 'pv-bess', bess: false } },
  { name: 'FV + bateria com injeção e gerador', options: { mode: 'pv-bess', bess: true, genset: true, gridMode: 'net-metering' } },
  { name: 'só carga com injeção', options: { mode: 'load-only', gridMode: 'net-metering' } },
]

describe('cenários de comparação iguais aos simulados à parte', () => {
  for (const variant of VARIANTS) {
    test(variant.name, () => {
      const inputs = makeInputs(variant.options)
      const result = simulateYear(inputs, REFERENCE_YEAR, true)
      assert.deepEqual(result.scenarios, scenariosSimulatedApart(inputs))
    })
  }
})

describe('gráfico mensal', () => {
  const chart = readFileSync(join(process.cwd(), 'components/grid-zero/monthly-chart.tsx'), 'utf8')
  const engine = readFileSync(join(process.cwd(), 'lib/simulation-engine.ts'), 'utf8')

  test('usa os meses da simulação da tela e, sem eles, simula o ano uma vez, sem os cenários', () => {
    assert.ok(!chart.includes('runMonthlySimulation'))
    assert.equal(chart.match(/simulateYear\(/g)?.length, 1)
    assert.match(chart, /simulateYear\(monthlyInputs, undefined, false\)/)
    assert.match(chart, /useMemo\(/)
    assert.ok(!engine.includes('runMonthlySimulation'), 'a função que simulava o ano inteiro para cada mês saiu')
  })
})
