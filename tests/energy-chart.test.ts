// Item 12: séries do Perfil energético diário. Os totais dos botões são os da tabela da Simulação, as áreas
// empilhadas fecham com a carga, nenhum botão escondido tem energia, e as preferências salvas não quebram a tela.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS, makeInputs } from './helpers/fixtures'
import { KWH_TOL, runScenario, rows as allRows } from './helpers/checks'
import {
  availabilityFromInputs,
  availabilityFromRows,
  availableSeries,
  chartRows,
  chooseView,
  dayTotals,
  daySummary,
  DEFAULT_ENERGY_CHART_PREFS,
  effectivePrefs,
  ENERGY_CHART_SERIES,
  type EnergySeriesKey,
  isolateSeries,
  keysForView,
  LOAD_SOURCES,
  parseEnergyChartPrefs,
  projectSeries,
  serializeEnergyChartPrefs,
  socRange,
  stackLayers,
  toggleSeries,
  visibleSeries,
} from '../lib/energy-chart-series'
import { ENERGY_SERIES } from '../lib/chart-colors'
import { simulateYear } from '../lib/year-simulation'
import type { HourlySimulationResult, SimulationInputs, YearResult } from '../lib/grid-zero-types'

const hour = (h: number, values: Partial<HourlySimulationResult>): HourlySimulationResult => ({
  hour: h, originalGeneration: 0, clippedGeneration: 0, usefulGeneration: 0, load: 0, curtailed: 0, soc: 0, socSolar: 0, socGrid: 0,
  batteryCharge: 0, batteryChargeSolar: 0, batteryChargeGrid: 0, batteryDischarge: 0, batteryDischargeSolar: 0, batteryDischargeGrid: 0,
  generatorOutput: 0, deficit: 0, gridExport: 0, gridImport: 0, isPeakHour: false, ...values,
})

// Os cenários do motor e mais um só de carga (bateria e gerador ligados nas entradas, que esse modo ignora).
const LOAD_ONLY_INPUTS = makeInputs({ mode: 'load-only', bess: true, genset: true })
const CASES: { id: string; description: string; run: () => { inputs: SimulationInputs; result: YearResult } }[] = [
  ...SCENARIOS.map((s) => ({ id: s.id, description: s.description, run: () => runScenario(s.id) })),
  { id: 'só carga', description: 'modo só carga com bateria e gerador ligados nas entradas', run: () => ({ inputs: LOAD_ONLY_INPUTS, result: simulateYear(LOAD_ONLY_INPUTS, 2026, true) }) },
]

