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
  test('geração específica fora de 1.100 a 2.000 kWh/kWp/ano, pela geração dos 12 meses que o motor usa', () => {
    const inp = makeInputs()
    const annual = inp.generation.monthlyGeneration.reduce((a, b) => a + b, 0)
    inp.generation.monthlyGeneration = inp.generation.monthlyGeneration.map((m) => m * (inp.generation.installedPower * 500) / annual)
    assert.ok(ids(validateInputs(inp)).includes('specific-yield'))
    // O total do ano desatualizado não dispara o aviso (estado inicial da tela até o item 10).
    const stale = makeInputs()
    stale.generation.annualGeneration = 0
    assert.ok(!ids(validateInputs(stale)).includes('specific-yield'))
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
