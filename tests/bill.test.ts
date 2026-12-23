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
  const base = { importPeak: 2000, importOffPeak: 20000 }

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
    near(line(computeBill({ ...base, measuredDemandKw: 120, compensatedOffPeak: 1000 }, t), 'fioB'), 0)
  })
  // Lei 14.300/2022, art. 27 (era o todo A3 da Etapa 1: a tabela antiga cobrava 16,2% do Fio B em 2026).
  test('GD II em 2026 paga 60% da TUSD Fio B sobre a energia compensada', () => {
    const t = makeInputs({ gdType: 'GD2', fioBRate: 0.25 }).tariff
    near(line(computeBill({ ...base, measuredDemandKw: 120, compensatedOffPeak: 1000 }, t, 2026), 'fioB'), 150)
  })
  test('GD II segue a tabela da lei pelo ano simulado (2023 a 2028, 100% depois como premissa); GD III paga 100%', () => {
    const t = makeInputs({ gdType: 'GD2', fioBRate: 0.25 }).tariff
    const fioB = (year: number, tariff = t) => line(computeBill({ ...base, measuredDemandKw: 120, compensatedOffPeak: 1000 }, tariff, year), 'fioB')
    for (const [year, percent] of [[2023, 15], [2024, 30], [2025, 45], [2026, 60], [2027, 75], [2028, 90], [2029, 100], [2035, 100]]) near(fioB(year), 2.5 * percent)
    near(fioB(2026, { ...t, gdType: 'GD3' }), 250)
    near(fioB(2026, { ...t, referenceYear: 2027 }), 150, 0.01) // o ano passado para a fatura vale sobre o do projeto
    near(line(computeBill({ ...base, measuredDemandKw: 120, compensatedOffPeak: 1000 }, { ...t, referenceYear: 2027 }), 'fioB'), 187.5) // sem ano, o do projeto
  })
  test('percentual do Fio B informado na tela vale sobre a lei', () => {
    const t = { ...makeInputs({ gdType: 'GD2', fioBRate: 0.25 }).tariff, fioBSharePercent: 20 }
    near(line(computeBill({ ...base, measuredDemandKw: 120, compensatedOffPeak: 1000 }, t, 2026), 'fioB'), 50)
  })
  test('créditos abatem a energia de cada posto, nunca além do consumido, e o Fio B usa a tarifa do posto', () => {
    const t = { ...makeInputs({ gdType: 'GD2', fioBRate: 0.1 }).tariff, fioBRatePeak: 1.2 }
    const bill = computeBill({ ...base, measuredDemandKw: 120, compensatedPeak: 500, compensatedOffPeak: 30000 }, t, 2026)
    near(line(bill, 'energyPeak'), (2000 - 500) * 2.75)
    near(line(bill, 'energyOffPeak'), 0) // 30.000 kWh de crédito para 20.000 kWh consumidos
    near(line(bill, 'fioB'), (500 * 1.2 + 20000 * 0.1) * 0.6)
    const ref = refBill({ energyPeak: 1500, energyOffPeak: 0, demandKw: 120, fioBPeak: 500, fioBOffPeak: 20000 }, t)
    near(bill.total, ref.total)
  })
})
