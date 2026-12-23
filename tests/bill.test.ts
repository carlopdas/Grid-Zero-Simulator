// Fatura Verde A4 (demanda única) do motor contra a fórmula de referência.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { computeBill } from '../lib/bill'
import { makeInputs } from './helpers/fixtures'
import { refBill } from './helpers/reference'

const line = (bill: ReturnType<typeof computeBill>, key: string) => bill.lines.find((l) => l.key === key)?.value ?? Number.NaN
const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`)

describe('fatura (computeBill)', () => {
  const tariff = makeInputs({ taxes: true }).tariff // contratada 135 kW, 41 R$/kW, ponta 2,75, fora 0,53, tributos 27,25%
  const base = { importPeak: 2000, importOffPeak: 20000, compensatedKwh: 0 }

  test('abaixo da contratada: fatura a contratada, sem ultrapassagem', () => {
    const bill = computeBill({ ...base, measuredDemandKw: 120 }, tariff)
    const ref = refBill({ energyPeak: 2000, energyOffPeak: 20000, demandKw: 120 }, tariff)
    near(line(bill, 'demand'), 135 * 41)
    near(line(bill, 'overrun'), 0)
    near(bill.total, ref.total)
  })
  test('acima da contratada e dentro da tolerância de 5%: fatura a medida, sem multa', () => {
    const bill = computeBill({ ...base, measuredDemandKw: 140 }, tariff)
    near(line(bill, 'demand'), 140 * 41)
    near(line(bill, 'overrun'), 0)
    near(bill.total, refBill({ energyPeak: 2000, energyOffPeak: 20000, demandKw: 140 }, tariff).total)
  })
  test('ultrapassagem: 2 × tarifa × (medida − contratada)', () => {
    const bill = computeBill({ ...base, measuredDemandKw: 150 }, tariff)
    near(line(bill, 'overrun'), 2 * 41 * 15)
    near(bill.total, refBill({ energyPeak: 2000, energyOffPeak: 20000, demandKw: 150 }, tariff).total)
  })
  test('tributos por dentro: total = subtotal ÷ (1 − alíquota)', () => {
    const bill = computeBill({ ...base, measuredDemandKw: 120 }, tariff)
    const subtotal = 2000 * 2.75 + 20000 * 0.53 + 135 * 41
    near(bill.total, subtotal / (1 - 0.2725))
  })
  test('faturamento mínimo e CIP', () => {
    const t = { ...makeInputs().tariff, minimumMonthlyBillCost: 50000, cipMonthly: 120 }
    const bill = computeBill({ ...base, measuredDemandKw: 120 }, t)
    near(bill.total, 50000 + 120)
    near(line(bill, 'minimum'), 50000 - (2000 * 2.75 + 20000 * 0.53 + 135 * 41))
  })
  test('tarifa desligada: fatura zero', () => {
    const bill = computeBill({ ...base, measuredDemandKw: 120 }, { ...tariff, enabled: false })
    assert.equal(bill.total, 0)
  })
  test('GD I não paga Fio B', () => {
    const t = makeInputs({ gdType: 'GD1', fioBRate: 0.25 }).tariff
    near(line(computeBill({ ...base, measuredDemandKw: 120, compensatedKwh: 1000 }, t), 'fioB'), 0)
  })
})
