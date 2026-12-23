// Consumo (item 6 do plano, achado C1): no estado padrão a energia sai dos kW horários.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { consumptionTotals, fallbackWeekly, impliedFactorText, impliedMonthlyFactors, switchMonthlyMode, weeklyMonthBase } from '../lib/consumption'
import { simulateYear } from '../lib/year-simulation'
import { generateSyntheticProfile } from '../lib/simulation-engine'
import { withDefaults, type Project } from '../lib/project-storage'
import type { ConsumptionProfile, SimulationInputs, WeeklyConsumption } from '../lib/grid-zero-types'
import { DAYS_IN_MONTH, makeInputs, REFERENCE_YEAR } from './helpers/fixtures'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`)
const daysIn2026 = 365

// Mesmo consumo inicial da tela (components/grid-zero/dashboard.tsx): perfil comercial de 100 kWh/dia e os 12
// meses guardados como 100 kWh × dias do mês.
const defaultConsumption = (): ConsumptionProfile => ({
  mode: 'daily', type: 'comercial', dailyConsumption: 100, weeklyConsumption: 700, monthlyConsumption: (100 * 365) / 12, annualConsumption: 36500,
  hourlyProfile: generateSyntheticProfile('comercial', 100), monthlyProfile: DAYS_IN_MONTH.map((days) => 100 * days),
})
const loadOnly = (consumption: ConsumptionProfile): SimulationInputs => ({ ...makeInputs({ mode: 'load-only' }), consumption })
const annual = (consumption: ConsumptionProfile) => simulateYear(loadOnly(consumption), REFERENCE_YEAR, false).totalConsumed
const scaleProfiles = (weekly: WeeklyConsumption, k: number): WeeklyConsumption => ({ ...weekly, profiles: weekly.profiles.map((p) => ({ ...p, hourly: p.hourly.map((v) => v * k) })) })

describe('consumo', () => {
  test('C1: no estado padrão, dobrar os kW horários dobra a energia do ano', () => {
    const consumption = defaultConsumption()
    const weekly = fallbackWeekly(consumption)
    assert.equal(weekly.monthlyMode, 'factor')
    const once = annual({ ...consumption, weekly })
    near(once, 100 * daysIn2026, 1e-6, 'ano com 100 kWh/dia')
    const twice = annual({ ...consumption, weekly: scaleProfiles(weekly, 2) })
    near(twice, 2 * once, 1e-6, 'dobro')
    assert.ok(!simulateYear(loadOnly({ ...consumption, weekly }), REFERENCE_YEAR, false).warnings.some((w) => w.id === 'monthly-kwh-fixes-total'))
  })

  test('modo kWh: o total de cada mês fica fixo e o aviso diz que os kW horários só dão a forma', () => {
    const consumption = defaultConsumption()
    const weekly: WeeklyConsumption = { ...fallbackWeekly(consumption), monthlyMode: 'kwh', monthlyKwh: DAYS_IN_MONTH.map((d) => 100 * d), monthlyKwhInformed: true }
    const doubled = scaleProfiles(weekly, 2)
    near(annual({ ...consumption, weekly: doubled }), annual({ ...consumption, weekly }), 1e-6, 'energia igual')
    const result = simulateYear(loadOnly({ ...consumption, weekly: doubled }), REFERENCE_YEAR, false)
    const warning = result.warnings.find((w) => w.id === 'monthly-kwh-fixes-total')
    assert.ok(warning, 'aviso')
    assert.match(warning.message, /multiplicados por 0,5, conforme/)
    assert.ok(!simulateYear(loadOnly({ ...consumption, weekly }), REFERENCE_YEAR, false).warnings.some((w) => w.id === 'monthly-kwh-fixes-total'), 'sem aviso quando os meses batem com o perfil')
  })

  test('projeto antigo: os 12 meses guardados só viram kWh fixo quando diferem do perfil', () => {
    const same = defaultConsumption()
    assert.equal(fallbackWeekly(same).monthlyMode, 'factor')
    // Os meses que só repetiam o perfil não ficam guardados como kWh informados.
    assert.deepEqual(fallbackWeekly(same).monthlyKwh, Array(12).fill(0))
    assert.equal(fallbackWeekly(same).monthlyKwhInformed, false)
    // Fevereiro com 29 dias (ano bissexto) também é "igual ao perfil".
    assert.equal(fallbackWeekly({ ...same, monthlyProfile: same.monthlyProfile.map((v, m) => (m === 1 ? 2900 : v)) }).monthlyMode, 'factor')
    // Meses medidos na fatura, diferentes do perfil: ficam fixos.
    const measured = { ...same, monthlyProfile: same.monthlyProfile.map((v, m) => v * (m < 6 ? 1.2 : 0.8)) }
    const weekly = fallbackWeekly(measured)
    assert.equal(weekly.monthlyMode, 'kwh')
    near(annual({ ...measured, weekly }), measured.monthlyProfile.reduce((a, b) => a + b, 0), 1e-6, 'energia = meses informados')
    assert.equal(fallbackWeekly({ ...same, monthlyProfile: [] }).monthlyMode, 'factor')
    // Projeto que já tem perfis por dia da semana fica como está.
    const own: WeeklyConsumption = { ...weekly, monthlyMode: 'kwh' }
    assert.equal(fallbackWeekly({ ...same, weekly: own }), own)
  })

  test('ao abrir um projeto antigo sem perfis por dia (withDefaults), vale a mesma regra', () => {
    const base = makeInputs()
    const project = (consumption: ConsumptionProfile): Project => ({ id: 'p', name: 'antigo', createdAt: '', updatedAt: '', ...base, consumption })
    const opened = withDefaults(JSON.parse(JSON.stringify(project(defaultConsumption()))))
    assert.equal(opened.consumption.weekly?.monthlyMode, 'factor')
    near(annual(opened.consumption), 100 * daysIn2026, 1e-6, 'ano com 100 kWh/dia')
    const measured = defaultConsumption()
    measured.monthlyProfile = measured.monthlyProfile.map((v, m) => v * (m < 6 ? 1.2 : 0.8))
    assert.equal(withDefaults(JSON.parse(JSON.stringify(project(measured)))).consumption.weekly?.monthlyMode, 'kwh')
  })

  test('trocar de Fator para kWh sem kWh informados não muda a energia; de kWh para Fator mantém os fatores', () => {
    const inputs = makeInputs({ mode: 'load-only' })
    const weekly: WeeklyConsumption = { ...inputs.consumption.weekly!, monthlyFactor: Array.from({ length: 12 }, (_, m) => 1 + m / 20), monthlyKwh: Array(12).fill(0) }
    const asKwh = switchMonthlyMode(weekly, 'kwh', REFERENCE_YEAR)
    assert.equal(asKwh.monthlyMode, 'kwh')
    const byMonth = (w: WeeklyConsumption) => simulateYear({ ...inputs, consumption: { ...inputs.consumption, weekly: w } }, REFERENCE_YEAR, false).months.map((m) => m.load)
    const before = byMonth(weekly), after = byMonth(asKwh)
    before.forEach((value, m) => near(after[m], value, 1e-6, `mês ${m + 1}`))
    const back = switchMonthlyMode(asKwh, 'factor', REFERENCE_YEAR)
    assert.equal(back.monthlyMode, 'factor')
    assert.deepEqual(back.monthlyFactor, weekly.monthlyFactor)
    assert.equal(switchMonthlyMode(weekly, 'factor', REFERENCE_YEAR), weekly)
    // kWh copiados do perfil não contam como informados: depois de mudar o perfil, a volta para kWh copia de novo.
    assert.equal(asKwh.monthlyKwhInformed, false)
    const again = switchMonthlyMode(scaleProfiles(back, 2), 'kwh', REFERENCE_YEAR)
    again.monthlyKwh.forEach((value, m) => near(value, 2 * asKwh.monthlyKwh[m], 1e-6, `mês ${m + 1}`))
  })

  test('ir de kWh para Fator e voltar não apaga os kWh informados (digitados ou de projeto antigo)', () => {
    const inputs = makeInputs({ mode: 'load-only' })
    const bill = [3000, 2500, 4100, 3900, 3200, 3000, 2800, 2900, 3300, 3600, 3700, 3900]
    const typed: WeeklyConsumption = { ...inputs.consumption.weekly!, monthlyMode: 'kwh', monthlyKwh: bill, monthlyKwhInformed: true }
    const roundTrip = switchMonthlyMode(switchMonthlyMode(typed, 'factor', REFERENCE_YEAR), 'kwh', REFERENCE_YEAR)
    assert.deepEqual(roundTrip.monthlyKwh, bill)
    near(simulateYear({ ...inputs, consumption: { ...inputs.consumption, weekly: roundTrip } }, REFERENCE_YEAR, false).totalConsumed, 39900, 1e-6, 'ano')
    // Projeto salvo antes do item 6 (sem o campo): os kWh guardados também voltam.
    const { monthlyKwhInformed: _drop, ...legacy } = typed
    void _drop
    assert.deepEqual(switchMonthlyMode(switchMonthlyMode(legacy, 'factor', REFERENCE_YEAR), 'kwh', REFERENCE_YEAR).monthlyKwh, bill)
    // Meses medidos de projeto antigo sem perfis por dia contam como informados.
    const measured = defaultConsumption()
    measured.monthlyProfile = bill
    const opened = fallbackWeekly(measured)
    assert.equal(opened.monthlyKwhInformed, true)
    assert.deepEqual(switchMonthlyMode(switchMonthlyMode(opened, 'factor', REFERENCE_YEAR), 'kwh', REFERENCE_YEAR).monthlyKwh, bill)
  })

  test('caminho da tela: os totais da aba Consumo seguem o motor, e dobrar os kW dobra o total', () => {
    const start = defaultConsumption()
    // Primeira edição: a tela monta os perfis pelo fallbackWeekly e grava os totais (consumptionTotals).
    const first = consumptionTotals(fallbackWeekly(start), start, REFERENCE_YEAR)
    const screenOnce = first.consumption
    near(first.annual, annual(screenOnce), 1e-6, 'tela = motor')
    const doubled = consumptionTotals(scaleProfiles(screenOnce.weekly!, 2), screenOnce, REFERENCE_YEAR)
    near(doubled.annual, 2 * first.annual, 1e-6, 'dobro na tela')
    near(annual(doubled.consumption), 2 * annual(screenOnce), 1e-6, 'dobro no motor')
    const months = simulateYear(loadOnly(doubled.consumption), REFERENCE_YEAR, false).months
    months.forEach((m, k) => near(doubled.monthTotals[k], m.load, 1e-6, `mês ${k + 1}`))
    near(doubled.consumption.dailyConsumption, 200, 1e-9, 'média diária')
    // Modo kWh: a semana típica entra na mesma escala que o ano.
    const kwh = consumptionTotals({ ...screenOnce.weekly!, monthlyMode: 'kwh', monthlyKwh: DAYS_IN_MONTH.map((d) => 50 * d), monthlyKwhInformed: true }, screenOnce, REFERENCE_YEAR)
    near(kwh.annual, 50 * daysIn2026, 1e-6, 'ano em kWh')
    near(kwh.typicalWeek, 350, 1e-6, 'semana típica')
  })

  test('texto da escala no modo kWh', () => {
    const weekly: WeeklyConsumption = { ...fallbackWeekly(defaultConsumption()), monthlyMode: 'kwh', monthlyKwh: DAYS_IN_MONTH.map((d) => 100 * d), monthlyKwhInformed: true }
    assert.equal(impliedFactorText(weekly, REFERENCE_YEAR), '')
    assert.equal(impliedFactorText({ ...weekly, monthlyKwh: DAYS_IN_MONTH.map((d) => 50 * d) }, REFERENCE_YEAR), 'por 0,5')
    assert.equal(impliedFactorText({ ...weekly, monthlyKwh: DAYS_IN_MONTH.map((d, m) => (m < 6 ? 50 : 80) * d) }, REFERENCE_YEAR), 'por 0,5 a 0,8')
    assert.equal(impliedFactorText({ ...weekly, monthlyMode: 'factor' }, REFERENCE_YEAR), '')
  })

  test('kWh dos perfis por mês igual ao que o motor simula com fator 1 (domingo sem carga, sábado com outro perfil)', () => {
    const inputs = makeInputs({ mode: 'load-only' })
    const base = weeklyMonthBase(inputs.consumption.weekly!, REFERENCE_YEAR)
    const months = simulateYear(inputs, REFERENCE_YEAR, false).months
    months.forEach((m, k) => near(base[k], m.load, 1e-6, `mês ${k + 1}`))
    // Janeiro de 2026: 22 dias úteis (1 800 kWh), 5 sábados (1 020 kWh) e 4 domingos sem carga.
    near(base[0], 22 * 1800 + 5 * 1020, 1e-9, 'janeiro à mão')
    assert.deepEqual(impliedMonthlyFactors({ ...inputs.consumption.weekly!, monthlyKwh: base.map((v) => v * 2) }, REFERENCE_YEAR), Array(12).fill(2))
  })

  test('kWh informado num mês sem perfil de carga não entra na simulação, e o aviso diz quanto', () => {
    const consumption = defaultConsumption()
    const weekly: WeeklyConsumption = { ...fallbackWeekly(consumption), monthlyMode: 'kwh', monthlyKwh: DAYS_IN_MONTH.map((d) => 100 * d), monthlyKwhInformed: true, dayAssignment: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } }
    const result = simulateYear(loadOnly({ ...consumption, weekly }), REFERENCE_YEAR, false)
    assert.equal(result.totalConsumed, 0)
    const warning = result.warnings.find((w) => w.id === 'monthly-kwh-without-profile')
    assert.ok(warning)
    assert.match(warning.message, /36\.500 kWh/)
  })
})
