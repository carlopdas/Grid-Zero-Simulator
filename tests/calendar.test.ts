// Calendário de 2026: dias, fins de semana e feriados nacionais fixos.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildYear, getDayBaseLoad } from '../lib/calendar'
import { LOAD_SATURDAY, LOAD_WEEKDAY, makeInputs } from './helpers/fixtures'
import { defaultBattery, defaultTariff } from '../lib/defaults'

describe('calendário', () => {
  const inp = makeInputs()
  const year = buildYear(2026, inp.tariff, inp.consumption)
  test('365 dias, datas em sequência', () => {
    assert.equal(year.length, 365)
    assert.equal(year[0].date, '2026-01-01')
    assert.equal(year[364].date, '2026-12-31')
  })
  test('sábado e domingo nunca são dia útil', () => {
    for (const d of year) if (d.weekday === 0 || d.weekday === 6) assert.equal(d.isBusinessDay, false, d.date)
  })
  test('feriados nacionais fixos não são dia útil', () => {
    for (const key of ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']) {
      const d = year.find((x) => x.date === `2026-${key}`)
      assert.ok(d && d.isHoliday && !d.isBusinessDay, key)
    }
  })
  // REN ANEEL 1.000/2021 (item 11b, M3): os três dias móveis valem sempre, a segunda de Carnaval tem ponta.
  test('terça de Carnaval, Sexta-feira da Paixão e Corpus Christi fora da ponta; segunda de Carnaval com ponta', () => {
    for (const flag of [undefined, false, true]) {
      const y = buildYear(2026, { ...inp.tariff, includeMovableHolidays: flag }, inp.consumption)
      const at = (key: string) => y.find((x) => x.date === `2026-${key}`)!
      for (const key of ['02-17', '04-03', '06-04']) assert.ok(at(key).isHoliday && !at(key).isBusinessDay, `${key} (${flag})`)
      assert.equal(at('02-16').isBusinessDay, true, `segunda de Carnaval (${flag})`)
      assert.equal(y.filter((d) => d.isBusinessDay).length, 250, `dias úteis de 2026 (${flag})`)
    }
    // Outro ano, para a conta da Páscoa: 2027 tem Páscoa em 28/03.
    const y27 = buildYear(2027, inp.tariff, inp.consumption)
    for (const key of ['02-09', '03-26', '05-27']) assert.ok(!y27.find((x) => x.date === `2027-${key}`)!.isBusinessDay, `2027-${key}`)
    assert.equal(y27.find((x) => x.date === '2027-02-08')!.isBusinessDay, true, 'segunda de Carnaval de 2027')
  })
  test('20 de novembro fora da ponta só a partir de 2024 (REN 1.101/2024)', () => {
    const y23 = buildYear(2023, inp.tariff, inp.consumption), y24 = buildYear(2024, inp.tariff, inp.consumption)
    assert.equal(y23.find((x) => x.date === '2023-11-20')!.isBusinessDay, true, '2023: segunda-feira com ponta')
    assert.equal(y24.find((x) => x.date === '2024-11-20')!.isBusinessDay, false, '2024: quarta-feira sem ponta')
  })
  test('padrão: ponta de 3 h, 18 h às 21 h, e janelas da bateria alinhadas a ela', () => {
    assert.deepEqual(defaultTariff.peakHours, { start: 18, end: 21 })
    assert.deepEqual([defaultBattery.dischargeWindowStart, defaultBattery.dischargeWindowEnd], [18, 21])
    assert.deepEqual([defaultBattery.chargeWindowStart, defaultBattery.chargeWindowEnd], [21, 18])
  })
  test('modo fixo limita os dias úteis por mês', () => {
    const fixed = buildYear(2026, { ...inp.tariff, businessDaysMode: 'fixed', businessDaysPerMonth: 20 }, inp.consumption)
    for (let m = 0; m < 12; m++) assert.ok(fixed.filter((d) => d.month === m && d.isBusinessDay).length <= 20)
  })
  test('perfil de carga por dia da semana; domingo sem operação', () => {
    const mon = year.find((d) => d.weekday === 1)!, sat = year.find((d) => d.weekday === 6)!, sun = year.find((d) => d.weekday === 0)!
    assert.deepEqual(getDayBaseLoad(inp.consumption, mon), LOAD_WEEKDAY)
    assert.deepEqual(getDayBaseLoad(inp.consumption, sat), LOAD_SATURDAY)
    assert.deepEqual(getDayBaseLoad(inp.consumption, sun), Array(24).fill(0))
  })
})
