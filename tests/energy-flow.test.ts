// Fluxo de energia (item 10): o balanço fecha no dia e no ano (entradas = saídas, diferença menor que 0,1 kWh)
// e os números batem com a referência independente de tests/helpers/reference.ts.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SCENARIOS, makeInputs } from './helpers/fixtures'
import { bessActive, runScenario, usableBounds } from './helpers/checks'
import { refYearSelfConsumption } from './helpers/reference'
import { resolveGenerator } from '../lib/generator'
import { batteryBankKwh, dayEnergyFlow, energyFlow, yearEnergyFlow, type EnergyFlowResult, type FlowNodeId } from '../lib/energy-flow'

const BALANCE_TOL = 0.1 // critério de aceite do plano: diferença menor que 0,1 kWh no dia e no ano
const out = (f: EnergyFlowResult, node: FlowNodeId) => f.links.filter((l) => l.source === node).reduce((s, l) => s + l.value, 0)
const into = (f: EnergyFlowResult, node: FlowNodeId) => f.links.filter((l) => l.target === node).reduce((s, l) => s + l.value, 0)
const link = (f: EnergyFlowResult, source: FlowNodeId, target: FlowNodeId) => f.links.find((l) => l.source === source && l.target === target)?.value ?? 0

describe('fluxo de energia: balanço no dia e no ano', () => {
  for (const s of SCENARIOS) {
    test(`cenário ${s.id}: entradas = saídas em todos os dias e no ano, sem perda negativa`, () => {
      const { inputs, result } = runScenario(s.id)
      const bank = batteryBankKwh(inputs.battery, inputs.analysisMode)
      let worst = 0, where = ''
      for (const day of result.days) {
        const f = dayEnergyFlow(day, bank)
        if (Math.abs(f.difference) > worst) { worst = Math.abs(f.difference); where = day.day.date }
        assert.ok(f.batteryLossesKwh > -1e-6, `${day.day.date}: perdas ${f.batteryLossesKwh}`)
        // a bateria fecha: o que entra nela é o que sai
        assert.ok(Math.abs(into(f, 'battery') - out(f, 'battery')) < 1e-6, `${day.day.date}: nó da bateria`)
      }
      assert.ok(worst < BALANCE_TOL, `maior diferença ${worst} kWh em ${where}`)
      const year = yearEnergyFlow(result.days, bank)
      assert.ok(Math.abs(year.difference) < BALANCE_TOL, `ano: ${year.difference} kWh`)
    })
  }

  test('o sol, a rede, o gerador e a carga do fluxo do ano são os totais do motor', () => {
    for (const s of SCENARIOS) {
      const { inputs, result } = runScenario(s.id)
      const rows = result.days.flatMap((d) => d.hourlyData)
      const total = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + pick(r), 0)
      const f = yearEnergyFlow(result.days, batteryBankKwh(inputs.battery, inputs.analysisMode))
      assert.ok(Math.abs(out(f, 'solar') - total((r) => r.originalGeneration)) < 1e-6, `${s.id}: solar`)
      assert.ok(Math.abs(out(f, 'grid') - total((r) => r.gridImport)) < 1e-6, `${s.id}: rede`)
      assert.ok(Math.abs(out(f, 'generator') - total((r) => r.generatorOutput)) < 1e-6, `${s.id}: gerador`)
      assert.ok(Math.abs(into(f, 'load') - total((r) => r.load)) < 1e-6, `${s.id}: carga`)
      assert.ok(Math.abs(into(f, 'load') - result.totalConsumed) < 1e-6, `${s.id}: consumo do ano`)
    }
  })

  test('perdas da bateria = carga × (1 − η) + descarga × (1/η − 1), com η = √eficiência', () => {
    for (const s of SCENARIOS.filter((x) => bessActive(runScenario(x.id).inputs))) {
      const { inputs, result } = runScenario(s.id)
      const { eta } = usableBounds(inputs)
      const rows = result.days.flatMap((d) => d.hourlyData)
      const expected = rows.reduce((a, r) => a + (r.batteryChargeSolar + r.batteryChargeGrid) * (1 - eta) + r.batteryDischarge * (1 / eta - 1), 0)
      const f = yearEnergyFlow(result.days, batteryBankKwh(inputs.battery, inputs.analysisMode))
      assert.ok(expected > 0, s.id)
      assert.ok(Math.abs(f.batteryLossesKwh - expected) < BALANCE_TOL, `${s.id}: ${f.batteryLossesKwh} vs ${expected}`)
    }
  })

  test('energia guardada de um dia para o outro aparece como "Já na bateria" e "Fica na bateria"', () => {
    const { inputs, result } = runScenario('b')
    const bank = batteryBankKwh(inputs.battery, inputs.analysisMode)
    const flows = result.days.map((d) => dayEnergyFlow(d, bank))
    assert.ok(flows.some((f) => link(f, 'storedBefore', 'battery') > 1), 'dia que usa energia guardada antes')
    assert.ok(flows.some((f) => link(f, 'battery', 'storedAfter') > 1), 'dia que termina com mais energia guardada')
    for (const f of flows) assert.ok(link(f, 'storedBefore', 'battery') === 0 || link(f, 'battery', 'storedAfter') === 0, 'nunca os dois no mesmo período')
  })

  test('capacidade do banco igual à do motor: no mínimo 1 unidade, zero sem bateria', () => {
    const base = makeInputs({ mode: 'pv-bess', bess: true })
    assert.equal(batteryBankKwh(base.battery, 'pv-bess'), 260)
    assert.equal(batteryBankKwh({ ...base.battery, quantity: 0 }, 'pv-bess'), 260)
    assert.equal(batteryBankKwh({ ...base.battery, quantity: 3 }, 'pv-bess'), 780)
    assert.equal(batteryBankKwh(base.battery, 'pv-only'), 0)
    assert.equal(batteryBankKwh({ ...base.battery, enabled: false }, 'pv-bess'), 0)
    assert.equal(energyFlow([], 0, 0).difference, 0)
  })
})

