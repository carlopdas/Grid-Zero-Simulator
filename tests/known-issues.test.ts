// Problemas confirmados na Etapa 1, escritos como o comportamento CORRETO esperado.
// Ficam marcados como "todo": rodam e mostram o resultado, mas não reprovam a suíte.
// Quem corrigir o item do plano tira o "todo" do teste e ele passa a ser obrigatório.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { computeBill } from '../lib/bill'
import { buildYear } from '../lib/calendar'
import { buildCashFlow } from '../lib/finance'
import type { InvestmentConfig } from '../lib/grid-zero-types'
import { simulateYear } from '../lib/year-simulation'
import { makeInputs, REFERENCE_YEAR } from './helpers/fixtures'
import { rows, runScenario, sum, usableBounds } from './helpers/checks'
import { ANEEL_NON_PEAK_HOLIDAYS_2026 } from './helpers/reference'

const todo = (code: string, item: string) => ({ todo: `${code} · plano item ${item}` })

describe('problemas conhecidos da Etapa 1 (todo até a correção)', () => {
  test('C2: energia da rede não vira "solar" na virada do dia (autoconsumo ≤ 100% e descarga solar ≤ limite físico)', todo('C2', '2'), () => {
    const { inputs, result } = runScenario('c2')
    const { capacity, eta } = usableBounds(inputs)
    const r = rows(result)
    const bound = sum(r, (x) => x.batteryChargeSolar) * eta * eta + (result.days[0].startSoc / 100) * capacity * eta
    assert.ok(result.selfConsumptionPercent <= 100 + 1e-9, `autoconsumo ${result.selfConsumptionPercent.toFixed(2)}%`)
    assert.ok(sum(r, (x) => x.batteryDischargeSolar) <= bound + 1e-6, 'descarga "solar" acima do que entrou de sol')
  })

  test('A1: com arbitragem, a bateria não descarrega e recarrega pela rede na mesma hora', todo('A1', '2'), () => {
    for (const id of ['c1', 'c2']) {
      const both = rows(runScenario(id).result).filter((x) => x.batteryChargeGrid > 1e-6 && x.batteryDischarge > 1e-6).length
      assert.equal(both, 0, `cenário ${id}: ${both} horas com descarga e carga pela rede`)
    }
  })

  test('A1: com arbitragem, o SOC chega ao alvo no início da ponta em pelo menos 95% dos dias úteis', todo('A1', '2'), () => {
    for (const id of ['c1', 'c2']) {
      const { inputs, result } = runScenario(id)
      const start = inputs.tariff.peakHours.start
      const business = result.days.filter((d) => d.day.isBusinessDay)
      const ok = business.filter((d) => d.hourlyData[start - 1].soc >= inputs.battery.targetSocAtPeakStart - 1).length
      assert.ok(ok / business.length >= 0.95, `cenário ${id}: ${ok}/${business.length} dias no alvo`)
    }
  })

  // Propriedade esperada de um despacho que planeja a recarga até o alvo; se o item 2 adotar uma
  // regra heurística que não a garanta, rever este teste na entrega do item 2.
  test('A1: mais potência de carga nunca reduz a economia', todo('A1', '2'), () => {
    const fast = simulateYear(makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, chargePower: 125 }), REFERENCE_YEAR, false)
    const slow = simulateYear(makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, chargePower: 20 }), REFERENCE_YEAR, false)
    assert.ok(fast.economic.annualSavings >= slow.economic.annualSavings - 1, `125 kW: ${fast.economic.annualSavings.toFixed(0)} | 20 kW: ${slow.economic.annualSavings.toFixed(0)}`)
  })

  test('A2: estratégia solar_only nunca carrega pela rede, mesmo com arbitragem ligada', todo('A2', '2'), () => {
    const grid = sum(rows(runScenario('c3').result), (x) => x.batteryChargeGrid)
    assert.ok(grid < 1e-6, `carga pela rede ${grid.toFixed(0)} kWh/ano`)
  })

  test('A5: a falta de recarga é medida no início da ponta, onde o alvo vale, e gera aviso', todo('A5', '2'), () => {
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

  test('C5: no cenário "Sem sistema" a economia é zero (o gerador não entra)', todo('C5', '3'), () => {
    const { result } = runScenario('d')
    assert.ok(Math.abs(result.scenarios.none.annualSavings) < 1, `economia "Sem sistema" = ${result.scenarios.none.annualSavings.toFixed(0)}`)
  })

  // Ciclo equivalente = kWh descarregados ÷ capacidade útil. O cyclesPerDay da tela usa a capacidade
  // nominal (10% de diferença aqui): o item 4 fixa uma definição única e ajusta os dois.
  test('C3: ciclos anuais da bateria vêm dos kWh descarregados, não dos R$', todo('C3', '4'), () => {
    const { inputs, result } = runScenario('b')
    const b = inputs.battery
    const usable = b.capacity * b.quantity * (b.maxSoc - Math.max(b.minSoc, 100 - b.dod)) / 100
    const expected = result.dischargedEnergy / usable
    const cf = buildCashFlow({ moduleSavings: result.scenarios.pvOnly.annualSavings, batterySavings: result.scenarios.pvBess.annualSavings - result.scenarios.pvOnly.annualSavings,
      investment: { totalInvestment: 1, annualMaintenanceCost: 0, annualInterestRate: 10, systemLifespan: 25, tariffInflation: 0 }, battery: b, generation: inputs.generation, lifespan: 25, bessActive: true })
    assert.ok(Math.abs(cf.annualBatteryCycles - expected) / expected < 0.05, `fluxo usa ${cf.annualBatteryCycles.toFixed(0)} ciclos, kWh dão ${expected.toFixed(0)}`)
  })

  test('C4: o fluxo de caixa aplica o reajuste anual da tarifa', todo('C4', '4'), () => {
    const inp = makeInputs()
    const investment: InvestmentConfig = { totalInvestment: 600000, annualMaintenanceCost: 0, annualInterestRate: 10, systemLifespan: 25, tariffInflation: 8 }
    const cf = buildCashFlow({ moduleSavings: 100000, batterySavings: 0, investment, battery: inp.battery, generation: inp.generation, lifespan: 25, bessActive: false })
    assert.ok(Math.abs(cf.flows[2] / cf.flows[1] - 0.995 * 1.08) < 1e-9, `ano 2 ÷ ano 1 = ${(cf.flows[2] / cf.flows[1]).toFixed(4)}`)
  })

  test('A4: a perda por limite do inversor aparece no indicador clippingLoss', todo('A4', '5'), () => {
    const { result } = runScenario('e')
    const clip = sum(rows(result), (x) => x.originalGeneration - x.clippedGeneration)
    assert.ok(clip > 0)
    assert.ok(Math.abs(result.clippingLoss - clip) < 0.01, `indicador ${result.clippingLoss} vs ${clip.toFixed(0)} kWh nas horas`)
  })

  test('A3: o excedente solar não é contado duas vezes (exportado e cortado)', todo('A3', '5 (depende da decisão de escopo)'), () => {
    const r = rows(runScenario('g').result)
    const used = sum(r, (x) => x.usefulGeneration + x.batteryChargeSolar + x.curtailed + x.gridExport)
    const produced = sum(r, (x) => x.clippedGeneration)
    assert.ok(Math.abs(used - produced) < 0.01, `destino ${used.toFixed(0)} kWh para ${produced.toFixed(0)} kWh gerados`)
  })

  test('A3: Fio B de GD II em 2026 é 60% da TUSD Fio B sobre o compensado (Lei 14.300)', todo('A3', '5 (depende da decisão de escopo)'), () => {
    const t = makeInputs({ gdType: 'GD2', compensationFactor: 0.838, fioBRate: 0.25 }).tariff
    const fioB = computeBill({ importPeak: 0, importOffPeak: 0, measuredDemandKw: 0, compensatedKwh: 1000 }, t).lines.find((l) => l.key === 'fioB')!.value
    assert.ok(Math.abs(fioB - 150) < 0.01, `Fio B ${fioB.toFixed(2)} (esperado 150,00)`)
  })

  // Testa o calendário com os feriados móveis ligados. No padrão (desligado), 17/02, 03/04 e 04/06
  // contam como dias úteis: se o padrão passa a ser ligado é decisão do item 11 (registrada no doc de testes).
  test('M3: dias úteis de ponta seguem a ANEEL (terça de Carnaval, Paixão e Corpus Christi fora; segunda de Carnaval dentro)', todo('M3', '11'), () => {
    const inp = makeInputs({ movableHolidays: true })
    const year = buildYear(2026, inp.tariff, inp.consumption)
    const wrong = year.filter((d) => {
      const key = d.date.slice(5)
      const aneel = d.weekday >= 1 && d.weekday <= 5 && !ANEEL_NON_PEAK_HOLIDAYS_2026.has(key)
      return aneel !== d.isBusinessDay
    }).map((d) => d.date)
    assert.deepEqual(wrong, [])
  })
})
