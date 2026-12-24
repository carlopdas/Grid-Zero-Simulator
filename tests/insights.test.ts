// Observações automáticas e notas técnicas do painel (item 10).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS, makeInputs, REFERENCE_YEAR } from './helpers/fixtures'
import { runScenario } from './helpers/checks'
import { simulateYear } from '../lib/year-simulation'
import { buildConcepts, buildInsights, buildTechnicalNotes } from '../lib/insights'
import type { SimulationInputs } from '../lib/grid-zero-types'

const insightsOf = (inputs: SimulationInputs, result = simulateYear(inputs, REFERENCE_YEAR, true)) =>
  buildInsights(result, inputs.tariff, inputs.battery, inputs.battery.enabled && inputs.analysisMode === 'pv-bess')

describe('observações automáticas', () => {
  test('não repetem os avisos da simulação', () => {
    for (const s of SCENARIOS) {
      const { inputs, result } = runScenario(s.id)
      const ids = insightsOf(inputs, result).map((i) => i.id)
      for (const id of ['bill-divergence', 'grid-charge-shortfall', 'unstable-initial-soc', 'battery-potential']) assert.ok(!ids.includes(id), `${s.id}: ${id}`)
    }
  })

  test('sobra cortada aparece uma vez, com ou sem bateria, e nunca com injeção', () => {
    const a = runScenario('a')
    const lines = insightsOf(a.inputs, a.result).filter((i) => /cortad/.test(`${i.title} ${i.value}`))
    assert.equal(lines.length, 1)
    assert.match(lines[0].value, /kWh\/ano cortados/)
    assert.match(lines[0].suggestion, /Uma bateria que guarde a sobra solar/)
    for (const id of ['h', 'h2', 'h3']) {
      const { inputs, result } = runScenario(id)
      assert.ok(!insightsOf(inputs, result).some((i) => i.id === 'high-curtailment'), id)
    }
  })

  test('a sugestão do corte diz se a bateria já estava cheia ou se a estratégia não guarda sol', () => {
    const tip = (inputs: SimulationInputs, result?: ReturnType<typeof simulateYear>) => insightsOf(inputs, result).find((i) => i.id === 'high-curtailment')!
    const b = runScenario('b')
    const full = tip(b.inputs, b.result)
    assert.match(full.suggestion, /bateria já está cheia/)
    assert.ok(!/capacidade/.test(full.suggestion), 'não pede bateria maior quando ela já está cheia')
    assert.match(full.value, /em fins de semana e feriados/)
    assert.match(tip(makeInputs({ mode: 'pv-bess', kwp: 250, bess: true, chargePower: 10 })).suggestion, /bateria ainda não está cheia/)
    const c1 = runScenario('c1')
    assert.match(tip(c1.inputs, c1.result).suggestion, /só arbitragem a bateria não guarda sol/)
  })

  test('nenhuma sugestão manda mexer no que não muda a simulação', () => {
    for (const s of SCENARIOS) {
      const { inputs, result } = runScenario(s.id)
      for (const i of insightsOf(inputs, result)) {
        assert.ok(!/janela de descarga/i.test(i.suggestion), `${s.id}: ${i.suggestion}`)
        assert.ok(!/window clipping/i.test(i.suggestion), `${s.id}: ${i.suggestion}`)
      }
    }
  })

  test('bateria que chega ao SOC alvo da ponta todo dia não é marcada como pouco usada', () => {
    // Arbitragem com folga de potência: a bateria vai ao alvo de 95% e descarrega na ponta todo dia útil.
    const inputs = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' })
    const result = simulateYear(inputs, REFERENCE_YEAR, true)
    const business = result.days.filter((d) => d.day.isBusinessDay)
    const reached = business.filter((d) => Math.max(...d.hourlyData.map((h) => h.soc)) >= inputs.battery.targetSocAtPeakStart - 2).length
    assert.ok(reached / business.length > 0.9, `dias no alvo: ${reached}/${business.length}`)
    assert.ok(!insightsOf(inputs, result).some((i) => i.id === 'battery-underused'))
  })

  test('bateria pouco usada: só fatos medidos; o efeito de uma mudança é proposto como teste, não afirmado', () => {
    const run = (inputs: SimulationInputs) => {
      const r = simulateYear(inputs, REFERENCE_YEAR, true)
      const rows = r.days.flatMap((d) => d.hourlyData)
      return { savings: r.economic.annualSavings, grid: rows.reduce((a, x) => a + x.batteryChargeGrid, 0), out: rows.reduce((a, x) => a + x.batteryDischarge, 0), insight: buildInsights(r, inputs.tariff, inputs.battery, true).find((i) => i.id === 'battery-underused') }
    }
    const withBattery = (inputs: SimulationInputs, battery: Partial<SimulationInputs['battery']>) => ({ ...inputs, battery: { ...inputs.battery, ...battery } })
    // Autoconsumo (b e e): nenhuma causa adivinhada; mais potência de carga não muda nada e não é sugerida.
    for (const id of ['b', 'e']) {
      const { inputs } = runScenario(id)
      const base = run(inputs)
      assert.ok(base.insight, id)
      assert.match(base.insight!.value, /ciclos\/dia útil · cheia em \d+% dos dias úteis/)
      assert.match(base.insight!.suggestion, /ajuste também o investimento total na aba Econômico/)
      assert.ok(!/reduz o investimento/.test(base.insight!.suggestion), 'o investimento total é digitado e não muda com a capacidade')
      assert.ok(!/potência de carga|mais FV/.test(base.insight!.suggestion), `${id}: ${base.insight!.suggestion}`)
      assert.equal(run(withBattery(inputs, { chargePower: inputs.battery.chargePower * 2 })).savings, base.savings, `${id}: potência de carga sem efeito`)
    }
    // Autoconsumo com banco grande que enche todo dia útil: não diz que a sobra não enche. (Item 11c: com a curva do
    // dia pelo sol, 1.000 kWh já passam de meio ciclo por dia útil; 1.500 kWh ficam em 0,40.)
    const full = makeInputs({ mode: 'pv-bess', kwp: 600, bess: true, pcs: 600 })
    full.battery.capacity = 1500
    const fullTip = run(full).insight
    assert.ok(fullTip, 'banco grande, menos de meio ciclo por dia útil')
    assert.match(fullTip!.value, /cheia em 100% dos dias úteis/)
    assert.ok(!/não enche|menor que a capacidade|mais FV/.test(`${fullTip!.value} ${fullTip!.suggestion}`), fullTip!.suggestion)
    // Otimização automática com banco grande: a bateria chega ao alvo e a ponta usa só parte dela;
    // um SOC alvo menor compra menos da rede com a mesma descarga.
    const big = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true })
    big.battery.capacity = 600
    const bigRun = run(big)
    assert.match(bigRun.insight!.value, /SOC médio de \d+% no fim da ponta/)
    assert.match(bigRun.insight!.suggestion, /Simule com um SOC alvo menor/)
    assert.ok(!/compra menos/.test(bigRun.insight!.suggestion), 'não afirma o efeito')
    const lower = run(withBattery(big, { targetSocAtPeakStart: 70 }))
    assert.ok(lower.grid < bigRun.grid - 1000, `rede ${lower.grid} vs ${bigRun.grid}`)
    assert.ok(Math.abs(lower.out - bigRun.out) < 0.01 * bigRun.out, `descarga ${lower.out} vs ${bigRun.out}`)
    // Só arbitragem com banco grande: o SOC alvo não muda a compra, então não é sugerido.
    const onlyBig = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' })
    onlyBig.battery.capacity = 600
    const onlyRun = run(onlyBig)
    assert.ok(onlyRun.insight, 'só arbitragem com banco grande')
    assert.ok(!/SOC alvo/.test(onlyRun.insight!.suggestion), onlyRun.insight!.suggestion)
    assert.ok(Math.abs(run(withBattery(onlyBig, { targetSocAtPeakStart: 70 })).grid - onlyRun.grid) < 1, 'SOC alvo sem efeito na compra')
    // Potência de descarga baixa na ponta, com e sem gerador: mais potência de descarga (só ela) aumenta a economia.
    for (const genset of [false, true]) {
      const weak = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only', pcs: 20, genset })
      weak.battery.capacity = 600
      const weakRun = run(weak)
      assert.ok(weakRun.insight, `potência de descarga baixa, gerador ${genset}`)
      assert.match(weakRun.insight!.suggestion, /potência de descarga pode estar limitando: simule/)
      assert.match(weakRun.insight!.value, /vieram da rede ou do gerador/)
      assert.ok(run(withBattery(weak, { dischargePower: 60 })).savings > weakRun.savings + 1, `gerador ${genset}`)
    }
  })

  test('sobra cortada: nenhuma sugestão de potência de carga, que nem sempre muda a simulação', () => {
    for (const s of SCENARIOS) {
      const { inputs, result } = runScenario(s.id)
      for (const i of insightsOf(inputs, result)) assert.ok(!/potência de carga/.test(i.suggestion), `${s.id}: ${i.suggestion}`)
    }
    const slow = makeInputs({ mode: 'pv-bess', kwp: 250, bess: true, pcs: 30 })
    const tip = insightsOf(slow).find((i) => i.id === 'high-curtailment')!
    assert.ok(!/potência de carga/.test(tip.suggestion), tip.suggestion)
  })

  test('gerador: só diz que o diesel sai da economia quando sai mesmo', () => {
    const tip = (dieselPrice: number, tariffOn = true) => {
      const inputs = makeInputs({ mode: 'pv-bess', bess: true, genset: true, genMode: 'any_deficit', dieselPrice })
      inputs.tariff.enabled = tariffOn
      const result = simulateYear(inputs, REFERENCE_YEAR, true)
      return { insight: insightsOf(inputs, result).find((i) => i.id === 'generator-share'), warnings: result.warnings.map((w) => w.id) }
    }
    const paid = tip(6)
    assert.match(paid.insight!.suggestion, /já está descontado da economia/)
    const free = tip(0)
    assert.ok(free.warnings.includes('generator-no-fuel-price'))
    assert.equal(free.insight!.suggestion, '', 'o aviso de diesel sem preço já explica')
    assert.equal(tip(6, false).insight!.suggestion, '', 'sem tarifa, o aviso generator-uneconomic mostra o diesel')
  })

  test('carga pela rede: a sugestão segue a estratégia', () => {
    const only = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' })
    const tip = insightsOf(only).find((i) => i.id === 'battery-grid-charge')
    assert.ok(tip, 'só arbitragem carrega 100% pela rede')
    assert.match(tip!.suggestion, /esperado na estratégia só arbitragem/)
  })
})

