// Estado inicial e validação de entradas (item 11 do plano, M8 e o aviso falso de geração no início).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readNumber } from '../lib/number-input'
import { defaultBattery, defaultConsumption, defaultGeneration, defaultGenerator, defaultTariff } from '../lib/defaults'
import { simulateYear } from '../lib/year-simulation'
import { validateInputs } from '../lib/validation'
import { yearEnergyFlow, batteryBankKwh } from '../lib/energy-flow'
import { getDayBaseLoad } from '../lib/calendar'
import { makeInputs, REFERENCE_YEAR } from './helpers/fixtures'
import type { DayInfo, SimulationInputs } from '../lib/grid-zero-types'

const ids = (w: { id: string }[]) => w.map((x) => x.id)
const source = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

describe('leitura dos campos numéricos', () => {
  test('vazio ou inválido vale 0, nada fica negativo, teto e inteiro respeitados', () => {
    assert.equal(readNumber(''), 0)
    assert.equal(readNumber('abc'), 0)
    assert.equal(readNumber('-5'), 0)
    assert.equal(readNumber('12.5'), 12.5)
    assert.equal(readNumber('12,5'), 12.5)
    assert.equal(readNumber('0'), 0, 'zero fica zero, não volta ao padrão')
    assert.equal(readNumber('150', { max: 100 }), 100)
    assert.equal(readNumber('2.6', { integer: true }), 3)
  })

  test('nenhum campo das abas volta ao valor padrão ao digitar 0, e nenhum aceita negativo', () => {
    const battery = source('components/grid-zero/battery-inputs.tsx')
    assert.ok(!/(parseFloat|parseInt)\((e|event)\.target\.value\)/.test(battery), 'bateria sem parseFloat/parseInt solto')
    assert.equal([...battery.matchAll(/(?<!read)Number\((e|event)\.target\.value\)/g)].length, 0, 'bateria sem Number() solto')
    assert.match(battery, /const totalCapacity = battery\.capacity \* Math\.max\(1, battery\.quantity \?\? 1\)/, 'capacidade da tela com pelo menos 1 unidade, como o motor')
    // O SOC sugerido de um modelo salvo vira o SOC inicial ao aplicar o modelo.
    assert.match(battery, /suggestedSoc: newSuggestedSoc\.trim\(\) \? readNumber\(newSuggestedSoc, \{ max: 100 \}\) : null/)
    assert.equal([...battery.matchAll(/(?<!read)Number\(new[A-Z]\w*\)/g)].length, 0, 'campos do modelo salvo sem Number() solto')
    assert.ok(!/\|\| (1500|95|21\.5|17\.5|10|100)\b/.test(battery.match(/onChange=\{[^}]*\}/g)!.join('\n')), 'bateria sem volta ao padrão')
    for (const file of ['components/grid-zero/tariff-inputs.tsx', 'components/grid-zero/generation-inputs.tsx']) {
      const text = source(file)
      assert.ok(!/parseFloat\((e|event)\.target\.value\) \|\| 0/.test(text), file)
      const bare = [...text.matchAll(/(?<!read)Number\((e|event)\.target\.value\)/g)]
      assert.equal(bare.length, 0, file)
    }
    const generator = source('components/grid-zero/generator-inputs.tsx')
    assert.match(generator, /const toNumber = \(text: string\) => readNumber\(text\)/)
    assert.match(generator, /minLoadPercent: readNumber\(e\.target\.value, \{ max: 100 \}\)/)
    // Percentuais param em 100.
    const tariff = source('components/grid-zero/tariff-inputs.tsx'), generation = source('components/grid-zero/generation-inputs.tsx')
    for (const field of ['icmsPercent', 'pisPercent', 'cofinsPercent']) assert.match(tariff, new RegExp(`${field}: readNumber\\(event\\.target\\.value, \\{ max: 100 \\}\\)`), field)
    for (const field of ['moduleDegradationFirstYear', 'moduleDegradationAnnual']) assert.match(generation, new RegExp(`${field}: readNumber\\(event\\.target\\.value, \\{ max: 100 \\}\\)`), field)
    assert.match(generation, /handlePRChange\(readNumber\(e\.target\.value, \{ max: 100 \}\)\)/)
    assert.match(source('components/grid-zero/simulation-tab.tsx'), /Math\.max\(1, inputs\.battery\.quantity \?\? 1\)/, 'Excel com pelo menos 1 unidade')
  })
})

describe('estado inicial da tela', () => {
  const initial = (): SimulationInputs => ({
    consumption: structuredClone(defaultConsumption), generation: structuredClone(defaultGeneration), windowClipping: 100,
    battery: structuredClone(defaultBattery), generator: structuredClone(defaultGenerator), tariff: structuredClone(defaultTariff), analysisMode: 'pv-bess',
  })
  test('total do ano e média do mês batem com a geração dos 12 meses', () => {
    const annual = defaultGeneration.monthlyGeneration.reduce((a, b) => a + b, 0)
    assert.ok(annual > 0)
    assert.ok(Math.abs(defaultGeneration.annualGeneration - annual) < 1e-6)
    assert.ok(Math.abs(defaultGeneration.monthlyAverage - annual / 12) < 1e-6)
  })
  test('a primeira simulação não traz aviso nenhum (antes: geração específica 0 e reserva abaixo do mínimo)', () => {
    const result = simulateYear(initial(), REFERENCE_YEAR, true)
    assert.deepEqual(ids(result.warnings), [])
  })
  test('avisos da bateria só com a bateria na simulação', () => {
    const off = makeInputs({ mode: 'pv-only', bess: false, arbitrage: true })
    off.battery.arbitrageMinSoc = 0
    off.battery.dod = 50
    off.battery.warrantedCycles = 0
    off.tariff.enabled = false
    assert.deepEqual(ids(validateInputs(off)).filter((id) => ['reserve-below-min', 'dod-soc-mismatch', 'target-above-max', 'initial-soc-low', 'arbitrage-without-tariff', 'battery-cycles-zero'].includes(id)), [])
  })
})

