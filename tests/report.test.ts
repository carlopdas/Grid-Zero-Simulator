// Relatório (item 7 do plano, achado C6): nenhum campo zerado ou fixo, e totais anuais em kWh/ano.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { simulateYear } from '../lib/year-simulation'
import { batteryUsableKwh } from '../lib/finance'
import { buildReportJson, reportBattery, reportPeak } from '../lib/report'
import { buildInsights } from '../lib/insights'
import { makeInputs, REFERENCE_YEAR, scenario } from './helpers/fixtures'

const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} ≠ ${b}`)
const run = (id: string) => {
  const inputs = makeInputs(scenario(id).options)
  return { inputs, result: simulateYear(inputs, REFERENCE_YEAR, false) }
}
const reportOf = (id: string) => {
  const { inputs, result } = run(id)
  return { inputs, result, json: buildReportJson({ results: result, consumption: inputs.consumption, generation: inputs.generation, battery: inputs.battery, tariff: inputs.tariff, analysisMode: inputs.analysisMode, issuedAt: new Date(Date.UTC(2026, 11, 23, 12)) }) }
}

describe('relatório', () => {
  test('ponta: consumo e rede somam as horas de ponta do ano, e a cobertura é a da ponta', () => {
    for (const id of ['a', 'b', 'd', 'h3']) {
      const { inputs, result } = run(id)
      const peak = reportPeak(result, inputs.tariff)
      assert.ok(peak, `${id}: ponta`)
      const load = result.months.reduce((sum, m) => sum + m.loadPeak, 0)
      const grid = result.months.reduce((sum, m) => sum + m.importPeak, 0)
      near(peak.loadKwh, load, 1e-6, `${id} consumo na ponta`)
      near(peak.gridKwh, grid, 1e-6, `${id} rede na ponta`)
      near(peak.coveragePercent, (1 - grid / load) * 100, 1e-9, `${id} cobertura`)
      assert.ok(peak.loadKwh > 0 && peak.loadKwh < result.totalConsumed, `${id}: ponta é parte do ano`)
    }
    // A cobertura antiga (1 − importação do ano ÷ consumo do ano) não é a da ponta.
    const { result } = run('a')
    const yearShare = (1 - result.gridImport / result.totalConsumed) * 100
    assert.ok(Math.abs(reportPeak(result, makeInputs(scenario('a').options).tariff)!.coveragePercent - yearShare) > 1, 'diferente da conta do ano')
  })

  test('ponta: a bateria que descarrega na ponta e o gerador aumentam a cobertura; sem tarifa não há ponta', () => {
    const peakOf = (id: string) => reportPeak(run(id).result, makeInputs(scenario(id).options).tariff)!
    // c1 (arbitragem, descarrega na ponta) contra c3 (mesma bateria em autoconsumo, vazia antes da ponta).
    const c1 = peakOf('c1'), c3 = peakOf('c3')
    assert.ok(c1.coveragePercent > c3.coveragePercent + 50, 'bateria na ponta')
    // b (250 kWp + bateria em autoconsumo) dá a mesma cobertura que 250 kWp sem bateria: a bateria esvazia antes.
    const pv250 = makeInputs({ mode: 'pv-only', kwp: 250 })
    near(peakOf('b').coveragePercent, reportPeak(simulateYear(pv250, REFERENCE_YEAR, false), pv250.tariff)!.coveragePercent, 1e-9, 'b = só FV 250')
    assert.ok(peakOf('d').coveragePercent > c3.coveragePercent, 'gerador na ponta')
    const noTariff = makeInputs(scenario('b').options)
    noTariff.tariff = { ...noTariff.tariff, enabled: false }
    assert.equal(reportPeak(simulateYear(noTariff, REFERENCE_YEAR, false), noTariff.tariff), null)
  })

  test('bateria: valores do banco e ciclos pelo que a simulação descarregou', () => {
    const { inputs, result } = run('b')
    const bank = reportBattery(result, inputs.battery, inputs.analysisMode)
    assert.ok(bank)
    assert.equal(bank.nominalKwh, inputs.battery.capacity * inputs.battery.quantity)
    assert.equal(bank.usableKwh, batteryUsableKwh(inputs.battery))
    assert.equal(bank.dischargePowerKw, inputs.battery.dischargePower * inputs.battery.quantity)
    assert.equal(bank.dischargedKwh, result.dischargedEnergy)
    assert.ok(bank.equivalentCycles !== null && bank.equivalentCycles > 0)
    near(bank.equivalentCycles, result.cyclesPerDay * result.days.length, 1e-9, 'ciclos = motor')
    // Bateria fora da análise (desligada ou modo sem BESS): o relatório não mostra o banco.
    assert.equal(reportBattery(run('a').result, makeInputs(scenario('a').options).battery, 'pv-only'), null)
    assert.equal(reportBattery(result, inputs.battery, 'pv-only'), null)
    // Quantidade 0 vira 1 unidade, como no motor; sem capacidade útil não há ciclo.
    const zeroQty = reportBattery(result, { ...inputs.battery, quantity: 0 }, 'pv-bess')!
    assert.equal(zeroQty.units, 1)
    assert.equal(reportBattery(result, { ...inputs.battery, minSoc: inputs.battery.maxSoc }, 'pv-bess')!.equivalentCycles, null)
  })

  test('JSON: sem dimensionamento zerado, com unidades, e os números mudam com o cenário', () => {
    // b e d: bateria igual, d com gerador na ponta e 150 kWp (b tem 250 kWp).
    const b = reportOf('b').json, e = reportOf('d').json
    assert.ok(!('dimensionamento' in b), 'sem dimensionamento')
    assert.match(b.unidades.resultados, /kWh\/ano/)
    assert.ok(b.ponta && e.ponta && b.bateria && e.bateria)
    assert.notEqual(b.ponta.cobertura, e.ponta.cobertura)
    assert.notEqual(b.resultados.energiaGerada, e.resultados.energiaGerada)
    assert.ok('ciclosEquivalentesAno' in b.bateria && 'ciclosEquivalentesAno' in e.bateria)
    assert.notEqual(b.bateria.ciclosEquivalentesAno, e.bateria.ciclosEquivalentesAno)
    const { result } = reportOf('b')
    assert.equal(b.resultados.energiaGerada, result.totalGenerated)
    assert.equal(b.ponta.daRede, result.economic.peakDeficitKwh)
    // Geração média por dia: a do ano simulado, não a soma do perfil horário (que só dá a forma da curva).
    near(b.geracao.geracaoMediaDiaria * result.days.length, result.totalGenerated, 1e-6, 'geração diária')
    assert.ok(!('geracaoDiaria' in b.geracao))
    // Nenhum número do JSON da cena b sai como NaN ou infinito.
    const numbers: number[] = []
    const walk = (value: unknown) => { if (typeof value === 'number') numbers.push(value); else if (value && typeof value === 'object') Object.values(value).forEach(walk) }
    walk(b)
    assert.ok(numbers.length > 20 && numbers.every(Number.isFinite))
  })

  test('tela do relatório: totais anuais em kWh/ano e nenhum veredito ou dimensionamento fixo', () => {
    const source = readFileSync(join(process.cwd(), 'components/grid-zero/report-generator.tsx'), 'utf8')
    assert.ok(!/kWh\/dia/.test(source), 'sem kWh/dia')
    assert.match(source, /totalGenerated\)\} kWh\/ano/)
    assert.match(source, /totalConsumed\)\} kWh\/ano/)
    assert.match(source, /results\.gridImport\)\.toLocaleString\([^)]*\)\} kWh\/ano`/, 'energia evitada do ano')
    assert.ok(!/\.toFixed\(/.test(source), 'números no formato brasileiro')
    // Sem tarifa, nada de "R$ 0/mês": a redução da fatura só aparece com a tarifa ligada.
    assert.match(source, /\{tariff\.enabled \? <p>Redução estimada da fatura/)
    for (const old of ['sizing', 'isOptimallySized', 'marginalSavingsPerBattery', 'Otimizado', 'BESS Sizing Platform', 'Curtailed']) assert.ok(!source.includes(old), old)
  })

  test('observações listadas no relatório: totais do ano em kWh/ano e sem termos em inglês', () => {
    for (const id of ['a', 'd2']) {
      const { inputs, result } = run(id)
      const lines = buildInsights(result, inputs.tariff, inputs.battery, inputs.battery.enabled && inputs.analysisMode === 'pv-bess').map((i) => `${i.title}: ${i.value}`)
      assert.ok(lines.length > 0, id)
      for (const line of lines) {
        assert.ok(!/curtail/i.test(line), `${id}: ${line}`)
        // Toda energia em kWh nas observações do ano vem com /ano.
        if (/\d kWh(?!\/)/.test(line)) assert.match(line, / em \d+ dia/, `${id}: ${line}`)
      }
    }
    const lines = buildInsights(run('a').result, makeInputs(scenario('a').options).tariff, makeInputs(scenario('a').options).battery, false).map((i) => i.value)
    assert.ok(lines.some((line) => /kWh\/ano cortados/.test(line)), 'potencial para baterias')
  })

  test('avisos listados no relatório: totais do ano com a unidade do ano e números no formato brasileiro', () => {
    // Mesma lista que o relatório mostra: todos os avisos da simulação.
    const cases = [makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only', chargePower: 5 }), makeInputs({ ...scenario('h2').options }), makeInputs({ ...scenario('d2').options, dieselPrice: 20 })]
    let checked = 0
    for (const inputs of cases) {
      const warnings = simulateYear(inputs, REFERENCE_YEAR, false).warnings
      for (const { id, message } of warnings) {
        checked++
        assert.ok(!/\d\.\d/.test(message.replace(/\d{1,3}(\.\d{3})+(,\d+)?/g, 'N').replace(/\d+,\d+/g, 'N').replace(/14\.300/g, 'N')), `${id}: ponto decimal em "${message}"`)
        for (const match of message.matchAll(/\d kWh(\S*)( no ano| em \d+ dia)?/g)) assert.ok(match[1].startsWith('/') || match[2], `${id}: "${message}"`)
      }
    }
    assert.ok(checked >= 3, 'casos com avisos')
    const shortfall = simulateYear(cases[0], REFERENCE_YEAR, false).warnings.find((w) => w.id === 'grid-charge-shortfall')
    assert.ok(shortfall)
    assert.match(shortfall.message, /kWh no ano/)
  })

  test('a fatura que diverge da informada continua no relatório, com vírgula decimal', () => {
    const inputs = makeInputs({ ...scenario('b').options })
    inputs.tariff.currentMonthlyBill = 90000
    const warning = simulateYear(inputs, REFERENCE_YEAR, false).warnings.find((w) => w.id === 'bill-divergence')
    assert.ok(warning)
    assert.match(warning.message, /diverge \d+,\d%/)
    const source = readFileSync(join(process.cwd(), 'components/grid-zero/report-generator.tsx'), 'utf8')
    assert.match(source, /const optimizationWarnings = results\.warnings \?\? \[\]/, 'o relatório lista todos os avisos')
  })
})
