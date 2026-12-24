// Grid Zero e injeção na rede (item 5 do plano): A3, A4 e o achado N1.
// Modelo em docs/engineering/modelo-injecao.md. As contas de referência vêm de tests/helpers/reference.ts.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { simulateYear, compensateMonths, compensateYear, creditFactors } from '../lib/year-simulation'
import { legacyGdType } from '../lib/bill'
import { withDefaults, type Project } from '../lib/project-storage'
import type { SimulationInputs, YearResult } from '../lib/grid-zero-types'
import { makeInputs, REFERENCE_YEAR, scenario, SCENARIOS, type CaseOptions } from './helpers/fixtures'
import { rows, runScenario, sum } from './helpers/checks'
import { refBill, refCredits } from './helpers/reference'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`)
const run = (o: CaseOptions, edit?: (i: SimulationInputs) => void) => {
  const inputs = makeInputs(o)
  edit?.(inputs)
  return { inputs, result: simulateYear(inputs, REFERENCE_YEAR, true) }
}
const lineValue = (bill: YearResult['months'][number]['billAfter'], key: string) => bill.lines.find((l) => l.key === key)?.value ?? 0

describe('Grid Zero (padrão)', () => {
  test('A3: em Grid Zero nada é injetado; a sobra solar é corte, contada uma vez só', () => {
    for (const s of SCENARIOS.filter((x) => x.options.gridMode !== 'net-metering')) {
      const { result } = runScenario(s.id)
      const r = rows(result)
      assert.equal(sum(r, (x) => x.gridExport), 0, `${s.id}: injeção`)
      assert.equal(result.gridExport, 0, `${s.id}: indicador de injeção`)
      const destination = sum(r, (x) => x.usefulGeneration + x.batteryChargeSolar + x.curtailed + x.gridExport)
      near(destination, sum(r, (x) => x.clippedGeneration), 0.01, `${s.id}: destino da geração`)
      near(result.potentialExport, result.curtailedEnergy, 1e-6, `${s.id}: sobra = corte`)
    }
  })

  test('A3: sem injeção não há crédito nem Fio B, mesmo em GD II com TUSD Fio B informada', () => {
    const g = runScenario('g').result
    const a = runScenario('a').result // mesma física, GD I sem Fio B
    assert.ok(g.curtailedEnergy > 30000, `corte ${g.curtailedEnergy}`)
    for (const m of g.months) {
      assert.equal(m.compensatedPeak + m.compensatedOffPeak, 0)
      assert.equal(lineValue(m.billAfter, 'fioB'), 0)
    }
    near(g.months.reduce((s, m) => s + m.billAfter.total, 0), a.months.reduce((s, m) => s + m.billAfter.total, 0), 1e-6, 'fatura de g = fatura de a')
  })

  test('projeto sem o campo de operação com a rede fica em Grid Zero', () => {
    const { inputs } = runScenario('h')
    const old = { ...inputs, tariff: { ...inputs.tariff, gridMode: undefined } }
    const result = simulateYear(old, REFERENCE_YEAR, false)
    assert.equal(result.gridExport, 0)
    assert.equal(result.gridMode, 'zero-export')
    assert.ok(result.curtailedEnergy > 0)
  })
})

describe('corte do inversor (A4)', () => {
  test('o indicador clippingLoss soma a energia cortada pelo limite do inversor, no ano e nos meses', () => {
    const { inputs, result } = runScenario('e')
    const r = rows(result)
    const clip = sum(r, (x) => x.originalGeneration - x.clippedGeneration)
    assert.ok(clip > 9000, `corte ${clip}`)
    near(result.clippingLoss, clip, 1e-6, 'indicador do ano')
    near(result.months.reduce((s, m) => s + m.clippingLoss, 0), clip, 1e-6, 'soma dos meses')
    const limit = inputs.generation.inverterAcPowerKw ?? 0
    assert.ok(r.every((x) => x.clippedGeneration <= limit + 1e-9 && Math.abs(x.clippedGeneration - Math.min(x.originalGeneration, limit)) < 1e-9), 'após o inversor = mín(geração, limite)')
    const a = runScenario('a').result
    assert.equal(a.clippingLoss, 0, 'sem limite de inversor, nenhum corte')
  })
})

describe('injeção na rede', () => {
  test('o despacho é o mesmo do Grid Zero; só a sobra muda de destino (corte vira injeção)', () => {
    for (const id of ['h', 'h3']) {
      const withInjection = runScenario(id)
      const zero = run(scenario(id).options, (i) => { i.tariff.gridMode = 'zero-export' })
      const a = rows(withInjection.result), b = rows(zero.result)
      let worst = 0
      a.forEach((x, k) => {
        const y = b[k]
        worst = Math.max(worst, Math.abs(x.gridImport - y.gridImport), Math.abs(x.batteryDischarge - y.batteryDischarge), Math.abs(x.batteryChargeSolar - y.batteryChargeSolar), Math.abs(x.gridExport - y.curtailed))
        assert.equal(x.curtailed, 0)
      })
      assert.ok(worst < 1e-9, `${id}: maior diferença ${worst}`)
      near(withInjection.result.gridExport, zero.result.curtailedEnergy, 1e-6, `${id}: injeção = corte do Grid Zero`)
    }
  })

  test('a bateria não injeta: a injeção sai só do sol que sobra depois da carga', () => {
    const r = rows(runScenario('h3').result)
    assert.ok(sum(r, (x) => x.gridExport) > 1000)
    assert.ok(r.every((x) => x.gridExport <= x.clippedGeneration - x.usefulGeneration - x.batteryChargeSolar + 1e-9))
    assert.ok(r.every((x) => x.gridExport === 0 || x.batteryDischarge === 0), 'nenhuma hora com descarga e injeção juntas')
  })

  for (const id of ['h', 'h2', 'h3']) {
    test(`cenário ${id}: créditos e fatura de cada mês iguais à conta de referência (TE por posto, Fio B 60% da GD II em 2026)`, () => {
      const { inputs, result } = runScenario(id)
      const t = inputs.tariff
      const months = result.months.map((m) => {
        const hours = result.days.filter((d) => d.day.month === m.month).flatMap((d) => d.hourlyData)
        return {
          usePeak: sum(hours, (h) => (h.isPeakHour ? h.gridImport : 0)), useOffPeak: sum(hours, (h) => (h.isPeakHour ? 0 : h.gridImport)),
          injPeak: sum(hours, (h) => (h.isPeakHour ? h.gridExport : 0)), injOffPeak: sum(hours, (h) => (h.isPeakHour ? 0 : h.gridExport)),
          demandKw: Math.max(...hours.map((h) => h.gridImport)),
        }
      })
      const credits = refCredits(months, t.tePeak!, t.teOffPeak!)
      result.months.forEach((m, k) => {
        near(m.compensatedPeak, credits[k].peak, 1e-6, `mês ${k + 1}: ponta compensada`)
        near(m.compensatedOffPeak, credits[k].offPeak, 1e-6, `mês ${k + 1}: fora ponta compensada`)
        const ref = refBill({ energyPeak: months[k].usePeak - credits[k].peak, energyOffPeak: months[k].useOffPeak - credits[k].offPeak, demandKw: months[k].demandKw, fioBPeak: credits[k].peak, fioBOffPeak: credits[k].offPeak }, t)
        near(m.billAfter.total, ref.total, 0.01, `mês ${k + 1}: fatura`)
        near(lineValue(m.billAfter, 'fioB'), ref.fioB, 0.01, `mês ${k + 1}: Fio B`)
      })
      near(result.fioBCost ?? Number.NaN, result.months.reduce((s, m) => s + lineValue(m.billAfter, 'fioB'), 0), 1e-6, 'Fio B do ano')
      near(result.compensatedEnergy ?? Number.NaN, credits.reduce((s, c) => s + c.peak + c.offPeak, 0), 1e-6, 'energia compensada do ano')
    })
  }

  test('cenário h2: o crédito da fora ponta passa para a ponta pela relação das TE, e o que sobra no ano fica como crédito sem uso', () => {
    const { result } = runScenario('h2')
    assert.ok((result.crossPostoCreditKwh ?? 0) > 1000, `passagem ${result.crossPostoCreditKwh}`)
    assert.ok(result.months.some((m) => m.compensatedPeak > 0))
    assert.ok((result.unusedCreditsKwh ?? 0) > 0, `sobra ${result.unusedCreditsKwh}`)
    assert.ok(result.warnings.some((w) => w.id === 'credits-unused'))
    // Créditos nunca abatem mais do que o consumo da rede em cada posto.
    for (const m of result.months) {
      assert.ok(m.compensatedPeak <= m.importPeak + 1e-9 && m.compensatedOffPeak <= m.importOffPeak + 1e-9)
    }
  })

  test('sem as TE dos postos: crédito da fora ponta vale na ponta pela relação das tarifas totais, com aviso', () => {
    const { result } = run({ ...scenario('h2').options, tePeak: undefined, teOffPeak: undefined })
    const withTe = runScenario('h2').result
    // A ponta fica toda compensada nos dois casos (sobra crédito), mas sem as TE cada kWh de ponta gasta mais crédito.
    const cross = withTe.crossPostoCreditKwh ?? 0
    near(result.crossPostoCreditKwh ?? Number.NaN, cross, 1e-6, 'ponta compensada pelo outro posto')
    near((withTe.unusedCreditsKwh ?? 0) - (result.unusedCreditsKwh ?? 0), cross / (0.53 / 2.75) - cross / (0.29 / 0.45), 1e-3, 'crédito gasto a mais')
    assert.ok(result.warnings.some((w) => w.id === 'credit-te-missing'))
    assert.ok(!withTe.warnings.some((w) => w.id === 'credit-te-missing'))
    assert.equal(result.creditFromTe, false)
    const f = creditFactors(makeInputs().tariff)
    near(f.offPeakToPeak, 0.53 / 2.75, 1e-12, 'fator sem TE')
    assert.equal(f.peakToOffPeak, 1)
  })

  test('crédito da ponta abate a fora ponta pela relação das TE, e o saldo passa ao mês seguinte', () => {
    const f = creditFactors({ ...makeInputs().tariff, tePeak: 0.45, teOffPeak: 0.29 })
    const [jan, feb] = compensateMonths([
      { importPeak: 100, importOffPeak: 1000, exportPeak: 400, exportOffPeak: 0 },
      { importPeak: 200, importOffPeak: 0, exportPeak: 0, exportOffPeak: 0 },
    ], f)
    near(jan.compensatedPeak, 100, 1e-9, 'janeiro: ponta pelo mesmo posto')
    near(jan.compensatedOffPeak, 300 * 0.45 / 0.29, 1e-9, 'janeiro: 300 kWh de ponta viram 465,5 kWh de fora ponta')
    near(jan.crossKwh, 300 * 0.45 / 0.29, 1e-9)
    near(jan.balancePeak + jan.balanceOffPeak, 0, 1e-9, 'nada sobra')
    assert.equal(feb.compensatedPeak, 0)
    const [mar] = compensateMonths([{ importPeak: 100, importOffPeak: 200, exportPeak: 400, exportOffPeak: 0 }], f)
    near(mar.compensatedOffPeak, 200, 1e-9)
    near(mar.balancePeak, 300 - 200 * 0.29 / 0.45, 1e-9, 'saldo da ponta para o mês seguinte')
  })

  test('cenário de 350 kWp: o ano típico difere da primeira volta e bate com a referência', () => {
    const { inputs, result } = run({ ...scenario('h').options, kwp: 350 })
    const months = result.months.map((m) => ({ importPeak: m.importPeak, importOffPeak: m.importOffPeak, exportPeak: m.exportPeak, exportOffPeak: m.exportOffPeak }))
    const f = creditFactors(inputs.tariff)
    const firstPass = compensateMonths(months, f)
    const value = (list: { compensatedPeak: number; compensatedOffPeak: number }[]) => list.reduce((s, m) => s + m.compensatedPeak * 2.75 + m.compensatedOffPeak * 0.53, 0)
    assert.ok(value(result.months) > value(firstPass) + 1000, `ano típico ${value(result.months)} × primeira volta ${value(firstPass)}`)
    const ref = refCredits(months.map((m) => ({ usePeak: m.importPeak, useOffPeak: m.importOffPeak, injPeak: m.exportPeak, injOffPeak: m.exportOffPeak })), 0.45, 0.29)
    result.months.forEach((m, k) => {
      near(m.compensatedPeak, ref[k].peak, 1e-6, `mês ${k + 1}: ponta`)
      near(m.compensatedOffPeak, ref[k].offPeak, 1e-6, `mês ${k + 1}: fora ponta`)
    })
    // Uma terceira volta dá o mesmo que a segunda: o ano típico é o regime permanente.
    const typical = compensateYear(months, f)
    const third = compensateMonths(months, f, { peak: typical.months[11].balancePeak, offPeak: typical.months[11].balanceOffPeak })
    near(value(third), value(typical.months), 1e-6, 'terceira volta')
  })

  test('janeiro começa com os créditos que sobram em dezembro (ano típico)', () => {
    // Inverno com falta e verão com sobra: na primeira volta janeiro fica sem crédito; no ano típico, não.
    const months = Array.from({ length: 12 }, (_, k) => ({ importPeak: 0, importOffPeak: 100, exportPeak: 0, exportOffPeak: k >= 6 ? 200 : 0 }))
    const f = { offPeakToPeak: 1, peakToOffPeak: 1, fromTe: true }
    const first = compensateMonths(months, f)
    assert.equal(first[0].compensatedOffPeak, 0)
    const typical = compensateMonths(months, f, { peak: first[11].balancePeak, offPeak: first[11].balanceOffPeak })
    near(typical[0].compensatedOffPeak, 100, 1e-9, 'janeiro no ano típico')
  })

  test('com injeção a economia não é menor que em Grid Zero; em GD I sem Fio B, a diferença é o valor dos créditos', () => {
    const gd1 = run({ ...scenario('h').options, gdType: 'GD1' })
    const zero = run({ ...scenario('h').options, gridMode: 'zero-export' })
    const credits = gd1.result.months.reduce((s, m) => s + m.compensatedPeak * 2.75 + m.compensatedOffPeak * 0.53, 0)
    assert.ok(credits > 1000)
    near(gd1.result.economic.annualSavings - zero.result.economic.annualSavings, credits, 0.01, 'diferença = créditos')
    assert.ok(runScenario('h').result.economic.annualSavings > zero.result.economic.annualSavings)
  })

  test('as parcelas da economia somam a economia do mês, com a parcela dos créditos menos o Fio B', () => {
    for (const id of ['h', 'h2', 'h3']) {
      const e = runScenario(id).result.economic
      assert.ok((e.compensationSavings ?? 0) > 0 && (e.fioBCostMonthly ?? 0) > 0, `${id}: parcelas`)
      const parts = e.solarDirectSavings + e.batterySolarSavings + e.peakShavingSavings + e.arbitrageNetSavings + (e.generatorEnergySavings ?? 0) - (e.generatorFuelCostMonthly ?? 0) + (e.compensationSavings ?? 0) - (e.fioBCostMonthly ?? 0)
      near(parts, e.monthlySavings, 0.01, `${id}: soma das parcelas`)
    }
  })

  test('GD I com injeção não paga Fio B; percentual informado na tela vale sobre a lei', () => {
    const gd1 = run({ ...scenario('h').options, gdType: 'GD1' }).result
    assert.equal(gd1.fioBCost, 0)
    const h = runScenario('h').result
    const custom = run({ ...scenario('h').options, fioBSharePercent: 30 }).result
    near(custom.fioBCost ?? Number.NaN, (h.fioBCost ?? Number.NaN) / 2, 0.01, '30% = metade de 60%')
  })
})

describe('projetos salvos antes do item 5', () => {
  // Até o item 5 a tela gravava "GD II" para pedidos entre 07/01/2022 e 07/01/2023 (pela lei, GD I) e "GD III"
  // para pedidos depois disso (pela lei, GD II). lib/project-storage.ts aplica legacyGdType ao abrir um projeto.
  const old = (gdType: 'GD1' | 'GD2' | 'GD3', accessRequestDate?: string) => ({ ...makeInputs().tariff, gdType, accessRequestDate, gridMode: undefined })
  test('o tipo de GD é refeito pela data do pedido de acesso ou, sem data, pelo sentido antigo', () => {
    assert.deepEqual(legacyGdType(old('GD3', '2025-03-10')), { gdType: 'GD2' })
    assert.deepEqual(legacyGdType(old('GD2', '2022-06-01')), { gdType: 'GD1' })
    assert.deepEqual(legacyGdType(old('GD3', '2023-01-07')), { gdType: 'GD1' })
    assert.deepEqual(legacyGdType(old('GD3', '2023-01-08')), { gdType: 'GD2' })
    assert.deepEqual(legacyGdType(old('GD3')), { gdType: 'GD2' })
    assert.deepEqual(legacyGdType(old('GD2')), { gdType: 'GD1' })
    assert.deepEqual(legacyGdType(old('GD1')), {})
  })
  test('projeto já salvo com o campo novo não é refeito', () => {
    assert.deepEqual(legacyGdType({ ...old('GD3', '2025-03-10'), gridMode: 'zero-export' }), {})
    assert.deepEqual(legacyGdType({ ...old('GD3'), gridMode: 'net-metering' }), {})
  })
  test('ao abrir (withDefaults), o projeto antigo de 2025 com injeção paga 60% do Fio B, não os 100% da GD III', () => {
    const h = runScenario('h').inputs
    const saved: Project = { id: 'p', name: 'antigo', createdAt: '', updatedAt: '', ...h, tariff: { ...h.tariff, gdType: 'GD3', accessRequestDate: '2025-03-10', gridMode: undefined } }
    const opened = withDefaults(JSON.parse(JSON.stringify(saved)))
    assert.equal(opened.tariff.gdType, 'GD2')
    assert.equal(opened.tariff.gridMode, 'zero-export')
    assert.equal(withDefaults(opened).tariff.gdType, 'GD2', 'abrir de novo não converte outra vez')
    const withInjection = (tariff: Project['tariff']) => simulateYear({ ...h, tariff: { ...tariff, gridMode: 'net-metering' } }, REFERENCE_YEAR, false).fioBCost ?? Number.NaN
    const fioB = withInjection(opened.tariff)
    // 87.884,656 kWh compensados no cenário h (item 11c: com a curva do dia pelo sol; antes 82.531,256).
    near(fioB, 87884.656 * 0.1 * 0.6, 0.01, 'GD II 2026: 60% do Fio B')
    near(withInjection(saved.tariff), fioB / 0.6, 0.01, 'sem a conversão seria GD III: 100%')
  })
})

describe('autoconsumo do ano (achado N1)', () => {
  test('N1: no autoconsumo, a energia de partida da bateria não conta como solar', () => {
    const inp = makeInputs({ kwp: 100, mode: 'pv-bess', bess: true, socMode: 'manual', initialSoc: 100 })
    inp.consumption.weekly!.dayAssignment[0] = 'util'
    inp.consumption.weekly!.dayAssignment[6] = 'util'
    const res = simulateYear(inp, REFERENCE_YEAR, false)
    assert.ok(res.selfConsumptionPercent <= 100 + 1e-9, `autoconsumo ${res.selfConsumptionPercent.toFixed(3)}%`)
    // O autoconsumo é o sol deste ano que chegou à carga: direto + o que passou pela bateria (com as perdas).
    const r = rows(res)
    assert.ok(res.selfConsumption <= sum(r, (x) => x.usefulGeneration) + sum(r, (x) => x.batteryChargeSolar) * 0.9 + 1e-6)
  })

  test('SOC inicial automático: autoconsumo = uso direto + descarga solar; SOC manual de 100%: sai a energia de partida que não volta', () => {
    for (const id of ['b', 'c1', 'c2', 'c3', 'd', 'e', 'f2', 'h3']) {
      const { result } = runScenario(id)
      const r = rows(result)
      near(result.selfConsumption, sum(r, (x) => x.usefulGeneration) + sum(r, (x) => x.batteryDischargeSolar), 0.01, `${id}: sem ajuste`)
    }
    // f1 começa cheio (260 kWh, tudo de origem desconhecida contado como solar) e termina no SOC mínimo (26 kWh).
    const f1 = runScenario('f1').result
    const r = rows(f1)
    const adjustment = sum(r, (x) => x.usefulGeneration) + sum(r, (x) => x.batteryDischargeSolar) - f1.selfConsumption
    near(f1.days.at(-1)!.endSoc, 10, 1e-6, 'f1 termina no SOC mínimo')
    near(adjustment, Math.sqrt(0.9) * (260 - 26), 0.01, 'f1: η × (260 − 26) kWh')
  })
})
