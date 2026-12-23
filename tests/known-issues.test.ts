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
import { rows, runScenario, sum } from './helpers/checks'
import { ANEEL_NON_PEAK_HOLIDAYS_2026 } from './helpers/reference'

const todo = (code: string, item: string) => ({ todo: `${code} · plano item ${item}` })

describe('problemas conhecidos da Etapa 1 (todo até a correção)', () => {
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

  // Achado novo da revisão do item 2 (já existia no motor antigo): com SOC inicial manual alto, a energia
  // de partida entra como solar no autoconsumo.
  test('N1: no autoconsumo, a energia de partida da bateria não conta como solar', todo('N1 (achado da revisão do item 2)', '5'), () => {
    const inp = makeInputs({ kwp: 100, mode: 'pv-bess', bess: true, socMode: 'manual', initialSoc: 100 })
    inp.consumption.weekly!.dayAssignment[0] = 'util'
    inp.consumption.weekly!.dayAssignment[6] = 'util'
    const res = simulateYear(inp, REFERENCE_YEAR, false)
    assert.ok(res.selfConsumptionPercent <= 100 + 1e-9, `autoconsumo ${res.selfConsumptionPercent.toFixed(3)}%`)
  })
})
