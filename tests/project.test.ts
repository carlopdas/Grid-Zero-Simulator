// Projetos (item 8 do plano, achados C7 e M7): salvar e abrir devolve tudo igual, projeto antigo não apaga
// baterias e arquivo ruim mostra erro sem trocar a tela.
import { describe, test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createNewProject, DEFAULT_INVESTMENT, getAllProjects, saveProject, withDefaults, type Project } from '../lib/project-storage'
import { buildProjectFile, parseProjectFile, PROJECT_FILE_VERSION } from '../lib/project-file'
import { CUSTOM_BATTERIES_STORAGE_KEY, mergeCustomBatteries, mergeCustomBatteryLists, readCustomBatteries } from '../lib/battery-catalog'
import { simulateYear } from '../lib/year-simulation'
import { resolveInvestment } from '../lib/finance'
import { defaultTariff } from '../lib/defaults'
import type { BatteryCatalogEntry, InvestmentConfig, SimulationInputs } from '../lib/grid-zero-types'
import { makeInputs, REFERENCE_YEAR, scenario } from './helpers/fixtures'

const investment: InvestmentConfig = { totalInvestment: 1_250_000, annualMaintenanceCost: 9_500, annualInterestRate: 11.5, systemLifespan: 20, tariffInflation: 6, generalInflation: 4.5, batteryReplacementInterval: 9, inverterReplacementYear: 11, inverterReplacementCost: 80_000 }
const entry = (id: string, model = `Modelo ${id}`): BatteryCatalogEntry => ({
  id, manufacturer: 'Fabricante genérico', model, chemistry: 'LFP', nominalEnergy: 100, usableEnergy: 95, nominalVoltage: 768, chargePower: 50, dischargePower: 50,
  cRate: 0.5, efficiency: 95, dod: 95, cycles: 6000, warrantyCycles: 6000, warrantyYears: 10, suggestedSoc: null, sourceName: null, sourceUrl: null, unverified: [],
})
const project = (inputs: SimulationInputs, withInvestment = true) =>
  createNewProject('Teste', inputs.consumption, inputs.generation, inputs.battery, inputs.generator, inputs.tariff, inputs.analysisMode, inputs.windowClipping, withInvestment ? investment : undefined)
const inputsOf = (p: Project): SimulationInputs => ({ consumption: p.consumption, generation: p.generation, windowClipping: p.windowClipping, battery: p.battery, generator: p.generator, tariff: p.tariff, analysisMode: p.analysisMode })
const totals = (inputs: SimulationInputs) => {
  const r = simulateYear(inputs, REFERENCE_YEAR, false)
  return [r.totalConsumed, r.totalGenerated, r.gridImport, r.gridExport, r.dischargedEnergy, r.economic.annualSavings]
}
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value))

// localStorage de mentira, para as funções que gravam no navegador.
function fakeWindow() {
  const store = new Map<string, string>()
  const w = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, dispatchEvent: () => true }
  ;(globalThis as unknown as { window: unknown }).window = w
  ;(globalThis as unknown as { localStorage: unknown }).localStorage = w.localStorage
  return store
}