describe('séries do gráfico, nos cenários do motor', () => {
  for (const s of CASES) {
    describe(`cenário ${s.id}: ${s.description}`, () => {
      const { inputs, result } = s.run()
      const available = new Set(availableSeries(availabilityFromInputs(inputs)))

      test('total de cada botão = soma das horas do dia, a mesma conta da linha TOTAL da tabela da Simulação, em todos os dias', () => {
        for (const day of result.days) {
          const totals = dayTotals(day.hourlyData)
          const column = (pick: (row: HourlySimulationResult) => number) => day.hourlyData.reduce((sum, row) => sum + pick(row), 0)
          assert.equal(totals.load, column((row) => row.load))
          assert.equal(totals.solarOriginal, column((row) => row.originalGeneration))
          assert.equal(totals.solarUseful, column((row) => row.usefulGeneration))
          assert.equal(totals.curtailed, column((row) => row.curtailed))
          assert.equal(totals.chargeSolar, column((row) => row.batteryChargeSolar))
          assert.equal(totals.chargeGrid, column((row) => row.batteryChargeGrid))
          assert.equal(totals.discharge, column((row) => row.batteryDischarge))
          assert.equal(totals.generator, column((row) => row.generatorOutput))
          assert.equal(totals.gridImport, column((row) => row.gridImport))
          assert.equal(totals.gridExport, column((row) => row.gridExport))
        }
      })

      test('a Visão do cliente tem todas as fontes da carga que o projeto tem', () => {
        const client = new Set(keysForView('client', [...available]))
        for (const key of LOAD_SOURCES) if (available.has(key)) assert.ok(client.has(key), key)
      })

      test('áreas empilhadas, nas visões Cliente e Tudo: topo da pilha = carga + carga da bateria pela rede; sem a parte da bateria, = carga', () => {
        const year = chartRows(allRows(result))
        for (const view of ['client', 'all'] as const) {
          const layers = stackLayers(keysForView(view, [...available]))
          let worstTop = 0, worstLoad = 0
          for (const row of year) {
            const top = layers.reduce((sum, layer) => sum + (row[layer.dataKey] as number), 0)
            // Parte que atende a carga: as camadas sem a compra para a bateria (a rede inteira conta só o que vai para a carga).
            const toLoad = layers.reduce((sum, layer) => sum + (layer.dataKey === 'chargeGrid' ? 0 : layer.dataKey === 'gridImport' ? row.gridToLoad : row[layer.dataKey] as number), 0)
            worstTop = Math.max(worstTop, Math.abs(top - (row.load + row.chargeGrid)))
            worstLoad = Math.max(worstLoad, Math.abs(toLoad - row.load))
          }
          assert.ok(worstTop < KWH_TOL, `visão ${view}: erro máx do topo da pilha ${worstTop} kWh`)
          assert.ok(worstLoad < KWH_TOL, `visão ${view}: erro máx da parte que atende a carga ${worstLoad} kWh`)
        }
      })

      test('série sem botão no projeto é zero o ano inteiro (esconder o botão não esconde energia)', () => {
        const year = allRows(result)
        for (const series of ENERGY_CHART_SERIES) {
          if (available.has(series.key)) continue
          const total = year.reduce((sum, row) => sum + Math.abs(series.value(row)), 0)
          assert.equal(total, 0, `${series.label} tem ${total} sem botão`)
        }
      })

      test('com a simulação em dia, os botões de cada dia são os do projeto, nem mais nem menos', () => {
        const expected = availableSeries(availabilityFromInputs(inputs))
        for (const day of result.days) assert.deepEqual(projectSeries(inputs, day.hourlyData), expected, `dia ${day.day.date}`)
      })

      test('sem as entradas do projeto, o gráfico decide pelo dia e não esconde série com energia', () => {
        for (const day of result.days) {
          const fromRows = new Set(availableSeries(availabilityFromRows(day.hourlyData)))
          for (const series of ENERGY_CHART_SERIES) {
            const total = day.hourlyData.reduce((sum, row) => sum + Math.abs(series.value(row)), 0)
            if (total > 0) assert.ok(fromRows.has(series.key), `dia ${day.day.date}: ${series.label} tem ${total} e ficou sem botão`)
          }
        }
      })
    })
  }
})

describe('quais botões aparecem', () => {
  const keys = (options: Parameters<typeof makeInputs>[0]) => availableSeries(availabilityFromInputs(makeInputs(options)))

  test('só FV em Grid Zero: carga, sol, corte e rede; sem bateria, gerador e injeção', () => {
    assert.deepEqual(keys({ mode: 'pv-only' }), ['load', 'solarUseful', 'solarOriginal', 'curtailed', 'gridImport'])
  })
  test('com injeção: aparece a injeção e some o corte', () => {
    const list = keys({ mode: 'pv-only', gridMode: 'net-metering' })
    assert.ok(list.includes('gridExport'))
    assert.ok(!list.includes('curtailed'))
  })
  test('bateria só com sol: sem carga pela rede', () => {
    const list = keys({ mode: 'pv-bess', bess: true })
    assert.ok(list.includes('chargeSolar') && list.includes('discharge') && list.includes('soc'))
    assert.ok(!list.includes('chargeGrid'))
  })
  test('arbitragem só de rede: sem carga solar da bateria', () => {
    const list = keys({ mode: 'pv-bess', bess: true, arbitrage: true, strategy: 'arbitrage_only' })
    assert.ok(list.includes('chargeGrid'))
    assert.ok(!list.includes('chargeSolar'))
  })
  test('arbitragem ligada sem tarifa: a bateria não compra da rede', () => {
    const inputs = makeInputs({ mode: 'pv-bess', bess: true, arbitrage: true })
    inputs.tariff.enabled = false
    assert.ok(!availableSeries(availabilityFromInputs(inputs)).includes('chargeGrid'))
  })
  test('gerador ligado: aparece o botão do gerador, com a cor própria', () => {
    assert.ok(keys({ mode: 'pv-bess', bess: true, genset: true }).includes('generator'))
    assert.equal(ENERGY_SERIES.generator.color, 'var(--chart-generator)')
  })
  test('modo só carga: sem sol, bateria e gerador', () => {
    assert.deepEqual(keys({ mode: 'load-only', bess: true, genset: true }), ['load', 'gridImport'])
  })
})

