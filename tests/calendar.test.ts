// Calendário de 2026: dias, fins de semana e feriados nacionais fixos.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildYear, getDayBaseLoad } from '../lib/calendar'
import { LOAD_SATURDAY, LOAD_WEEKDAY, makeInputs } from './helpers/fixtures'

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
