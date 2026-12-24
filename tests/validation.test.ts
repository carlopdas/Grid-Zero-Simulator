// Dados incompletos ou inválidos geram aviso (cenário 12 da biblioteca do prompt mestre).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { validateInputs } from '../lib/validation'
import { simulateYear } from '../lib/year-simulation'
import { makeInputs, REFERENCE_YEAR } from './helpers/fixtures'

const ids = (w: { id: string }[]) => w.map((x) => x.id)

describe('validação de entradas', () => {
  test('entradas do cliente fictício não geram aviso', () => assert.deepEqual(ids(validateInputs(makeInputs({ bess: true, mode: 'pv-bess' }))), []))
  test('SOC inicial abaixo do mínimo efetivo', () => {
    const inp = makeInputs({ bess: true, mode: 'pv-bess', initialSoc: 5, socMode: 'manual' })
    assert.ok(ids(validateInputs(inp)).includes('initial-soc-low'))
    // No modo automático o SOC inicial não é usado (item 11).
    assert.ok(!ids(validateInputs(makeInputs({ bess: true, mode: 'pv-bess', initialSoc: 5 }))).includes('initial-soc-low'))
  })
  test('SOC alvo acima do máximo, só quando a bateria carrega pela rede', () => {
    const inp = makeInputs({ bess: true, mode: 'pv-bess', arbitrage: true })
    inp.battery.targetSocAtPeakStart = 105
    assert.ok(ids(validateInputs(inp)).includes('target-above-max'))
    // Em autoconsumo o SOC alvo não é usado (item 11).
    const self = makeInputs({ bess: true, mode: 'pv-bess' })
    self.battery.targetSocAtPeakStart = 105
    assert.ok(!ids(validateInputs(self)).includes('target-above-max'))
  })
  test('DOD e SOC mínimo divergentes', () => {
    const inp = makeInputs({ bess: true, mode: 'pv-bess' })
    inp.battery.dod = 80
    assert.ok(ids(validateInputs(inp)).includes('dod-soc-mismatch'))
  })
  test('geração específica fora de 1.100 a 2.000 kWh/kWp/ano, pela geração do ano que o motor usa', () => {
    // Item 11c: a geração vem da conta única (irradiância × PR no modo calculado), não dos totais guardados.
    const inp = makeInputs()
    inp.generation.performanceRatio = 25
    assert.ok(ids(validateInputs(inp)).includes('specific-yield'))
    // Totais guardados desatualizados não disparam nem escondem o aviso.
    const stale = makeInputs()
    stale.generation.annualGeneration = 0
    stale.generation.monthlyGeneration = Array(12).fill(0)
    assert.ok(!ids(validateInputs(stale)).includes('specific-yield'))
    const hidden = makeInputs()
    hidden.generation.performanceRatio = 25
    hidden.generation.monthlyGeneration = makeInputs().generation.monthlyGeneration
    assert.ok(ids(validateInputs(hidden)).includes('specific-yield'))
  })
  test('mês com consumo zero no modo kWh', () => {
    const inp = makeInputs()
    inp.consumption.weekly!.monthlyMode = 'kwh'
    inp.consumption.weekly!.monthlyKwh = [30000, 0, 30000, 30000, 30000, 30000, 30000, 30000, 30000, 30000, 30000, 30000]
    assert.ok(ids(validateInputs(inp)).includes('zero-month-consumption'))
  })
  test('arbitragem ligada sem tarifa avisa que a bateria opera em autoconsumo', () => {
    const inp = makeInputs({ bess: true, mode: 'pv-bess', arbitrage: true })
    inp.tariff.enabled = false
    assert.ok(ids(validateInputs(inp)).includes('arbitrage-without-tariff'))
  })
  test('carga pela rede fraca demais para o alvo gera aviso', () => {
    const res = simulateYear(makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only', chargePower: 5 }), REFERENCE_YEAR, false)
    assert.ok(res.gridChargeShortfallKwh > 0)
    assert.ok(ids(res.warnings).includes('grid-charge-shortfall'))
  })
})

// Item 11b (M3): a REN ANEEL 1.000/2021 define a ponta com 3 horas consecutivas.
describe('horário de ponta de 3 h', () => {
  const peakIds = (start: number, end: number, enabled = true) => {
    const inp = makeInputs()
    inp.tariff.enabled = enabled
    inp.tariff.peakHours = { start, end }
    return validateInputs(inp).filter((w) => w.id === 'peak-not-3h')
  }
  test('3 h não avisa, inclusive com meia hora e virando a meia-noite', () => {
    assert.equal(peakIds(18, 21).length, 0)
    assert.equal(peakIds(17.5, 20.5).length, 0)
    assert.equal(peakIds(22, 1).length, 0)
  })
  test('4 h avisa com a duração, como informação', () => {
    const w = peakIds(17.5, 21.5)
    assert.equal(w.length, 1)
    assert.equal(w[0].severity, 'info')
    assert.match(w[0].message, /4 h\. Pela REN ANEEL 1\.000\/2021 a ponta tem 3 horas/)
  })
  test('sem tarifa não avisa', () => assert.equal(peakIds(17.5, 21.5, false).length, 0))
})