describe('visões prontas e preferências', () => {
  const all = ENERGY_CHART_SERIES.map((series) => series.key)
  const pvOnly: EnergySeriesKey[] = ['load', 'solarUseful', 'solarOriginal', 'curtailed', 'gridImport']

  test('cada visão mostra só as séries que existem, na ordem dos botões', () => {
    assert.deepEqual(keysForView('client', all), ['load', 'solarUseful', 'discharge', 'gridImport', 'generator'])
    assert.deepEqual(keysForView('battery', all), ['chargeGrid', 'chargeSolar', 'discharge', 'soc'])
    assert.deepEqual(keysForView('solar', pvOnly), ['solarUseful', 'solarOriginal', 'curtailed'])
    assert.deepEqual(keysForView('grid', pvOnly), ['gridImport'])
    assert.deepEqual(keysForView('battery', pvOnly), [])
    assert.deepEqual(keysForView('all', pvOnly), pvOnly)
  })

  test('padrão: visão do cliente, em linhas', () => {
    assert.deepEqual(parseEnergyChartPrefs(null), DEFAULT_ENERGY_CHART_PREFS)
    assert.deepEqual(visibleSeries(DEFAULT_ENERGY_CHART_PREFS, pvOnly), ['load', 'solarUseful', 'gridImport'])
  })

  test('preferência salva estragada volta ao padrão, campo por campo', () => {
    for (const raw of ['', '{', 'null', '[]', '"texto"', '42']) assert.deepEqual(parseEnergyChartPrefs(raw), DEFAULT_ENERGY_CHART_PREFS, raw)
    assert.deepEqual(parseEnergyChartPrefs('{"view":"xyz","visible":["soc","nada",3,"load","soc"],"mode":"pizza"}'), { view: 'client', visible: ['load', 'soc'], mode: 'lines' })
    assert.deepEqual(parseEnergyChartPrefs('{"view":"custom","visible":"load","mode":"areas"}'), { view: 'custom', visible: [], mode: 'areas' })
  })

  test('salvar e ler devolve a mesma escolha', () => {
    const prefs = { view: 'custom' as const, visible: ['soc', 'load'] as EnergySeriesKey[], mode: 'areas' as const }
    assert.deepEqual(parseEnergyChartPrefs(serializeEnergyChartPrefs(prefs)), { ...prefs, visible: ['load', 'soc'] })
  })

  test('mexer num botão vira "Personalizada"; clique duplo deixa só a série; visão pronta preenche os botões', () => {
    const toggled = toggleSeries(DEFAULT_ENERGY_CHART_PREFS, pvOnly, 'curtailed')
    assert.equal(toggled.view, 'custom')
    assert.deepEqual(visibleSeries(toggled, pvOnly), ['load', 'solarUseful', 'curtailed', 'gridImport'])
    assert.deepEqual(visibleSeries(toggleSeries(toggled, pvOnly, 'load'), pvOnly), ['solarUseful', 'curtailed', 'gridImport'])
    assert.deepEqual(visibleSeries(isolateSeries(toggled, 'solarOriginal'), pvOnly), ['solarOriginal'])
    const solar = chooseView(toggled, pvOnly, 'solar')
    assert.equal(solar.view, 'solar')
    assert.deepEqual(visibleSeries(solar, pvOnly), ['solarUseful', 'solarOriginal', 'curtailed'])
  })

  test('escolha à mão de série que o projeto não tem mais fica de fora', () => {
    const prefs = { view: 'custom' as const, visible: ['soc', 'load', 'generator'] as EnergySeriesKey[], mode: 'lines' as const }
    assert.deepEqual(visibleSeries(prefs, pvOnly), ['load'])
  })

  test('preferência salva que não serve a este projeto volta para a Visão do cliente; tudo desligado de propósito continua vazio', () => {
    const battery = { view: 'battery' as const, visible: [] as EnergySeriesKey[], mode: 'areas' as const }
    assert.equal(effectivePrefs(battery, pvOnly).view, 'client')
    assert.deepEqual(visibleSeries(battery, pvOnly), ['load', 'solarUseful', 'gridImport'])
    const onlyBattery = { view: 'custom' as const, visible: ['soc', 'discharge'] as EnergySeriesKey[], mode: 'lines' as const }
    assert.equal(effectivePrefs(onlyBattery, pvOnly).view, 'client')
    const nothing = { view: 'custom' as const, visible: [] as EnergySeriesKey[], mode: 'lines' as const }
    assert.deepEqual(visibleSeries(nothing, pvOnly), [])
  })

  test('nas áreas, a rede é uma camada só sem o botão da carga pela rede, e se divide com ele', () => {
    assert.deepEqual(stackLayers(['load', 'solarUseful', 'discharge', 'gridImport']).map((layer) => layer.dataKey), ['solarUseful', 'discharge', 'gridImport'])
    assert.deepEqual(stackLayers(['load', 'gridImport', 'chargeGrid']).map((layer) => layer.dataKey), ['gridToLoad', 'chargeGrid'])
    assert.deepEqual(stackLayers(['load', 'soc', 'curtailed']), [])
  })

  test('projeto com injeção, dia sem injeção: não aparece o botão do corte', () => {
    const inputs = makeInputs({ mode: 'pv-bess', kwp: 250, bess: true, gridMode: 'net-metering' })
    const day = simulateYear(inputs, 2026, true).days.find((d) => d.hourlyData.every((row) => row.gridExport === 0))
    assert.ok(day, 'o caso precisa de um dia sem injeção')
    const keys = projectSeries(inputs, day.hourlyData)
    assert.ok(!keys.includes('curtailed'))
    assert.ok(keys.includes('gridExport'))
  })

  test('dia de uma simulação anterior com energia que as entradas atuais não têm: o botão aparece', () => {
    const inputs = makeInputs({ mode: 'pv-only' })
    const stale = [hour(18, { load: 50, generatorOutput: 30, gridImport: 20 })]
    assert.ok(projectSeries(inputs, stale).includes('generator'))
    assert.ok(!projectSeries(inputs, [hour(18, { load: 50, gridImport: 50 })]).includes('generator'))
  })
})

