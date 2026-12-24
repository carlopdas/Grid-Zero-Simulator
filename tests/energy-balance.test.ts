// Conservação de energia e limites físicos, hora a hora, nas 8.760 horas de cada cenário.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS } from './helpers/fixtures'
import { checkInvariants, KWH_TOL, runScenario } from './helpers/checks'

describe('balanço de energia e limites físicos', () => {
  for (const s of SCENARIOS) {
    describe(`cenário ${s.id}: ${s.description}`, () => {
      const { inputs, result } = runScenario(s.id)
      const rep = checkInvariants(result, inputs)
      const noBattery = !(inputs.battery.enabled && inputs.analysisMode === 'pv-bess') ? 'cenário sem bateria' : false
      const noGenerator = !inputs.generator.enabled ? 'cenário sem gerador' : false
      test('simula 365 dias de 24 horas', () => {
        assert.equal(result.days.length, 365)
        for (const d of result.days) assert.equal(d.hourlyData.length, 24)
      })
      test('geração após o inversor = uso direto + carga solar + corte + injeção', () => assert.ok(rep.maxSolarBalanceErr < KWH_TOL, `erro máx ${rep.maxSolarBalanceErr} kWh`))
      test('Grid Zero não injeta; com injeção, a sobra não é cortada', () => {
        assert.equal(rep.exportInGridZero, 0, 'horas com injeção em Grid Zero')
        assert.equal(rep.curtailWithInjection, 0, 'horas com corte no modo com injeção')
      })
      test('carga = uso direto + descarga + gerador + rede (sem a carga da bateria)', () => assert.ok(rep.maxLoadBalanceErr < KWH_TOL, `erro máx ${rep.maxLoadBalanceErr} kWh`))
      test('nenhuma grandeza de energia negativa', () => assert.equal(rep.negativeValues, 0))
      test('carga e descarga dentro da potência do PCS', { skip: noBattery }, () => {
        assert.equal(rep.chargeOverPower, 0)
        assert.equal(rep.dischargeOverPower, 0)
      })
      test('gerador dentro da potência nominal', { skip: noGenerator }, () => assert.equal(rep.generatorOverPower, 0))
      test('gerador nunca abaixo da potência mínima e só nas horas que a regra permite', { skip: noGenerator }, () => {
        assert.equal(rep.generatorBelowMin, 0)
        assert.equal(rep.generatorOutsideRule, 0)
      })
      test('SOC dentro de [mínimo efetivo, máximo] e coerente com a energia que entra e sai', { skip: noBattery }, () => {
        assert.equal(rep.socOutOfRange, 0)
        assert.ok(rep.maxStoredLedgerErr < KWH_TOL, `erro máx ${rep.maxStoredLedgerErr} kWh`)
      })
      test('o SOC final de um dia é o inicial do dia seguinte', { skip: noBattery }, () => assert.ok(rep.maxDayContinuityErr < 1e-9))
    })
  }
})
