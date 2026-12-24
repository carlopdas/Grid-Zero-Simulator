// Item 13f (fim do item 13, achados baixos): perfil sintético refeito numa atualização só, aviso de erro na exportação
// para Excel, nome do arquivo sem perder letras com acento, últimos números que saíam com ponto e cabeçalho que quebra
// em linhas no celular. As telas não abrem aqui; o que é de tela é conferido no código.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { generateSyntheticProfile, withSyntheticProfile } from '../lib/simulation-engine'
import { defaultConsumption } from '../lib/defaults'
import { EXPORT_ERROR_TEXT, exportFileSlug } from '../lib/export-file'
import { validateInputs } from '../lib/validation'
import { socBelow } from '../lib/finance'
import { makeInputs } from './helpers/fixtures'

const ROOT = process.cwd()
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8')
// Código sem comentários, para que uma frase de comentário não conte como código.
const code = (path: string) => source(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

describe('perfil sintético do consumo', () => {
  test('consumo diário por tipo: perfil refeito com o total do dia', () => {
    const changed = withSyntheticProfile({ ...defaultConsumption, type: 'industrial', dailyConsumption: 480, hourlyProfile: Array(24).fill(1) })
    assert.deepEqual(changed.hourlyProfile, generateSyntheticProfile('industrial', 480))
    assert.ok(Math.abs(sum(changed.hourlyProfile) - 480) < 1e-9)
    assert.equal(changed.type, 'industrial')
  })
  test('personalizado e consumo fora do modo diário ficam como estão', () => {
    const custom = { ...defaultConsumption, type: 'personalizado' as const, hourlyProfile: Array(24).fill(3) }
    assert.equal(withSyntheticProfile(custom), custom)
    const hourly = { ...defaultConsumption, mode: 'hourly' as const, hourlyProfile: Array(24).fill(2) }
    assert.equal(withSyntheticProfile(hourly), hourly)
  })
  test('o consumo padrão já vem com o perfil que a função faria', () => {
    assert.deepEqual(withSyntheticProfile(defaultConsumption).hourlyProfile, defaultConsumption.hourlyProfile)
  })
  test('o painel atualiza o consumo uma vez só, ao mudar e ao abrir projeto', () => {
    const dashboard = code('components/grid-zero/dashboard.tsx')
    assert.doesNotMatch(dashboard, /generateSyntheticProfile/)
    assert.doesNotMatch(dashboard, /\[consumption\.type, consumption\.dailyConsumption, consumption\.mode\]/)
    assert.match(dashboard, /const handleConsumptionChange = \(newConsumption: ConsumptionProfile\) => \{\s*setConsumption\(withSyntheticProfile\(newConsumption\)\)\s*\}/)
    assert.match(dashboard, /setConsumption\(withSyntheticProfile\(project\.consumption\)\)/)
    const calls = dashboard.match(/setConsumption\(/g) ?? []
    assert.equal(calls.length, 3, 'abrir projeto, novo projeto e mudança no consumo')
  })
})

describe('exportação para Excel', () => {
  const cases: Array<[string, string]> = [
    ['Usina São José', 'usina-sao-jose'],
    ['Fazenda Água Branca 2', 'fazenda-agua-branca-2'],
    ['  Galpão / Conceição  ', 'galpao-conceicao'],
    ['ABC-123', 'abc-123'],
    ['', 'projeto'],
    ['---', 'projeto'],
    ['日本', 'projeto'],
  ]
  for (const [name, expected] of cases) test(`nome "${name}" vira "${expected}"`, () => assert.equal(exportFileSlug(name), expected))
  test('erro na geração da planilha avisa, em vez de só destravar o botão', () => {
    const tab = code('components/grid-zero/simulation-tab.tsx')
    assert.match(tab, /\} catch \(error\) \{[^}]*toast\.error\(EXPORT_ERROR_TEXT\)[^}]*\} finally \{ setExporting\(false\) \}/)
    assert.match(tab, /link\.download = `gridzero-\$\{exportFileSlug\(projectName\)\}-/)
    assert.match(tab, /setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/)
    // Nenhum download do simulador solta o endereço na hora.
    for (const file of ['components/grid-zero/simulation-tab.tsx', 'components/grid-zero/project-manager.tsx', 'components/grid-zero/report-generator.tsx']) {
      const text = code(file)
      assert.doesNotMatch(text, /(^|[^>] )URL\.revokeObjectURL\(url\)/m, file)
      assert.match(text, /setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/, file)
    }
    assert.equal(EXPORT_ERROR_TEXT, 'Não foi possível gerar a planilha do Excel. Tente de novo; se o erro continuar, recarregue a página.')
  })
})

describe('últimos números com ponto', () => {
  const socInputs = (initialSoc: number, dod: number, minSoc = 0) => {
    const inp = makeInputs({ bess: true, mode: 'pv-bess', initialSoc, socMode: 'manual' })
    inp.battery.minSoc = minSoc
    inp.battery.dod = dod
    inp.battery.arbitrageEnabled = false
    return inp
  }
  const message = (inp: ReturnType<typeof makeInputs>, id: string) => validateInputs(inp).find((item) => item.id === id)?.message
  test('aviso do SOC inicial com vírgula, sem a sobra da conta 100 − DoD', () => {
    assert.equal(message(socInputs(5.5, 92.3), 'initial-soc-low'), 'SOC inicial 5,5% abaixo do mínimo efetivo 7,7%: usando 7,7%')
    assert.equal(message(socInputs(12.25, 100, 12.3), 'initial-soc-low'), 'SOC inicial 12,25% abaixo do mínimo efetivo 12,3%: usando 12,3%')
  })
  test('SOC igual ao mínimo, com a sobra da conta, não é "abaixo"', () => {
    assert.equal(message(socInputs(7.7, 92.3), 'initial-soc-low'), undefined)
    assert.equal(socBelow(7.7, 100 - 92.3), false)
    assert.equal(socBelow(7.69, 100 - 92.3), true)
    const reserve = makeInputs({ bess: true, mode: 'pv-bess', arbitrage: true })
    reserve.battery.minSoc = 0
    reserve.battery.dod = 92.3
    reserve.battery.arbitrageMinSoc = 7.7
    assert.equal(message(reserve, 'reserve-below-min'), undefined)
    reserve.battery.arbitrageMinSoc = 7.6
    assert.equal(message(reserve, 'reserve-below-min'), 'A reserva está abaixo do SOC mínimo efetivo.')
  })
  test('aviso do SOC inicial acima do máximo com vírgula', () => {
    const inp = makeInputs({ bess: true, mode: 'pv-bess', initialSoc: 99, socMode: 'manual' })
    inp.battery.maxSoc = 97.5
    assert.equal(message(inp, 'initial-soc-high'), 'SOC inicial acima do máximo 97,5%; será limitado.')
  })
  test('aba Bateria, gráfico da bateria, perfil mensal e aba Tarifas', () => {
    const battery = code('components/grid-zero/battery-inputs.tsx')
    assert.match(battery, /const initialSocBelowMinimum = socBelow\(battery\.initialSoc, minimumEffectiveSoc\)/)
    assert.match(battery, /SOC inicial \{fmtNum\(battery\.initialSoc, 2\)\}% abaixo do mínimo efetivo \{fmtNum\(minimumEffectiveSoc, 2\)\}%: usando \{fmtNum\(minimumEffectiveSoc, 2\)\}%\./)
    assert.match(battery, /\{battery\.quantity \|\| 1\} x \{fmtNum\(battery\.capacity \|\| 0, 2\)\} kWh = /)
    assert.match(code('components/grid-zero/battery-chart.tsx'), /value: `SOC mín\. \(\$\{fmtNum\(minSoc, 2\)\}%\)`/)
    // A dica devolve o nome da série junto do valor; só o valor deixava a dica sem nomes.
    assert.match(code('components/grid-zero/monthly-chart.tsx'), /formatter=\{\(value: number, name: string\) => \[fmtKwh\(value\), name\]\}/)
    assert.match(code('components/grid-zero/tariff-inputs.tsx'), /Total informado: \{fmtNum\(\(tariff\.monthlyPeakConsumption \|\| 0\) \+ \(tariff\.monthlyOffPeakConsumption \|\| 0\)\)\} kWh\/mês/)
  })
  // Varredura mais larga que a do 13e: todas as telas do simulador e todo o lib.
  const files = [
    ...readdirSync(join(ROOT, 'components/grid-zero')).filter((name) => name.endsWith('.tsx')).map((name) => `components/grid-zero/${name}`),
    ...readdirSync(join(ROOT, 'lib')).filter((name) => name.endsWith('.ts')).map((name) => `lib/${name}`),
  ]
  test('nenhum toLocaleString sem pt-BR nas telas do simulador nem no lib', () => {
    for (const file of files) assert.doesNotMatch(code(file), /\.toLocaleString\((?!'pt-BR')/, file)
  })
  test('nenhum toFixed no lib', () => {
    for (const file of files.filter((name) => name.startsWith('lib/'))) assert.doesNotMatch(code(file), /\.toFixed\(/, file)
  })
})

describe('cabeçalho no celular', () => {
  const dashboard = code('components/grid-zero/dashboard.tsx')
  test('quebra em linhas em vez de estourar a tela', () => {
    assert.doesNotMatch(dashboard, /flex h-16 items-center justify-between/)
    assert.match(dashboard, /className="container mx-auto flex min-h-16 flex-wrap items-center justify-end gap-x-3 gap-y-2 px-4 py-2"/)
    // O título cresce e encolhe (flex-1 com min-w-0) e o ícone não encolhe: sem isso, no celular, Simular e tema caem
    // para uma terceira linha.
    assert.match(dashboard, /<div className="flex min-w-0 flex-1 items-center gap-3">\s*<motion\.div[^>]*className="flex h-10 w-10 shrink-0 items-center/)
    assert.match(dashboard, /<h1 className="truncate text-base font-semibold text-foreground sm:text-lg">/)
    assert.match(dashboard, /<p className="hidden truncate text-sm font-normal text-muted-foreground sm:block">Dimensionamento Técnico e Econômico<\/p>/)
  })
  test('abaixo de 1.280 px, projeto na segunda linha; Simular e tema ao lado do título', () => {
    assert.match(dashboard, /<div className="order-last w-full xl:order-none xl:w-auto">\s*<ProjectManager/)
    assert.match(dashboard, /<div className="flex shrink-0 items-center gap-2 xl:order-last">\s*<motion\.div[^>]*>\s*<Button[\s\S]*?aria-label="Simular"[\s\S]*?<span className="hidden sm:inline">Simular<\/span>[\s\S]*?<ThemeToggle \/>/)
  })
  test('botões só com ícone no celular têm nome para leitor de tela', () => {
    const manager = code('components/grid-zero/project-manager.tsx')
    for (const label of ['Salvar projeto', 'Abrir projeto salvo', 'Exportar projeto', 'Importar projeto', 'Nome do projeto']) assert.match(manager, new RegExp(`aria-label="${label}"`), label)
    assert.match(manager, /className="h-8 w-full min-w-0 text-sm sm:w-40"/)
    assert.match(manager, /<div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">/)
    assert.match(manager, /return \(\s*<div className="flex flex-wrap items-center gap-2 sm:justify-end">/)
    const toggle = code('components/grid-zero/theme-toggle.tsx')
    assert.doesNotMatch(toggle, /Toggle theme/)
    assert.match(toggle, /theme === 'dark' \? 'Mudar para o tema claro' : 'Mudar para o tema escuro'/)
  })
})