describe('resumo do dia', () => {
  const day = [
    hour(10, { originalGeneration: 100, usefulGeneration: 60, batteryChargeSolar: 20, curtailed: 20, load: 80, gridImport: 20 }),
    hour(18, { load: 50, batteryDischarge: 30, gridImport: 20, isPeakHour: true }),
    hour(22, { load: 20, batteryDischarge: 10, gridImport: 10 }),
  ]
  const withBattery = { solar: true, battery: true, gridCharging: false, solarCharging: true, generator: false, injection: false }

  test('autoconsumo, coberturas, ponta e corte', () => {
    const summary = daySummary(day, withBattery)
    assert.equal(summary.selfConsumptionPct, 80) // (60 + 20) / 100
    assert.equal(summary.loadFromSolarPct, 40) // 60 / 150
    assert.ok(Math.abs((summary.loadFromBatteryPct ?? 0) - 40 / 150 * 100) < 1e-9)
    assert.equal(summary.peakDischargeKwh, 30)
    assert.equal(summary.surplusPct, 20)
    assert.equal(summary.surplusLabel, 'Sobra cortada')
  })

  test('com injeção, o último número é a parte injetada', () => {
    const injected = day.map((row) => ({ ...row, gridExport: row.curtailed, curtailed: 0 }))
    const summary = daySummary(injected, { ...withBattery, injection: true })
    assert.equal(summary.surplusLabel, 'Injeção na rede')
    assert.equal(summary.surplusPct, 20)
  })

  test('sem bateria ou sem sol, o número fica em branco em vez de zero', () => {
    const summary = daySummary(day, { ...withBattery, battery: false, solar: false })
    assert.equal(summary.loadFromBatteryPct, null)
    assert.equal(summary.peakDischargeKwh, null)
    assert.equal(summary.selfConsumptionPct, null)
    assert.equal(summary.surplusPct, null)
  })

  test('SOC mínimo e máximo do dia', () => {
    assert.deepEqual(socRange([hour(0, { soc: 40 }), hour(1, { soc: 15 }), hour(2, { soc: 90 })]), { min: 15, max: 90 })
    assert.equal(socRange([]), null)
  })
})