describe('conceitos e notas técnicas', () => {
  test('mudam com o modo de ligação à rede', () => {
    const zero = runScenario('a').inputs
    const inj = runScenario('h').inputs
    assert.equal(buildConcepts(zero)[0].title, 'Grid Zero')
    assert.equal(buildConcepts(inj)[0].title, 'Injeção na rede')
    assert.equal(buildConcepts(zero)[1].title, 'Sobra cortada')
    assert.equal(buildConcepts(inj)[1].title, 'Créditos de energia')
    assert.match(buildTechnicalNotes(zero).find((n) => n.id === 'grid')!.text, /cortada/)
    assert.match(buildTechnicalNotes(inj).find((n) => n.id === 'grid')!.text, /sem corte/)
  })

  test('a nota da bateria descreve a estratégia que o motor usa', () => {
    const note = (inputs: SimulationInputs) => buildTechnicalNotes(inputs).find((n) => n.id === 'battery')?.text ?? ''
    assert.match(note(runScenario('b').inputs), /só com a sobra solar/)
    assert.match(note(runScenario('c3').inputs), /só com a sobra solar/)
    assert.match(note(runScenario('c1').inputs), /só pela rede/)
    assert.match(note(runScenario('c2').inputs), /sobra solar até o SOC máximo e pela rede/)
    const noTariff = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' })
    noTariff.tariff.enabled = false
    assert.match(note(noTariff), /só com a sobra solar/)
    assert.ok(!/sem efeito/.test(note(noTariff)), 'o aviso arbitrage-without-tariff já diz isso')
    assert.equal(note(runScenario('a').inputs), '', 'sem bateria, sem nota')
  })

  test('gerador e limite do inversor com os valores da configuração', () => {
    const genNote = (id: string) => buildTechnicalNotes(runScenario(id).inputs).find((n) => n.id === 'generator')?.text ?? ''
    assert.match(genNote('d'), /só no horário de ponta/)
    assert.match(genNote('d2'), /a qualquer hora/)
    assert.match(genNote('d'), /30% da nominal/)
    assert.equal(genNote('a'), '')
    assert.match(buildTechnicalNotes(runScenario('e').inputs).find((n) => n.id === 'inverter')!.text, /120 kW CA/)
    assert.match(buildTechnicalNotes(runScenario('a').inputs).find((n) => n.id === 'inverter')!.text, /100% da potência instalada/)
  })
})
