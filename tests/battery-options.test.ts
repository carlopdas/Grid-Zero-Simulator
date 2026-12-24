// Item 11e do plano: a opção "guardar o sol para a ponta" (M2), desligada por padrão, e a reserva da arbitragem, que só
// vale com a arbitragem ligada. A opção de descontar o sol previsto na recarga (M1) foi reprovada na revisão e saiu.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { simulateYear } from '../lib/year-simulation'
import { effectiveMinSoc } from '../lib/finance'
import { makeInputs, REFERENCE_YEAR, type CaseOptions } from './helpers/fixtures'
import { checkInvariants, KWH_TOL } from './helpers/checks'

type Inputs = ReturnType<typeof makeInputs>
const run = (inputs: Inputs) => simulateYear(inputs, REFERENCE_YEAR, true)
const build = (o: CaseOptions, patch: Partial<Inputs['battery']> = {}) => {
  const inputs = makeInputs(o)
  Object.assign(inputs.battery, patch)
  return inputs
}
const rows = (r: ReturnType<typeof run>) => r.days.flatMap((d) => d.hourlyData)
const total = (r: ReturnType<typeof run>, pick: (h: ReturnType<typeof rows>[number]) => number) => rows(r).reduce((s, h) => s + pick(h), 0)
const bill = (r: ReturnType<typeof run>) => r.months.reduce((s, m) => s + m.billAfter.total, 0)
const hourly = (r: ReturnType<typeof run>) => rows(r).map((h) => [h.batteryChargeSolar, h.batteryChargeGrid, h.batteryDischarge, h.gridImport, h.curtailed])
const balanced = (r: ReturnType<typeof run>, inputs: Inputs) => {
  const rep = checkInvariants(r, inputs)
  assert.ok(rep.maxSolarBalanceErr < KWH_TOL && rep.maxLoadBalanceErr < KWH_TOL && rep.maxStoredLedgerErr < KWH_TOL, JSON.stringify(rep))
  assert.equal(rep.socOutOfRange + rep.chargeOverPower + rep.dischargeOverPower + rep.negativeValues, 0, JSON.stringify(rep))
}

describe('M2: guardar o sol para a ponta (sem compra da rede)', () => {
  const selfUse: CaseOptions = { mode: 'pv-bess', kwp: 250, bess: true }

  test('desligada por padrão: o resultado é o mesmo de antes', () => {
    assert.deepEqual(hourly(run(build(selfUse, { solarForPeak: false }))), hourly(run(build(selfUse))))
  })

  test('nos dias com ponta, a bateria só descarrega na ponta; nos dias sem ponta, a qualquer hora', () => {
    const inputs = build(selfUse, { solarForPeak: true })
    const r = run(inputs)
    for (const d of r.days) {
      const hasPeak = d.hourlyData.some((h) => h.isPeakHour)
      if (hasPeak) assert.ok(d.hourlyData.every((h) => h.isPeakHour || h.batteryDischarge === 0), `${d.day.date}: descarga fora da ponta`)
    }
    const offPeakDaysDischarge = r.days.filter((d) => !d.hourlyData.some((h) => h.isPeakHour)).reduce((s, d) => s + d.hourlyData.reduce((x, h) => x + h.batteryDischarge, 0), 0)
    assert.ok(offPeakDaysDischarge > 0, 'nos dias sem ponta a bateria atende a carga')
    balanced(r, inputs)
  })

  test('no caso de teste, a ponta passa a usar o sol guardado e a fatura cai', () => {
    const off = run(build(selfUse))
    const on = run(build(selfUse, { solarForPeak: true }))
    assert.equal(total(off, (h) => (h.isPeakHour ? h.batteryDischarge : 0)), 0, 'sem a opção, nada chega à ponta')
    assert.ok(total(on, (h) => (h.isPeakHour ? h.batteryDischarge : 0)) > 18000)
    assert.equal(total(on, (h) => h.batteryChargeGrid), 0, 'continua sem compra da rede')
    assert.ok(bill(on) < bill(off) - 30000, `${bill(off).toFixed(2)} → ${bill(on).toFixed(2)}`)
  })

  test('não muda nada com compra da rede, nem sem tarifa', () => {
    const arbitrage: CaseOptions = { mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'auto_optimization' }
    assert.deepEqual(hourly(run(build(arbitrage, { solarForPeak: true }))), hourly(run(build(arbitrage))))
    const noTariff = (patch: Partial<Inputs['battery']>) => { const inputs = build(selfUse, patch); inputs.tariff.enabled = false; return run(inputs) }
    assert.deepEqual(hourly(noTariff({ solarForPeak: true })), hourly(noTariff({})))
  })
})

describe('reserva da arbitragem só com a arbitragem ligada', () => {
  test('SOC mínimo efetivo', () => {
    const base = { minSoc: 10, dod: 90, arbitrageMinSoc: 40 }
    assert.equal(effectiveMinSoc({ ...base, arbitrageEnabled: false }), 10)
    assert.equal(effectiveMinSoc({ ...base, arbitrageEnabled: true }), 40)
    assert.equal(effectiveMinSoc({ minSoc: 20, dod: 70, arbitrageEnabled: true, arbitrageMinSoc: 10 }), 30)
  })

  test('com a arbitragem desligada, a bateria desce abaixo da reserva escondida', () => {
    const r = run(build({ mode: 'pv-bess', kwp: 250, bess: true }, { arbitrageMinSoc: 40 }))
    assert.ok(Math.min(...rows(r).map((h) => h.soc)) < 40 - 1e-6)
    const withArbitrage = run(build({ mode: 'pv-bess', kwp: 250, bess: true, arbitrage: true, strategy: 'solar_only' }, { arbitrageMinSoc: 40 }))
    assert.ok(Math.min(...rows(withArbitrage).map((h) => h.soc)) >= 40 - 1e-6)
  })
})