describe('projetos', () => {
  let store: Map<string, string>
  beforeEach(() => { store = fakeWindow() })

  test('salvar e abrir no navegador devolve tudo igual, com a Análise de Investimento', () => {
    for (const id of ['b', 'd', 'h3']) {
      const original = project(makeInputs(scenario(id).options))
      saveProject(original)
      const [opened] = getAllProjects()
      assert.deepEqual(opened, json(original), `${id}: projeto`)
      assert.deepEqual(opened.investment, investment, `${id}: investimento`)
      assert.deepEqual(totals(inputsOf(opened)), totals(makeInputs(scenario(id).options)), `${id}: simulação`)
      assert.deepEqual(withDefaults(json(opened)), opened, `${id}: abrir de novo não muda nada`)
      store.clear()
    }
  })

  test('regravar mantém a data de criação; projeto com defeito não impede de listar os outros', () => {
    const first = project(makeInputs())
    saveProject(first)
    const createdAt = getAllProjects()[0].createdAt
    saveProject({ ...project(makeInputs({ kwp: 300 })), id: first.id })
    const [again] = getAllProjects()
    assert.equal(again.createdAt, createdAt)
    assert.equal(again.generation.installedPower, 300)
    const stored = JSON.parse(store.get('grid-zero-projects')!)
    store.set('grid-zero-projects', JSON.stringify([null, ...stored]))
    assert.equal(getAllProjects().length, 1)
  })

  test('projeto salvo antes do item 8 abre sem investimento (a tela volta ao padrão, não herda o anterior)', () => {
    const old = json(project(makeInputs(), false))
    assert.ok(!('investment' in old))
    assert.ok(!('investment' in withDefaults(old)))
    assert.equal(DEFAULT_INVESTMENT.totalInvestment, 0)
    // Investimento parcial recebe os padrões que faltam.
    const partial = withDefaults({ ...old, investment: { totalInvestment: 500 } as InvestmentConfig })
    assert.deepEqual(partial.investment, { ...DEFAULT_INVESTMENT, totalInvestment: 500 })
  })

  test('arquivo .gridzero: exportar e importar devolve tudo igual', () => {
    const inputs = makeInputs(scenario('c1').options)
    const saved = project(inputs)
    const file = buildProjectFile({ name: 'Projeto de teste', ...inputsOf(saved), investment, customBatteries: [entry('x1')] })
    assert.equal(file.version, PROJECT_FILE_VERSION)
    const parsed = parseProjectFile(JSON.stringify(file), 'qualquer.gridzero')
    assert.ok(parsed.ok)
    assert.deepEqual(parsed.notes, [])
    assert.equal(parsed.project.name, 'Projeto de teste')
    assert.deepEqual(parsed.project.investment, investment)
    assert.deepEqual(parsed.project.customBatteries, [entry('x1')])
    for (const key of ['consumption', 'generation', 'battery', 'generator', 'tariff', 'analysisMode', 'windowClipping'] as const) assert.deepEqual(parsed.project[key], json(saved[key]), key)
    assert.deepEqual(totals(inputsOf(parsed.project)), totals(inputs))
  })

  test('arquivo antigo sem investimento, bateria, gerador ou tarifa: abre e diz o que faltava', () => {
    const inputs = makeInputs(scenario('b').options)
    const old = { version: '3.0', name: 'Antigo', consumption: inputs.consumption, generation: inputs.generation, analysisMode: 'pv-only' }
    const parsed = parseProjectFile(JSON.stringify(old), 'antigo.gridzero')
    assert.ok(parsed.ok)
    assert.equal(parsed.notes.length, 2)
    assert.match(parsed.notes[0], /bateria, gerador, tarifa: ficaram os valores iniciais do simulador/)
    // Grupos que faltam vêm dos valores iniciais do simulador, não do projeto que estava na tela.
    assert.equal(parsed.project.tariff.peakRate, defaultTariff.peakRate)
    assert.equal(parsed.project.battery.capacity, 50)
    assert.match(parsed.notes[1], /Análise de Investimento/)
    assert.ok(!parsed.project.investment)
  })

  test('arquivo ruim: mensagem de erro e nada muda (não chega a abrir)', () => {
    const inputs = makeInputs(scenario('b').options)
    const good = buildProjectFile({ name: 'P', ...inputs, investment, customBatteries: [] })
    const bad = (mutate: (file: Record<string, any>) => void) => { const f = json(good) as Record<string, any>; mutate(f); return JSON.stringify(f) }
    const cases: [string, string, RegExp][] = [
      ['texto', '{isto não é json', /não é JSON/],
      ['lista', '[1, 2, 3]', /não é um projeto/],
      ['sem consumo', bad((f) => { delete f.consumption }), /consumo e a geração/],
      ['perfil com 23 horas', bad((f) => { f.consumption.weekly.profiles[0].hourly.pop() }), /consumo › perfis da semana › perfis › 1º item › kW por hora/],
      ['fator do mês em texto', bad((f) => { f.consumption.weekly.monthlyFactor[3] = 'um' }), /fatores dos meses/],
      ['modo dos meses desconhecido', bad((f) => { f.consumption.weekly.monthlyMode = 'mensal' }), /modo dos 12 meses/],
      ['potência em texto', bad((f) => { f.generation.installedPower = '250' }), /potência instalada/],
      ['carga que estoura a conta (resultado não numérico)', bad((f) => { f.consumption.weekly.profiles[0].hourly = Array(24).fill(1e308) }), /não conseguiu simular/],
      ['investimento em texto', bad((f) => { f.investment.totalInvestment = 'muito' }), /investimento › investimento total/],
      ['vida útil de 100 mil anos', bad((f) => { f.investment.systemLifespan = 100000 }), /investimento › vida útil/],
      ['irradiância vazia', bad((f) => { f.generation.irradiance = null }), /geração › irradiância/],
      ['sem irradiância', bad((f) => { delete f.generation.irradiance }), /geração › irradiância/],
      ['geração mensal vazia', bad((f) => { f.generation.monthlyGeneration = null }), /geração › geração dos meses/],
      ['sem geração dos meses', bad((f) => { delete f.generation.monthlyGeneration }), /geração › geração dos meses/],
      ['sem média mensal da geração', bad((f) => { delete f.generation.monthlyAverage }), /geração › média mensal da geração/],
      ['feriados em texto', bad((f) => { f.tariff.holidays = 'natal' }), /tarifa › feriados/],
      ['tarifa de ponta vazia', bad((f) => { f.tariff.peakRate = null }), /tarifa › tarifa de ponta/],
      ['bateria em texto', bad((f) => { f.battery = 'sim' }), /bateria/],
    ]
    for (const [name, text, message] of cases) {
      const parsed = parseProjectFile(text, 'ruim.gridzero')
      assert.equal(parsed.ok, false, name)
      if (!parsed.ok) assert.match(parsed.error, message, `${name}: ${parsed.error}`)
    }
  })

  test('arquivo antigo com tarifa incompleta: campos que faltam ficam com o padrão, e o tipo de GD antigo é refeito', () => {
    const inputs = makeInputs(scenario('b').options)
    // Antes do item 5 não havia gridMode, e "GD2" queria dizer o que a lei chama de GD I.
    const { gridMode: _g, fioBRate: _f, peakRate: _p, ...oldTariff } = { ...inputs.tariff, gdType: 'GD2' as const }
    void _g; void _f; void _p
    const parsed = parseProjectFile(JSON.stringify({ name: 'Antigo', consumption: inputs.consumption, generation: inputs.generation, battery: inputs.battery, generator: inputs.generator, tariff: oldTariff }), 'x.gridzero')
    assert.ok(parsed.ok)
    assert.equal(parsed.project.tariff.peakRate, defaultTariff.peakRate)
    assert.equal(parsed.project.tariff.gdType, 'GD1')
    assert.equal(parsed.project.tariff.gridMode, 'zero-export')
  })

  test('vida útil gigante digitada na tela não trava o fluxo de caixa (teto de 100 anos)', () => {
    assert.equal(resolveInvestment({ systemLifespan: 1_000_000 }).systemLifespan, 100)
    assert.equal(resolveInvestment({ systemLifespan: 25 }).systemLifespan, 25)
  })

  test('baterias personalizadas: abrir projeto junta as do projeto e não apaga nenhuma', () => {
    const library = [entry('a'), entry('b')]
    assert.deepEqual(mergeCustomBatteryLists(library, []).entries, library, 'lista vazia')
    assert.deepEqual(mergeCustomBatteryLists(library, undefined).entries, library, 'projeto antigo sem lista')
    const merged = mergeCustomBatteryLists(library, [entry('b', 'Outro nome'), entry('c'), { id: 'ruim' }, entry('c')])
    assert.equal(merged.added, 1)
    assert.deepEqual(merged.entries, [entry('a'), entry('b'), entry('c')], 'a da biblioteca fica em caso de mesmo id')
    // No navegador.
    store.set(CUSTOM_BATTERIES_STORAGE_KEY, JSON.stringify(library))
    assert.equal(mergeCustomBatteries(undefined), 0)
    assert.deepEqual(readCustomBatteries(), library)
    assert.equal(mergeCustomBatteries([entry('d')]), 1)
    assert.deepEqual(readCustomBatteries().map((e) => e.id), ['a', 'b', 'd'])
  })
})
