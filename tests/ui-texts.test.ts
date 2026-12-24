// Item 13a (achado B2): textos das telas com acento e sem termos em inglês, e abas com nome também no celular.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()

function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(join(ROOT, path)).isDirectory()) return path.endsWith('/ui') || name === 'ui' ? [] : sourceFiles(path)
    return path.endsWith('.tsx') ? [path] : []
  })
}

// Só o que a tela mostra: tira comentários, imports, classes CSS e nomes de arquivo baixado.
function screenText(source: string): string {
  return source
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*|import )/.test(line))
    .join('\n')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/className=("[^"]*"|\{[^}]*\})/g, '')
    .replace(/(gridzero-perfil-energetico|relatorio-bess)/g, '')
}

const UNACCENTED = [
  'nao', 'Nao', 'Tambem', 'tambem', 'Simulacao', 'Economico', 'Economica', 'economica', 'Relatorio', 'Energetico', 'Geracao', 'Importacao',
  'Reducao', 'Liquido', 'Calculo', 'calculo', 'calculos', 'configuracao', 'Projecao', 'diaria', 'OBRIGATORIO', 'Horario', 'Inicio',
  'Tarifario', 'Diferenca', 'Estrategia', 'Operacao', 'Otimizacao', 'Automatica', 'Minimo', 'Emergencias', 'unitario', 'Viavel', 'Inviavel',
  'Tecnico', 'tecnico', 'maxima', 'Beneficio',
]
// Os rótulos com maiúscula em qualquer lugar; em minúscula, só no meio de uma frase (depois de um espaço), para não
// pegar identificadores como curtailedEnergy ou totalCurtailed nem chaves e variáveis como curtailed: 0 ou { curtailed }.
const ENGLISH = [/(?<![a-z])(Curtailed|Curtailment)|Peak Shaving|Window Clipping|Máximo Clipping/, /(?<=[\s(>])(curtailed|curtailment)\b(?!\s*[?:=,}])/i, /peak[ _]shaving|window clipping/i]

describe('textos das telas', () => {
  // lib/finance-display.ts guarda os textos das telas de retorno desde o item 13c.
  const files = [...sourceFiles('components'), 'app/layout.tsx', 'lib/finance-display.ts']

  test('sem as palavras sem acento achadas na Etapa 1', () => {
    const found: string[] = []
    for (const file of files) {
      const text = screenText(readFileSync(join(ROOT, file), 'utf8'))
      for (const word of UNACCENTED) if (new RegExp(`(?<![\\w$.])${word}(?![\\w])`).test(text)) found.push(`${file}: ${word}`)
      if (/kWh\/mes(?![\wê])|\/mes\b/.test(text)) found.push(`${file}: /mes`)
    }
    assert.deepEqual(found, [])
  })

  test('sem os termos em inglês que a tela mostrava (curtailment, peak shaving, window clipping)', () => {
    const found: string[] = []
    for (const file of files) {
      const text = screenText(readFileSync(join(ROOT, file), 'utf8'))
      for (const term of ENGLISH) {
        const hit = text.match(term)
        if (hit) found.push(`${file}: ${hit[0].trim()}`)
      }
    }
    assert.deepEqual(found, [])
  })

  test('as abas têm nome para leitor de tela no celular, e Tarifas e Econômico não usam o mesmo ícone', () => {
    const dashboard = readFileSync(join(ROOT, 'components/grid-zero/dashboard.tsx'), 'utf8')
    const triggers = dashboard.match(/<TabsTrigger value="[^"]+"[\s\S]*?<\/TabsTrigger>/g) ?? []
    assert.equal(triggers.length, 8)
    for (const trigger of triggers) {
      assert.match(trigger, /<span className="sr-only sm:not-sr-only">[^<]+<\/span>/, trigger.slice(0, 40))
      assert.ok(!trigger.includes('hidden sm:inline'), trigger.slice(0, 40))
    }
    const icon = (value: string) => triggers.find((trigger) => trigger.includes(`value="${value}"`))?.match(/<(\w+) className="h-4 w-4"/)?.[1]
    assert.notEqual(icon('tariff'), icon('economic'))
  })
})
