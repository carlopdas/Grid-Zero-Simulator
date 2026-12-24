// Gerador a diesel (item 3 do plano): regra de acionamento, potência mínima e custo do combustível.
// O C5 nasceu como "todo" no item 0 e passou a ser obrigatório aqui.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { GENERATOR_DEFAULTS, resolveGenerator } from '../lib/generator'
import { simulateYear } from '../lib/year-simulation'
import { makeInputs, REFERENCE_YEAR, type CaseOptions } from './helpers/fixtures'
import { rows, runScenario, sum } from './helpers/checks'
import { refFuelLiters } from './helpers/reference'

const run = (o: CaseOptions) => simulateYear(makeInputs(o), REFERENCE_YEAR, true)
const billSavings = (r: ReturnType<typeof run>) => r.months.reduce((s, m) => s + m.billBefore.total - m.billAfter.total, 0)

describe('gerador a diesel', () => {
  test('C5: no cenário "Sem sistema" a economia é zero e o gerador não entra', () => {
    for (const id of ['d', 'd2']) {
      const { inputs, result } = runScenario(id)
      assert.ok(Math.abs(result.scenarios.none.annualSavings) < 1e-6, `${id}: economia "Sem sistema" = ${result.scenarios.none.annualSavings.toFixed(2)}`)
      const loadOnly = simulateYear({ ...inputs, analysisMode: 'load-only' }, REFERENCE_YEAR, false)
      assert.equal(loadOnly.generatorEnergy, 0, `${id}: gerador ligado no modo só carga`)
    }
  })

  test('diesel pela curva linear: litros e custo conferem com a referência', () => {
    for (const id of ['d', 'd2']) {
      const { result } = runScenario(id)
      const liters = refFuelLiters(rows(result).map((x) => x.generatorOutput), 60, 0.033, 0.273)
      assert.ok(liters > 0)
      assert.ok(Math.abs((result.generatorFuelLiters ?? 0) - liters) < 1e-6, `${id}: motor ${result.generatorFuelLiters} L, referência ${liters} L`)
      assert.ok(Math.abs((result.generatorFuelCost ?? 0) - liters * 6) < 1e-6, `${id}: custo ${result.generatorFuelCost}`)
    }
  })

  test('a economia desconta o diesel: economia = (fatura antes − fatura depois) − diesel, por mês e no ano', () => {
    for (const id of ['d', 'd2']) {
      const { result } = runScenario(id)
      for (const m of result.months) {
        assert.ok(Math.abs(m.billSavings - (m.billBefore.total - m.billAfter.total)) < 1e-6)
        assert.ok(Math.abs(m.savings - (m.billSavings - m.generatorFuelCost)) < 1e-6, `${id}, mês ${m.month + 1}`)
      }
      assert.ok(Math.abs(result.economic.annualSavings - (billSavings(result) - (result.generatorFuelCost ?? 0))) < 1e-6)
      assert.ok(Math.abs(result.scenarios.pvBess.annualSavings - result.economic.annualSavings) < 1e-6)
    }
  })

  test('as parcelas da economia mensal somam a economia (o diesel entra como parcela negativa)', () => {
    for (const id of ['d', 'd2']) {
      const e = runScenario(id).result.economic
      const parts = e.solarDirectSavings + e.batterySolarSavings + e.peakShavingSavings + e.arbitrageNetSavings + (e.generatorEnergySavings ?? 0) - (e.generatorFuelCostMonthly ?? 0)
      assert.ok(Math.abs(parts - e.monthlySavings) < 1e-6, `${id}: parcelas ${parts.toFixed(2)} vs economia ${e.monthlySavings.toFixed(2)}`)
    }
  })

  test('só na ponta, com diesel a R$ 6,00/L, o gerador aumenta a economia; em qualquer hora, reduz e gera aviso', () => {
    const none = run({ mode: 'pv-bess', bess: true })
    const peak = runScenario('d').result
    const any = runScenario('d2').result
    assert.ok(peak.economic.annualSavings > none.economic.annualSavings, `ponta ${peak.economic.annualSavings.toFixed(0)} vs sem gerador ${none.economic.annualSavings.toFixed(0)}`)
    assert.ok(any.economic.annualSavings < none.economic.annualSavings)
    for (const r of [peak, any]) assert.ok(Math.abs((r.generatorNetSavings ?? 0) - (r.economic.annualSavings - none.economic.annualSavings)) < 1e-6)
    assert.ok(any.warnings.some((w) => w.id === 'generator-uneconomic'))
    assert.ok(!peak.warnings.some((w) => w.id === 'generator-uneconomic'))
  })

  test('o aviso de gerador antieconômico considera a demanda: gerador que corta ultrapassagem não é acusado', () => {
    // Contratada de 60 kW: em qualquer hora o diesel (a R$ 3,00/L) também evita demanda e ultrapassagem.
    const without = run({ mode: 'pv-bess', bess: true, contracted: 60 })
    const r = run({ mode: 'pv-bess', bess: true, contracted: 60, genset: true, genMode: 'any_deficit', dieselPrice: 3 })
    assert.ok(r.economic.annualSavings > without.economic.annualSavings, `com gerador ${r.economic.annualSavings.toFixed(0)}, sem ${without.economic.annualSavings.toFixed(0)}`)
    assert.ok((r.generatorNetSavings ?? 0) > 0)
    assert.ok(!r.warnings.some((w) => w.id === 'generator-uneconomic'))
  })

  test('a trava de economia vale só para a fatura; o diesel sai depois dela', () => {
    const inp = makeInputs({ mode: 'pv-bess', bess: true, genset: true })
    inp.tariff.currentMonthlyBill = 12000 // teto de R$ 12.000/mês de economia na fatura
    const r = simulateYear(inp, REFERENCE_YEAR, true)
    const fuel = r.generatorFuelCost ?? 0
    assert.ok(r.economic.savingsCapApplied)
    assert.ok(fuel > 0)
    assert.ok(Math.abs(r.months.reduce((s, m) => s + m.billSavings, 0) - 144000) < 1e-6, 'economia na fatura = teto × 12')
    assert.ok(Math.abs(r.economic.annualSavings - (144000 - fuel)) < 1e-6, `economia ${r.economic.annualSavings.toFixed(2)}, esperado ${(144000 - fuel).toFixed(2)}`)
    const e = r.economic
    const parts = e.solarDirectSavings + e.batterySolarSavings + e.peakShavingSavings + e.arbitrageNetSavings + (e.generatorEnergySavings ?? 0) - (e.generatorFuelCostMonthly ?? 0)
    assert.ok(Math.abs(parts - e.monthlySavings) < 1e-6, 'as parcelas somam a economia também com a trava')
    assert.ok(Math.abs(e.savingsCapPercent - 100) < 1e-6, '% da fatura medido na fatura, sem o diesel')
  })

  // Item 11b: 250 dias úteis de ponta em 2026 (antes 253, com terça de Carnaval, Paixão e Corpus Christi).
  // Item 11c: a curva do dia pelo sol gera bem menos às 18 h e nada às 19 h, e o gerador cobre essa parte da ponta.
  test('energia evitada pelo gerador no cenário d: 44.878,816 kWh × R$ 2,75 ÷ 12 meses', () => {
    const e = runScenario('d').result.economic
    assert.ok(Math.abs((e.generatorEnergySavings ?? 0) - 44878.816 * 2.75 / 12) < 0.01, `${e.generatorEnergySavings}`)
  })

  test('com gerador, os cenários com sistema dizem que ele está incluído; "Sem sistema" não', () => {
    const s = runScenario('d').result.scenarios
    assert.equal(s.none.label, 'Sem sistema')
    assert.equal(s.pvOnly.label, 'Só FV + gerador')
    assert.equal(s.pvBess.label, 'FV + bateria + gerador')
    assert.equal(runScenario('b').result.scenarios.pvOnly.label, 'Só FV')
  })

  test('abaixo da potência mínima o gerador não liga e a rede atende', () => {
    // FV sem bateria: na ponta a falta é de até 60 kW. Gerador de 250 kW: mínima de 30% = 75 kW, acima da falta.
    const high = run({ mode: 'pv-only', genset: true, genKw: 250, genMinPercent: 30 })
    const low = run({ mode: 'pv-only', genset: true, genKw: 250, genMinPercent: 20 })
    const off = run({ mode: 'pv-only' })
    assert.equal(high.generatorEnergy, 0)
    assert.ok(Math.abs(high.gridImport - off.gridImport) < 1e-6)
    assert.ok(low.generatorEnergy > 0)
    for (const x of rows(low)) if (x.generatorOutput > 0) assert.ok(x.generatorOutput >= 50 - 1e-9)
  })

  test('modo "só na ponta" com a tarifa desligada: o gerador não liga e há aviso', () => {
    const inp = makeInputs({ mode: 'pv-bess', bess: true, genset: true })
    inp.tariff.enabled = false
    const r = simulateYear(inp, REFERENCE_YEAR, false)
    assert.equal(r.generatorEnergy, 0)
    assert.ok(r.warnings.some((w) => w.id === 'generator-peak-without-tariff'))
  })

  test('sem preço do diesel, a economia é só a da fatura e há aviso', () => {
    const r = run({ mode: 'pv-bess', bess: true, genset: true, dieselPrice: 0 })
    assert.equal(r.generatorFuelCost, 0)
    assert.ok(Math.abs(r.economic.annualSavings - billSavings(r)) < 1e-6)
    assert.ok(r.warnings.some((w) => w.id === 'generator-no-fuel-price'))
  })

  test('horas ligado e partidas: d liga as 3 horas de ponta dos 250 dias úteis; d2 conta partidas na série corrida', () => {
    const d = runScenario('d').result
    assert.equal(d.generatorHours, 750)
    assert.equal(d.generatorStarts, 250)
    // d2: ligado à noite e de madrugada, uma partida atravessa a meia-noite (contando dia a dia daria 474).
    // O ano se repete, então 31/12 23h → 01/01 0h não é partida nova.
    assert.equal(runScenario('d2').result.generatorStarts, 213)
  })

  test('projeto salvo antes do item 3 (só potência e chave) usa os valores padrão', () => {
    const s = resolveGenerator({ enabled: true, nominalPower: 60 })
    assert.deepEqual({ ...s, enabled: undefined, nominalPower: undefined }, { ...GENERATOR_DEFAULTS, enabled: undefined, nominalPower: undefined })
    const inp = makeInputs({ mode: 'pv-bess', bess: true })
    inp.generator = { enabled: true, nominalPower: 60 }
    const r = simulateYear(inp, REFERENCE_YEAR, false)
    const liters = refFuelLiters(rows(r).map((x) => x.generatorOutput), 60, GENERATOR_DEFAULTS.fuelInterceptLPerHKw, GENERATOR_DEFAULTS.fuelSlopeLPerKwh)
    assert.ok(sum(rows(r).filter((x) => !x.isPeakHour), (x) => x.generatorOutput) === 0, 'o padrão é só na ponta')
    assert.ok(Math.abs((r.generatorFuelCost ?? 0) - liters * GENERATOR_DEFAULTS.fuelPricePerLiter) < 1e-6)
  })

  test('valores inválidos ficam dentro dos limites (mínima entre 0 e 100%, nada negativo)', () => {
    const s = resolveGenerator({ enabled: true, nominalPower: -5, minLoadPercent: 150, fuelPricePerLiter: -1, fuelInterceptLPerHKw: Number.NaN, fuelSlopeLPerKwh: -0.2 })
    assert.equal(s.nominalPower, 0)
    assert.equal(s.minLoadPercent, 100)
    assert.equal(s.fuelPricePerLiter, 0)
    assert.equal(s.fuelInterceptLPerHKw, GENERATOR_DEFAULTS.fuelInterceptLPerHKw)
    assert.equal(s.fuelSlopeLPerKwh, 0)
  })
})