describe('fluxo de energia = referência independente', () => {
  for (const s of SCENARIOS.filter((x) => x.matchesReference)) {
    test(`cenário ${s.id}: cada ligação do fluxo, por dia e no ano`, () => {
      const { inputs, result } = runScenario(s.id)
      const active = bessActive(inputs)
      const { capacity, minSoc, maxSoc, eta } = usableBounds(inputs)
      const g = resolveGenerator(inputs.generator)
      const initial = active ? (result.days[0].startSoc / 100) * capacity : 0
      const ref = refYearSelfConsumption({
        kwp: inputs.generation.installedPower, inverterKw: inputs.generation.inverterAcPowerKw ?? 0,
        bess: active, capacity, chargePower: inputs.battery.chargePower, dischargePower: inputs.battery.dischargePower, eta,
        eMin: (minSoc / 100) * capacity, eMax: (maxSoc / 100) * capacity,
        genset: inputs.generator.enabled, generatorKw: inputs.generator.nominalPower,
        generatorMode: g.dispatchMode, generatorMinKw: inputs.generator.nominalPower * g.minLoadPercent / 100,
      }, initial, (dayIndex, hour) => result.days[dayIndex].hourlyData[hour].isPeakHour)
      const injection = inputs.tariff.gridMode === 'net-metering'
      const bank = batteryBankKwh(inputs.battery, inputs.analysisMode)
      // Fluxo da referência: mesmas ligações, contadas com os números dela.
      const refFlow = (rows: typeof ref, storedStart: number) => {
        const sum = (pick: (r: (typeof ref)[number]) => number) => rows.reduce((a, r) => a + pick(r), 0)
        const storedEnd = rows.length > 0 ? rows[rows.length - 1].stored : storedStart
        return {
          'solar>load': sum((r) => r.direct), 'solar>battery': sum((r) => r.chargeSolar), 'battery>load': sum((r) => r.discharge),
          'grid>load': sum((r) => r.gridImport), 'generator>load': sum((r) => r.generator), 'solar>clipping': sum((r) => r.clip),
          'solar>export': injection ? sum((r) => r.surplus) : 0, 'solar>curtailment': injection ? 0 : sum((r) => r.surplus),
          'battery>losses': sum((r) => r.chargeSolar) - sum((r) => r.discharge) - (storedEnd - storedStart),
          'storedBefore>battery': Math.max(0, storedStart - storedEnd), 'battery>storedAfter': Math.max(0, storedEnd - storedStart),
        } as Record<string, number>
      }
      const compare = (f: EnergyFlowResult, r: Record<string, number>, label: string) => {
        for (const [key, value] of Object.entries(r)) {
          const [source, target] = key.split('>') as [FlowNodeId, FlowNodeId]
          assert.ok(Math.abs(link(f, source, target) - value) < BALANCE_TOL, `${label} ${key}: ${link(f, source, target)} vs ${value}`)
        }
      }
      let stored = initial
      result.days.forEach((day, i) => {
        const rows = ref.filter((r) => r.dayIndex === i)
        compare(dayEnergyFlow(day, bank), refFlow(rows, stored), day.day.date)
        stored = rows[rows.length - 1].stored
      })
      compare(yearEnergyFlow(result.days, bank), refFlow(ref, initial), 'ano')
    })
  }
})

describe('tela do fluxo de energia', () => {
  const source = readFileSync(join(process.cwd(), 'components/grid-zero/energy-flow.tsx'), 'utf8')
  const dashboard = readFileSync(join(process.cwd(), 'components/grid-zero/dashboard.tsx'), 'utf8')
  test('usa o balanço de lib/energy-flow.ts e soma também as ligações pequenas que não desenha', () => {
    assert.match(source, /dayEnergyFlow\(selectedDay, capacityKwh\)/)
    assert.match(source, /yearEnergyFlow\(days, capacityKwh\)/)
    assert.match(source, /const entries = flow\?\.entries/)
    assert.ok(!/Curtailment/.test(source), 'rótulo em inglês')
    assert.match(dashboard, /capacityKwh=\{batteryBankKwh\(battery, analysisMode\)\}/)
  })
})
