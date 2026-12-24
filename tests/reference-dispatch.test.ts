// O motor reproduz, hora a hora, o despacho e a fatura da referência independente
// nos cenários sem arbitragem (os de arbitragem estão em known-issues.test.ts).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS } from './helpers/fixtures'
import { bessActive, KWH_TOL, runScenario, usableBounds } from './helpers/checks'
import { refBill, refYearSelfConsumption } from './helpers/reference'
import { resolveGenerator } from '../lib/generator'

describe('motor = referência independente (autoconsumo)', () => {
  for (const s of SCENARIOS.filter((x) => x.matchesReference)) {
    describe(`cenário ${s.id}: ${s.description}`, () => {
      const { inputs, result } = runScenario(s.id)
      const active = bessActive(inputs)
      const { capacity, minSoc, maxSoc, eta } = usableBounds(inputs)
      const ref = refYearSelfConsumption({
        kwp: inputs.generation.installedPower, inverterKw: inputs.generation.inverterAcPowerKw ?? 0,
        bess: active, capacity, chargePower: inputs.battery.chargePower, dischargePower: inputs.battery.dischargePower, eta,
        eMin: (minSoc / 100) * capacity, eMax: (maxSoc / 100) * capacity,
        genset: inputs.generator.enabled, generatorKw: inputs.generator.nominalPower,
        generatorMode: resolveGenerator(inputs.generator).dispatchMode, generatorMinKw: inputs.generator.nominalPower * resolveGenerator(inputs.generator).minLoadPercent / 100,
      }, active ? (result.days[0].startSoc / 100) * capacity : 0, (dayIndex, hour) => result.days[dayIndex].hourlyData[hour].isPeakHour)
      const motor = result.days.flatMap((d) => d.hourlyData)

      test('mesma importação, carga, descarga, gerador e energia armazenada em todas as horas', () => {
        assert.equal(motor.length, ref.length)
        let worst = 0, where = ''
        motor.forEach((r, i) => {
          const q = ref[i]
          const diffs = [r.gridImport - q.gridImport, r.batteryDischarge - q.discharge, r.batteryCharge - q.chargeSolar, r.generatorOutput - q.generator,
            active ? (r.soc / 100) * capacity - q.stored : 0, r.originalGeneration - q.generation, r.load - q.load]
          const d = Math.max(...diffs.map(Math.abs))
          if (d > worst) { worst = d; where = `${result.days[q.dayIndex].day.date} ${q.hour}h` }
        })
        assert.ok(worst < KWH_TOL, `maior diferença ${worst} kWh em ${where}`)
      })

      // Em Grid Zero não há crédito nem Fio B; a fatura com créditos é conferida em grid-injection.test.ts.
      if (inputs.tariff.gridMode !== 'net-metering') {
        test('fatura mensal (antes e depois) igual à fatura de referência sobre a mesma série', () => {
          for (const m of result.months) {
            const hours = result.days.filter((d) => d.day.month === m.month).flatMap((d) => d.hourlyData)
            const after = refBill({ energyPeak: m.importPeak, energyOffPeak: m.importOffPeak, demandKw: Math.max(...hours.map((h) => h.gridImport)) }, inputs.tariff)
            const before = refBill({ energyPeak: m.loadPeak, energyOffPeak: m.loadOffPeak, demandKw: Math.max(...hours.map((h) => h.load)) }, inputs.tariff)
            assert.ok(Math.abs(m.billAfter.total - after.total) < 0.01, `mês ${m.month + 1}: depois ${m.billAfter.total} vs ${after.total}`)
            assert.ok(Math.abs(m.billBefore.total - before.total) < 0.01, `mês ${m.month + 1}: antes ${m.billBefore.total} vs ${before.total}`)
          }
        })
      }
    })
  }
})