describe('valores fora do que o motor usa', () => {
  test('kW negativo de um perfil conta como 0 e não muda a escala do mês', () => {
    const base = makeInputs({ mode: 'pv-only' })
    const neg = structuredClone(base)
    neg.consumption.weekly!.profiles[0].hourly[3] = -50
    const zero = structuredClone(base)
    zero.consumption.weekly!.profiles[0].hourly[3] = 0
    const day: DayInfo = { date: '2026-03-02', month: 2, weekday: 1, isHoliday: false, isBusinessDay: true, operates: true }
    assert.equal(getDayBaseLoad(neg.consumption, day)[3], 0)
    for (const mode of ['factor', 'kwh'] as const) {
      neg.consumption.weekly!.monthlyMode = mode
      zero.consumption.weekly!.monthlyMode = mode
      // No modo kWh a escala de cada mês vem da soma dos kW do mês: o kW negativo mudava essa soma.
      neg.consumption.weekly!.monthlyKwh = Array(12).fill(40000)
      zero.consumption.weekly!.monthlyKwh = Array(12).fill(40000)
      const a = simulateYear(neg, REFERENCE_YEAR, false).totalConsumed, b = simulateYear(zero, REFERENCE_YEAR, false).totalConsumed
      assert.ok(Math.abs(a - b) < 1e-6, `${mode}: ${a} vs ${b}`)
      if (mode === 'kwh') assert.ok(Math.abs(a - 480000) < 1e-3, `kWh: ${a}`)
    }
  })

  test('perdas da bateria com quantidade 0 iguais às de 1 unidade, e iguais às do fluxo de energia', () => {
    const one = makeInputs({ mode: 'pv-bess', kwp: 250, bess: true, socMode: 'manual', initialSoc: 100 })
    const zero = structuredClone(one)
    zero.battery.quantity = 0
    const a = simulateYear(one, REFERENCE_YEAR, false), b = simulateYear(zero, REFERENCE_YEAR, false)
    assert.ok(Math.abs(a.batteryLosses - b.batteryLosses) < 1e-6, `${a.batteryLosses} vs ${b.batteryLosses}`)
    assert.ok(Math.abs(a.storageVariationKwh - b.storageVariationKwh) < 1e-6)
    assert.ok(Math.abs(b.batteryLosses - yearEnergyFlow(b.days, batteryBankKwh(zero.battery, zero.analysisMode)).batteryLossesKwh) < 1e-6)
  })

  test('avisos de faixa de SOC vazia, quantidade, eficiência e ciclos', () => {
    const inp = makeInputs({ mode: 'pv-bess', bess: true })
    inp.battery.maxSoc = 10
    inp.battery.quantity = 0
    inp.battery.efficiency = 0
    inp.battery.warrantedCycles = 0
    const w = ids(validateInputs(inp))
    for (const id of ['soc-range-empty', 'battery-quantity-zero', 'battery-efficiency-zero', 'battery-cycles-zero']) assert.ok(w.includes(id), id)
    assert.match(validateInputs(inp).find((x) => x.id === 'battery-cycles-zero')!.message, /vida útil e a perda anual da bateria usam 6\.000 ciclos/)
    // Intervalo fixo: a vida não usa os ciclos, só a perda anual.
    inp.battery.replacementMode = 'fixed'
    const fixedMsg = validateInputs(inp).find((x) => x.id === 'battery-cycles-zero')!.message
    assert.match(fixedMsg, /perda anual da bateria usa 6\.000 ciclos \(a vida útil segue o intervalo fixo\)/)
    assert.doesNotMatch(fixedMsg, /vida útil e a perda/)
    assert.deepEqual(ids(validateInputs(makeInputs({ mode: 'pv-bess', bess: true }))), [], 'sem aviso no caso normal')
    const off = makeInputs({ mode: 'pv-only', bess: false })
    off.battery.maxSoc = 10
    assert.ok(!ids(validateInputs(off)).includes('soc-range-empty'), 'bateria fora da análise')
  })

  test('gerador que reduz a economia com a tarifa desligada: o aviso não fala da fatura', () => {
    const inp = makeInputs({ mode: 'pv-bess', bess: true, genset: true, genMode: 'any_deficit' })
    inp.tariff.enabled = false
    const w = simulateYear(inp, REFERENCE_YEAR, true).warnings.find((x) => x.id === 'generator-uneconomic')
    assert.ok(w)
    assert.match(w.message, /tarifa desligada/)
    assert.ok(!/evita na fatura/.test(w.message))
  })
})
