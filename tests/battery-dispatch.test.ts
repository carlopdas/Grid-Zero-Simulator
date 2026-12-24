// Despacho da bateria (item 2 do plano): estratégias, origem da energia e recarga até o alvo.
// Estes testes nasceram como "todo" no item 0 (C2, A1, A2, A5) e passaram a ser obrigatórios no item 2.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { simulateYear } from '../lib/year-simulation'
import { makeInputs, REFERENCE_YEAR, type CaseOptions } from './helpers/fixtures'
import { rows, runScenario, sum, usableBounds } from './helpers/checks'

// Local onde o sol nunca passa da carga (100 kWp e carga todos os dias): não entra energia solar na bateria.
function noSurplusSite(o: CaseOptions) {
  const inp = makeInputs({ kwp: 100, mode: 'pv-bess', bess: true, ...o })
  inp.consumption.weekly!.dayAssignment[0] = 'util'
  inp.consumption.weekly!.dayAssignment[6] = 'util'
  return inp
}

describe('despacho da bateria', () => {
  test('C2: energia da rede não vira "solar" na virada do dia (autoconsumo ≤ 100% e descarga solar ≤ limite físico)', () => {
    const { inputs, result } = runScenario('c2')
    const { capacity, eta } = usableBounds(inputs)
    const r = rows(result)
    const bound = sum(r, (x) => x.batteryChargeSolar) * eta * eta + (result.days[0].startSoc / 100) * capacity * eta
    assert.ok(result.selfConsumptionPercent <= 100 + 1e-9, `autoconsumo ${result.selfConsumptionPercent.toFixed(2)}%`)
    assert.ok(sum(r, (x) => x.batteryDischargeSolar) <= bound + 1e-6, 'descarga "solar" acima do que entrou de sol')
  })

  test('A1: com arbitragem, a bateria não descarrega e recarrega pela rede na mesma hora', () => {
    for (const id of ['c1', 'c2']) {
      const both = rows(runScenario(id).result).filter((x) => x.batteryChargeGrid > 1e-6 && x.batteryDischarge > 1e-6).length
      assert.equal(both, 0, `cenário ${id}: ${both} horas com descarga e carga pela rede`)
    }
  })

  test('A1: com arbitragem, o SOC chega ao alvo no início da ponta em pelo menos 95% dos dias úteis', () => {
    for (const id of ['c1', 'c2']) {
      const { inputs, result } = runScenario(id)
      const start = inputs.tariff.peakHours.start
      const business = result.days.filter((d) => d.day.isBusinessDay)
      const ok = business.filter((d) => d.hourlyData[start - 1].soc >= inputs.battery.targetSocAtPeakStart - 1).length
      assert.ok(ok / business.length >= 0.95, `cenário ${id}: ${ok}/${business.length} dias no alvo`)
    }
  })

  test('A1: mais potência de carga nunca reduz a economia', () => {
    const fast = simulateYear(makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, chargePower: 125 }), REFERENCE_YEAR, false)
    const slow = simulateYear(makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, chargePower: 20 }), REFERENCE_YEAR, false)
    assert.ok(fast.economic.annualSavings >= slow.economic.annualSavings - 1, `125 kW: ${fast.economic.annualSavings.toFixed(0)} | 20 kW: ${slow.economic.annualSavings.toFixed(0)}`)
  })

  test('A2: estratégia solar_only nunca carrega pela rede, mesmo com arbitragem ligada', () => {
    const grid = sum(rows(runScenario('c3').result), (x) => x.batteryChargeGrid)
    assert.ok(grid < 1e-6, `carga pela rede ${grid.toFixed(0)} kWh/ano`)
  })

  test('A5: a falta de recarga é medida no início da ponta, onde o alvo vale, e gera aviso', () => {
    const cases = [
      { label: 'c2', inputs: runScenario('c2').inputs, result: runScenario('c2').result },
      ...[makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only', chargePower: 5 })].map((inputs) => ({ label: 'arbitrage_only com carga de 5 kW', inputs, result: simulateYear(inputs, REFERENCE_YEAR, false) })),
    ]
    for (const { label, inputs, result } of cases) {
      const { capacity, eta } = usableBounds(inputs)
      const start = inputs.tariff.peakHours.start
      const target = inputs.battery.targetSocAtPeakStart
      const real = result.days.filter((d) => d.day.isBusinessDay).reduce((s, d) => {
        const soc = d.hourlyData[start - 1].soc
        return soc < target - 1 ? s + ((target - soc) / 100) * capacity / eta : s
      }, 0)
      assert.ok(Math.abs(result.gridChargeShortfallKwh - real) <= real * 0.1 + 0.01, `${label}: motor ${result.gridChargeShortfallKwh.toFixed(0)} kWh, falta real ${real.toFixed(0)} kWh`)
      if (real > 0.01) assert.ok(result.warnings.some((w) => w.id === 'grid-charge-shortfall'), `${label}: aviso não disparou`)
    }
  })

  test('arbitrage_only e auto_optimization só descarregam na ponta', () => {
    for (const id of ['c1', 'c2']) {
      const off = sum(rows(runScenario(id).result).filter((x) => !x.isPeakHour), (x) => x.batteryDischarge)
      assert.ok(off < 1e-6, `cenário ${id}: ${off.toFixed(0)} kWh descarregados fora da ponta`)
    }
  })

  test('arbitrage_only carrega só pela rede; auto_optimization também guarda o excedente solar', () => {
    assert.ok(sum(rows(runScenario('c1').result), (x) => x.batteryChargeSolar) < 1e-6)
    assert.ok(sum(rows(runScenario('c2').result), (x) => x.batteryChargeSolar) > 0)
  })

  test('com a mesma bateria, guardar o sol no fim de semana não piora a economia da arbitragem', () => {
    assert.ok(runScenario('c2').result.economic.annualSavings >= runScenario('c1').result.economic.annualSavings - 1)
  })

  test('sem sol excedente, nenhuma descarga conta como solar nas estratégias que compram da rede', () => {
    for (const strategy of ['auto_optimization', 'arbitrage_only'] as const) {
      for (const soc of [{ socMode: 'auto' as const }, { socMode: 'manual' as const, initialSoc: 100 }]) {
        const res = simulateYear(noSurplusSite({ arbitrage: true, strategy, ...soc }), REFERENCE_YEAR, false)
        const r = rows(res)
        assert.ok(sum(r, (x) => x.batteryChargeSolar) < 1e-9, 'o local de teste não deveria ter carga solar')
        assert.ok(sum(r, (x) => x.batteryDischargeSolar) < 1e-6, `${strategy} ${soc.socMode}: descarga solar ${sum(r, (x) => x.batteryDischargeSolar).toFixed(2)} kWh`)
        assert.ok(res.selfConsumptionPercent <= 100 + 1e-9, `${strategy} ${soc.socMode}: autoconsumo ${res.selfConsumptionPercent.toFixed(3)}%`)
      }
    }
  })

  test('descarga solar nunca passa do sol que entrou na bateria (sem contar a energia de partida)', () => {
    const { inputs, result } = runScenario('c2')
    const { eta } = usableBounds(inputs)
    const r = rows(result)
    assert.ok(sum(r, (x) => x.batteryDischargeSolar) <= sum(r, (x) => x.batteryChargeSolar) * eta * eta + 1e-6)
    assert.ok(sum(rows(runScenario('c1').result), (x) => x.batteryDischargeSolar) < 1e-6, 'arbitrage_only não guarda sol')
  })

  test('sem tarifa (sem ponta), a arbitragem ligada opera como autoconsumo', () => {
    const on = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true })
    const off = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: false })
    on.tariff.enabled = false
    off.tariff.enabled = false
    const a = rows(simulateYear(on, REFERENCE_YEAR, false)), b = rows(simulateYear(off, REFERENCE_YEAR, false))
    const worst = Math.max(...a.map((x, i) => Math.abs(x.batteryDischarge - b[i].batteryDischarge) + Math.abs(x.gridImport - b[i].gridImport)))
    assert.ok(sum(a, (x) => x.batteryDischarge) > 0)
    assert.ok(worst < 1e-9, `diferença máx ${worst} kWh`)
  })
})
