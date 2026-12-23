// VPL, TIR, payback e fluxo de caixa.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCashFlow, calculateIRR, calculateNPV, findPaybackYear } from '../lib/finance'
import type { InvestmentConfig } from '../lib/grid-zero-types'
import { makeInputs } from './helpers/fixtures'

const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`)
// TIR de referência por Newton-Raphson, independente da bisseção do motor.
function refIrr(flows: number[]): number {
  let r = 0.1
  for (let i = 0; i < 100; i++) {
    const f = flows.reduce((s, v, t) => s + v / (1 + r) ** t, 0)
    const df = flows.reduce((s, v, t) => s - (t * v) / (1 + r) ** (t + 1), 0)
    r -= f / df
  }
  return r
}

describe('finanças', () => {
  test('VPL de [−1000, 500, 500, 500] a 10% = 243,43', () => near(calculateNPV(0.1, [-1000, 500, 500, 500]), 243.4259954, 1e-6))
  test('TIR igual à referência de Newton e zera o VPL', () => {
    for (const flows of [[-1000, 500, 500, 500], [-5000, 800, 900, 1000, 1100, 1200, 1300, 1400], [-100, 0, 0, 150]]) {
      const irr = calculateIRR(flows)
      assert.ok(irr !== null)
      near(irr, refIrr(flows), 1e-6)
      near(calculateNPV(irr, flows), 0, 1e-4)
    }
  })
  test('TIR muito negativa (só o último ano positivo): a raiz existe e zera o VPL na escala dos termos descontados', () => {
    // Forma do cenário d2 com investimento: prejuízo todo ano e só o valor residual positivo no ano 25.
    const flows = [-900000, ...Array.from({ length: 24 }, (_, i) => -180000 * 1.045 ** i), 375683]
    const irr = calculateIRR(flows)
    assert.ok(irr !== null && irr < -0.5, `TIR ${irr}`)
    const scale = flows.reduce((s, v, t) => s + Math.abs(v) / (1 + irr) ** t, 0)
    near(calculateNPV(irr, flows) / scale, 0, 1e-9)
  })
  test('sem troca de sinal não há TIR', () => {
    assert.equal(calculateIRR([100, 200]), null)
    assert.equal(calculateIRR([-100, -200]), null)
  })
  test('payback com interpolação dentro do ano', () => {
    near(findPaybackYear([-1000, 400, 400, 400]) ?? Number.NaN, 2.5)
    near(findPaybackYear([-1000, 500, 500]) ?? Number.NaN, 2)
    assert.equal(findPaybackYear([-1000, 100, 100]), null)
  })
  test('fluxo só FV: degradação de 2% no 1º ano e 0,5% ao ano depois', () => {
    const inp = makeInputs()
    // Sem reajuste, sem inflação e sem troca de inversor, para isolar a degradação dos módulos.
    const investment: InvestmentConfig = { totalInvestment: 600000, annualMaintenanceCost: 5000, annualInterestRate: 10, systemLifespan: 25, tariffInflation: 0, generalInflation: 0, inverterReplacementYear: 0 }
    const cf = buildCashFlow({ moduleSavings: 100000, batterySavings: 0, investment, battery: inp.battery, generation: inp.generation, bessActive: false })
    assert.equal(cf.flows.length, 26)
    near(cf.flows[0], -600000)
    near(cf.flows[1], 100000 * 0.98 - 5000)
    near(cf.flows[2], 100000 * 0.98 * 0.995 - 5000)
    near(cf.flows[25], 100000 * 0.98 * 0.995 ** 24 - 5000)
    near(cf.npv, calculateNPV(0.1, cf.flows))
  })
})
